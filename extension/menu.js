'use strict';
// The drop-down body: quick-add box with a live preview, day-grouped task list, footer with undo; keyboard
// control; in-place editor; settings sub-view.
const { St, Clutter, GLib } = imports.gi;
const Util = imports.misc.util;
const Me = imports.misc.extensionUtils.getCurrentExtension();
const { parse } = Me.imports.parse;
const { TaskRow } = Me.imports.row;
const { TaskEditor, chipTexts } = Me.imports.editor;
const { SettingsView } = Me.imports.settingsView;
const { fadeIn } = Me.imports.anim;

const UNDO_MS = 6000;

var TasklyMenu = class TasklyMenu {
    /** ctx: { tasks: TaskList, settings, changed(), close() } */
    constructor(ctx) {
        this._ctx = ctx;
        this._rows = [];
        this._sel = -1;
        this._editing = null;
        this._undoTimer = 0;
        this._sources = new Set();
        this.actor = new St.BoxLayout({ vertical: true, style_class: 'taskly-panel', x_expand: true, reactive: true, can_focus: true });
        this.actor.connect('key-press-event', (_a, ev) => this._listKey(ev));

        // Quick-add
        this._entry = new St.Entry({ style_class: 'taskly-add', can_focus: true, x_expand: true,
            hint_text: 'Add a task… try “Gym every mon and thu 7am”' });
        this._entry.set_primary_icon(new St.Icon({ icon_name: 'list-add-symbolic', icon_size: 14, style_class: 'taskly-add-icon' }));
        this._chips = new St.BoxLayout({ style_class: 'taskly-chips', visible: false });
        this._entry.clutter_text.connect('text-changed', () => this._preview());
        this._entry.clutter_text.connect('activate', () => this._add());
        this._entry.clutter_text.connect('key-press-event', (_a, ev) => this._entryKey(ev));

        // List
        this._list = new St.BoxLayout({ vertical: true, style_class: 'taskly-list', x_expand: true });
        this._scroll = new St.ScrollView({ style_class: 'taskly-scroll', hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC, overlay_scrollbars: true, x_expand: true });
        this._scroll.add_actor(this._list);

        // Footer
        this._count = new St.Label({ style_class: 'taskly-foot-text', y_align: Clutter.ActorAlign.CENTER, x_expand: true });
        this._undoBtn = new St.Button({ label: 'Undo', style_class: 'taskly-undo', y_align: Clutter.ActorAlign.CENTER, visible: false });
        this._undoBtn.connect('clicked', () => this._undo());
        this._hints = new St.Label({ text: 'Space done   E edit   S star', style_class: 'taskly-foot-text',
            y_align: Clutter.ActorAlign.CENTER });
        const gear = new St.Button({ style_class: 'taskly-ib', child: new St.Icon({ icon_name: 'emblem-system-symbolic', icon_size: 14 }),
            accessible_name: 'Settings', y_align: Clutter.ActorAlign.CENTER });
        gear.connect('clicked', () => this._showSettings());
        this._foot = new St.BoxLayout({ style_class: 'taskly-foot', x_expand: true });
        [this._count, this._undoBtn, this._hints, gear].forEach(a => this._foot.add_child(a));

        this._main = new St.BoxLayout({ vertical: true, x_expand: true });
        [this._entry, this._chips, this._scroll, this._foot].forEach(a => this._main.add_child(a));
        this.actor.add_child(this._main);
        this._settingsView = null;
    }

    _later(ms, fn) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._sources.delete(id);
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._sources.add(id);
        return id;
    }

    _defaultTime() {
        return this._ctx.settings.get_string('default-time');
    }

    /** Ask the next open() to show this task (a reminder was clicked). */
    openOn(id) {
        this._pendingTask = id;
    }

    /** Called when the menu opens. */
    open() {
        this._closeSettings();
        this._editing = null;
        this._entry.text = '';
        this._sel = -1;
        this.refresh();
        this._toTop();
        fadeIn(this.actor);
        if (this._openLater) { // a quick re-open replaces the earlier deferred step
            GLib.source_remove(this._openLater);
            this._sources.delete(this._openLater);
        }
        this._openLater = this._later(30, () => {
            this._openLater = 0;
            const id = this._pendingTask;
            this._pendingTask = null;
            if (id && this._rows.some(r => r.task.id === id)) {
                this.selectTask(id);
                return;
            }
            this._focusEntry();
            this._toTop();
        });
    }

    /** Always open at the top (Overdue, then Today); stop any scroll animation still running from last time. */
    _toTop() {
        const adj = this._scroll.vscroll.adjustment;
        adj.remove_transition('value');
        adj.value = 0;
    }

    _focusEntry() {
        this._select(-1, false);
        global.stage.set_key_focus(this._entry.clutter_text);
    }

    /** Open the menu's list on one task (from a notification). */
    selectTask(id) {
        const i = this._rows.findIndex(r => r.task.id === id);
        if (i >= 0) {
            this._select(i);
            global.stage.set_key_focus(this.actor);
        }
    }

    _query() {
        const t = this._entry.text.trim();
        return t.startsWith('/') ? t.slice(1) : '';
    }

    refresh() {
        const { tasks } = this._ctx;
        const now = new Date();
        const keep = this._rows[this._sel] && this._rows[this._sel].task.id;
        // An open editor is moved, not rebuilt, so what is typed in it survives refreshes.
        const oldEditor = this._editing && this._editor && this._editor._task.id === this._editing ? this._editor : null;
        if (oldEditor)
            this._list.remove_child(oldEditor.actor);
        this._list.destroy_all_children();
        this._rows = [];
        this._editor = null;
        let newEditor = false;
        const groups = tasks.groups(now, this._query());
        for (const g of groups) {
            this._list.add_child(this._heading(g));
            for (const task of g.tasks) {
                if (this._editing === task.id && oldEditor) {
                    oldEditor._task = task;
                    this._editor = oldEditor;
                    this._list.add_child(oldEditor.actor);
                    continue;
                }
                if (this._editing === task.id) {
                    newEditor = true;
                    this._editor = new TaskEditor(task, { tasks, defaultTime: () => this._defaultTime() }, {
                        onSave: fields => this._saveEdit(task, fields),
                        onCancel: () => this._endEdit(task.id),
                        onStopRepeating: () => {
                            tasks.stopRepeating(task.id);
                            this._ctx.changed();
                            this._endEdit(task.id);
                        },
                        onSubtasks: () => this._ctx.changed(),
                    });
                    this._list.add_child(this._editor.actor);
                    continue;
                }
                const row = new TaskRow(task, now, {
                    onToggle: t => this._toggle(t),
                    onStar: t => this._star(t),
                    onEdit: t => this._edit(t),
                    onDelete: t => this._delete(t),
                });
                row.actor.connect('notify::hover', () => {
                    if (row.actor.hover && !this._editing)
                        this._select(this._rows.indexOf(row), false);
                });
                this._rows.push(row);
                this._list.add_child(row.actor);
            }
        }
        if (!groups.length)
            this._list.add_child(new St.Label({
                text: this._query() ? 'Nothing matches' : 'Nothing here yet. Type a task above,\ne.g. “Pay rent every month on 1st 10am”',
                style_class: 'taskly-empty',
            }));
        const again = keep ? this._rows.findIndex(r => r.task.id === keep) : -1;
        this._select(again >= 0 ? again : Math.min(this._sel, this._rows.length - 1), false);
        this._syncFooter();
        if (oldEditor && !this._editor) { // its task was deleted
            oldEditor.destroy();
            this._editing = null;
        }
        if (newEditor)
            this._later(20, () => this._editor && this._editor.focus());
    }

    /** Refresh for changes made outside the list (reminders, the tick), but never under an open editor or the
     *  settings view: rebuilding would throw away what the user is typing. */
    refreshIfIdle() {
        if (this._editing || this._settingsView)
            return;
        this.refresh();
    }

    _heading(g) {
        const box = new St.BoxLayout({ style_class: `taskly-heading ${g.kind}${g.label.startsWith('Today') ? ' today' : ''}`, x_expand: true });
        const text = new St.Label({ text: g.label.toUpperCase(), style_class: 'taskly-heading-text', y_align: Clutter.ActorAlign.CENTER });
        text.clutter_text.ellipsize = 0; // Pango.EllipsizeMode.NONE: the line shrinks, the date never does
        box.add_child(text);
        box.add_child(new St.Widget({ style_class: 'taskly-heading-line', x_expand: true, y_align: Clutter.ActorAlign.CENTER }));
        box.add_child(new St.Label({ text: g.done ? `${g.done}/${g.total} DONE` : String(g.total), style_class: 'taskly-heading-count',
            y_align: Clutter.ActorAlign.CENTER }));
        return box;
    }

    _syncFooter() {
        const { tasks } = this._ctx;
        const now = new Date();
        if (this._undoBtn.visible)
            return;
        const open = tasks.items.filter(t => !t.done).length;
        this._count.text = `${tasks.badgeCount(now)} due today · ${open} open`;
        this._hints.visible = true;
    }

    _preview() {
        const text = this._entry.text.trim();
        if (text.startsWith('/')) {
            this._fillChips([`Search: ${text.slice(1) || '…'}`]);
            this._sel = -1;
            this.refresh();
            return;
        }
        if (this._wasSearch) // leaving search mode: show everything again
            this.refresh();
        this._wasSearch = false;
        if (!text) {
            this._fillChips([]);
            return;
        }
        const p = parse(text, new Date(), { defaultTime: this._defaultTime() });
        const chips = chipTexts(p, new Date());
        this._fillChips([`“${p.title || '…'}”`, ...(chips.length ? chips : ['no date · just a task'])]);
    }

    _fillChips(texts) {
        this._wasSearch = this._entry.text.trim().startsWith('/');
        this._chips.destroy_all_children();
        texts.forEach((t, i) => this._chips.add_child(new St.Label({ text: t, style_class: i === 0 && t.startsWith('“') ? 'taskly-chip title' : 'taskly-chip' })));
        this._chips.visible = texts.length > 0;
    }

    _add() {
        const text = this._entry.text.trim();
        if (!text || text.startsWith('/'))
            return;
        const p = parse(text, new Date(), { defaultTime: this._defaultTime() });
        const task = this._ctx.tasks.add({ title: p.title || text, due: p.due, repeat: p.repeat, list: p.list, star: p.star });
        this._ctx.changed();
        this._entry.text = '';
        this._sel = -1;
        this.refresh();
        const row = this._rows.find(r => r.task.id === task.id);
        if (row) {
            fadeIn(row.actor, 220);
            Util.ensureActorVisibleInScrollView(this._scroll, row.actor);
        }
    }

    _select(i, scroll = true) {
        this._rows.forEach((r, j) => r.setSelected(j === i));
        this._sel = i;
        if (scroll && this._rows[i])
            Util.ensureActorVisibleInScrollView(this._scroll, this._rows[i].actor);
    }

    _entryKey(ev) {
        const sym = ev.get_key_symbol();
        const ctrl = (ev.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0;
        if (sym === Clutter.KEY_Down && this._rows.length) {
            this._select(0);
            global.stage.set_key_focus(this.actor);
            return Clutter.EVENT_STOP;
        }
        if (ctrl && (sym === Clutter.KEY_z || sym === Clutter.KEY_Z) && !this._entry.text && this._undoBtn.visible) {
            this._undo();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    /** Keys while the list has focus (after ↓ from the quick-add box). */
    _listKey(ev) {
        if (this._editing || this._settingsView || global.stage.get_key_focus() !== this.actor)
            return Clutter.EVENT_PROPAGATE;
        const sym = ev.get_key_symbol();
        const ctrl = (ev.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0;
        const row = this._rows[this._sel];
        switch (sym) {
        case Clutter.KEY_Down:
            this._select(Math.min(this._sel + 1, this._rows.length - 1));
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up:
            if (this._sel <= 0)
                this._focusEntry();
            else
                this._select(this._sel - 1);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_space:
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
            if (row)
                this._toggle(row.task);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Delete:
            if (row)
                this._delete(row.task);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Escape:
            this._focusEntry();
            return Clutter.EVENT_STOP;
        }
        if (ctrl && (sym === Clutter.KEY_z || sym === Clutter.KEY_Z)) {
            if (this._undoBtn.visible)
                this._undo();
            return Clutter.EVENT_STOP;
        }
        if (!ctrl && (sym === Clutter.KEY_e || sym === Clutter.KEY_E) && row) {
            this._edit(row.task);
            return Clutter.EVENT_STOP;
        }
        if (!ctrl && (sym === Clutter.KEY_s || sym === Clutter.KEY_S) && row) {
            this._star(row.task);
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _toggle(task) {
        const label = this._ctx.tasks.toggle(task.id);
        this._ctx.changed();
        this._showUndo(label);
        this.refresh();
    }

    _delete(task) {
        const label = this._ctx.tasks.remove(task.id);
        this._ctx.changed();
        this._showUndo(label);
        this.refresh();
    }

    _star(task) {
        this._ctx.tasks.toggleStar(task.id);
        this._ctx.changed();
        this.refresh();
    }

    _edit(task) {
        this._editing = task.id;
        this.refresh();
    }

    _saveEdit(task, fields) {
        this._ctx.tasks.update(task.id, fields);
        this._ctx.changed();
        this._endEdit(task.id);
    }

    _endEdit(id) {
        this._editing = null;
        this.refresh();
        this.selectTask(id);
    }

    _showUndo(label) {
        if (!label)
            return;
        if (this._undoTimer)
            GLib.source_remove(this._undoTimer);
        this._sources.delete(this._undoTimer);
        this._count.text = label;
        this._undoBtn.visible = true;
        this._hints.visible = false;
        this._undoTimer = this._later(UNDO_MS, () => {
            this._undoTimer = 0;
            this._ctx.tasks.dropUndo(); // undo only while the Undo button shows
            this._hideUndo();
        });
    }

    _hideUndo() {
        this._undoBtn.visible = false;
        this._syncFooter();
    }

    _undo() {
        if (!this._ctx.tasks.undo())
            return;
        this._ctx.changed();
        if (this._undoTimer) {
            GLib.source_remove(this._undoTimer);
            this._sources.delete(this._undoTimer);
            this._undoTimer = 0;
        }
        this._hideUndo();
        this.refresh();
    }

    _showSettings() {
        this._main.hide();
        this._settingsView = new SettingsView({
            settings: this._ctx.settings,
            onBack: () => {
                this._closeSettings();
                this.refresh();
                this._focusEntry();
            },
            onClearDone: () => {
                const n = this._ctx.tasks.clearDone();
                this._ctx.changed();
                return n;
            },
        });
        this.actor.add_child(this._settingsView.actor);
        fadeIn(this._settingsView.actor, 150);
    }

    _closeSettings() {
        if (this._settingsView) {
            this._settingsView.destroy();
            this._settingsView = null;
        }
        this._main.show();
    }

    destroy() {
        for (const id of this._sources)
            GLib.source_remove(id);
        this._sources.clear();
        this._undoTimer = 0;
        this.actor.destroy();
    }
};
