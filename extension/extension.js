'use strict';
// Taskly: a to-do list in the GNOME top bar with repeating reminders. Ctrl+Shift+3 opens it.
const { GObject, St, Gio, Meta, Shell, Clutter } = imports.gi;
const Main = imports.ui.main;
const PanelMenu = imports.ui.panelMenu;
const PopupMenu = imports.ui.popupMenu;
const ExtensionUtils = imports.misc.extensionUtils;
const Me = ExtensionUtils.getCurrentExtension();
const R = Me.imports.recur;
const { TaskList } = Me.imports.tasks;
const { Store } = Me.imports.store;
const { TasklyMenu } = Me.imports.menu;
const { Reminders } = Me.imports.reminders;

const Indicator = GObject.registerClass(
class TasklyIndicator extends PanelMenu.Button {
    _init(ctx) {
        super._init(0.0, 'Taskly', false);
        this._ctx = ctx;
        const gicon = Gio.icon_new_for_string(Me.dir.get_child('icons').get_child('taskly-symbolic.svg').get_path());
        // The badge is overlaid on the icon's top-right corner. No negative margins: in the top bar they gave the
        // box a negative width, and GNOME then stopped drawing the whole bar.
        const box = new St.Widget({ style_class: 'taskly-indicator', layout_manager: new Clutter.BinLayout(),
            y_align: Clutter.ActorAlign.CENTER });
        box.add_child(new St.Icon({ gicon, style_class: 'system-status-icon' }));
        this._badge = new St.Label({ style_class: 'taskly-badge', x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.START, x_expand: true, y_expand: true, visible: false });
        box.add_child(this._badge);
        this.add_child(box);

        this.body = new TasklyMenu(Object.assign({}, ctx, { close: () => this.menu.close() }));
        // Reactive (so GNOME doesn't dim it as insensitive) but not activatable (clicks don't close the menu).
        const item = new PopupMenu.PopupBaseMenuItem({ reactive: true, activate: false, hover: false, can_focus: false,
            style_class: 'taskly-item' });
        if (item._ornamentLabel)
            item._ornamentLabel.hide();
        item.add_child(this.body.actor);
        this.menu.addMenuItem(item);
        this.menu.actor.add_style_class_name('taskly-popup');
        this.menu.connect('open-state-changed', (_m, open) => {
            if (open)
                this.body.open();
        });
        this.update();
    }

    /** Refresh the badge (and the list, if the menu is open). */
    update() {
        const n = this._ctx.tasks.badgeCount(new Date());
        this._badge.text = n > 99 ? '99+' : String(n);
        this._badge.visible = n > 0 && this._ctx.settings.get_boolean('badge');
        if (this.menu.isOpen)
            this.body.refreshIfIdle();
    }

    setTheme(dark) {
        this.menu.actor.remove_style_class_name(dark ? 'taskly-light' : 'taskly-dark');
        this.menu.actor.add_style_class_name(dark ? 'taskly-dark' : 'taskly-light');
    }

    _onDestroy() {
        this.body.destroy();
        super._onDestroy();
    }
});

/** Tasks survive disable/enable within one GNOME Shell session, so nothing is re-read from disk. */
let _session = null;

class Extension {
    enable() {
        this._settings = ExtensionUtils.getSettings();
        this._store = new Store();
        if (!_session)
            _session = { tasks: new TaskList(), loaded: false, writable: false, loading: null, purgedDay: null };
        this._s = _session;

        this._indicator = new Indicator({
            tasks: _session.tasks, settings: this._settings, changed: () => this._changed(),
        });
        Main.panel.addToStatusArea('taskly', this._indicator);

        this._iface = this._interfaceSettings();
        this._ids = [
            this._settings.connect('changed::theme', () => this._syncTheme()),
            this._settings.connect('changed::badge', () => this._indicator.update()),
            // not purged at once: clicking through Never → 1 day → 7 days must not delete 1–7 day old tasks on the way
            this._settings.connect('changed::remove-done-after', () => this._s && (this._s.purgedDay = null)),
        ];
        this._ifaceId = this._iface ? this._iface.connect('changed::color-scheme', () => this._syncTheme()) : 0;
        this._syncTheme();

        Main.wm.addKeybinding('toggle-taskly', this._settings, Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._indicator && this._indicator.menu.toggle());

        this._modeId = Main.sessionMode.connect('updated', () => this._syncSessionMode());
        this._syncSessionMode();

        if (_session.loaded)
            this._started();
        else if (!_session.loading)
            _session.loading = this._load(_session);
    }

    _interfaceSettings() {
        const schema = Gio.SettingsSchemaSource.get_default().lookup('org.gnome.desktop.interface', true);
        return schema && schema.has_key('color-scheme') ? new Gio.Settings({ settings_schema: schema }) : null;
    }

    _syncTheme() {
        const theme = this._settings.get_string('theme');
        const dark = theme === 'dark' || (theme === 'auto' && (!this._iface || this._iface.get_string('color-scheme') === 'prefer-dark'));
        this._indicator.setTheme(dark);
    }

    /** On the lock screen only the reminders run: hide the top-bar button. */
    _syncSessionMode() {
        const locked = Main.sessionMode.isLocked || Main.sessionMode.currentMode === 'unlock-dialog';
        if (locked)
            this._indicator.menu.close();
        this._indicator.container.visible = !locked;
    }

    /** First enable in this shell session: read tasks.json once. */
    async _load(session) {
        const { state, json } = await new Store().load();
        if (session !== _session)
            return;
        const check = state === 'ok' ? TaskList.check(json) : 'empty';
        if (state === 'ok' && check === 'invalid') {
            logError(new Error('tasks.json has an unexpected layout'), 'Taskly: keeping it as tasks.json.bad and starting empty');
            new Store().setAside();
        }
        if (state === 'corrupt' || check === 'invalid')
            Main.notify('Taskly', 'tasks.json was damaged; kept it as tasks.json.bad and started empty');
        if (check === 'ok') {
            const saved = TaskList.fromJSON(json);
            // keep anything added before the load finished
            const fresh = session.tasks.items.filter(t => !saved.get(t.id));
            session.tasks._items = saved.items.concat(fresh);
        }
        session.loaded = true;
        session.writable = state !== 'error'; // never overwrite a file we could not read
        if (state === 'error')
            Main.notify('Taskly', 'Could not read tasks.json, so changes will not be saved until GNOME restarts. See the README (Troubleshooting).');
        session.loading = null;
        if (this._store)
            this._started();
    }

    /** Called once the tasks are loaded (and on every enable after that). Reminders also run on the lock screen. */
    _started() {
        this._purge(false);
        this._indicator.update();
        this._reminders = new Reminders({
            tasks: this._s.tasks, settings: this._settings, changed: () => this._changed(),
            openTask: id => this.openTask(id),
            openMenu: () => this._indicator && this._indicator.container.visible && this._indicator.menu.open(),
            onTick: () => {
                this._purge(false);
                if (this._indicator)
                    this._indicator.update();
            },
        });
        this._reminders.start();
    }

    /** Remove old done tasks, at most once a day (or on the next tick after the setting changed). */
    _purge(force) {
        if (!this._s || !this._s.loaded)
            return;
        const now = new Date();
        const day = R.dayKey(now);
        if (!force && this._s.purgedDay === day)
            return;
        this._s.purgedDay = day;
        if (this._s.tasks.purgeDone(this._settings.get_uint('remove-done-after'), now))
            this._changed();
    }

    /** Something changed the tasks: save and refresh the badge. */
    _changed() {
        this._save();
        if (this._indicator)
            this._indicator.update();
    }

    _save() {
        if (this._s && this._s.loaded && this._s.writable && this._store)
            this._store.save(this._s.tasks.toJSON());
    }

    /** Open the menu on one task (used by reminder notifications). */
    openTask(id) {
        if (!this._indicator || !this._indicator.container.visible)
            return;
        this._indicator.body.openOn(id);
        if (this._indicator.menu.isOpen)
            this._indicator.menu.close();
        this._indicator.menu.open();
    }

    disable() {
        if (this._reminders)
            this._reminders.stop();
        this._reminders = null;
        Main.wm.removeKeybinding('toggle-taskly');
        if (this._modeId)
            Main.sessionMode.disconnect(this._modeId);
        this._modeId = 0;
        if (this._ids)
            this._ids.forEach(id => this._settings.disconnect(id));
        this._ids = null;
        if (this._ifaceId)
            this._iface.disconnect(this._ifaceId);
        this._ifaceId = 0;
        this._iface = null;
        if (this._indicator)
            this._indicator.destroy();
        this._indicator = null;
        if (this._store && this._s && this._s.loaded && this._s.writable)
            this._store.destroy();
        this._store = null;
        this._s = null;
        this._settings = null;
    }
}

function init() {
    return new Extension();
}
