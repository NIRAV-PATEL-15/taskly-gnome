'use strict';
// Test-only extension, loaded by tests/wayland_smoke.sh next to Taskly in a throwaway headless shell.
// It opens the Taskly menu and drives the real UI code, then logs TASKLY PROBE OK or a JS error.
const { GLib, Gio, Shell } = imports.gi;
const Main = imports.ui.main;

let timer = 0;

function init() {}

function enable() {
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
        timer = 0;
        run();
        return GLib.SOURCE_REMOVE;
    });
}

function disable() {
    if (timer)
        GLib.source_remove(timer);
    timer = 0;
}

function check(ok, msg) {
    if (!ok)
        throw new Error(`probe check failed: ${msg}`);
}

function run() {
    try {
        const ind = Main.panel.statusArea.taskly;
        check(ind, 'indicator in the top bar');
        ind.menu.open();
        const b = ind.body;
        const tasks = b._ctx.tasks;
        const settings = b._ctx.settings;

        b._entry.text = 'Gym every mon and thu 7am #fit !';
        check(b._chips.visible && b._chips.get_n_children() >= 4, 'preview chips');
        b._add();
        b._entry.text = 'Buy milk tomorrow 6pm';
        b._add();
        b._entry.text = 'Plain task';
        b._add();
        b._entry.text = 'Overdue thing 2020-01-01';
        b._add();
        check(tasks.items.length === 4, `4 tasks, got ${tasks.items.length}`);
        const gym = tasks.items.find(t => t.title === 'Gym');
        check(gym && gym.repeat && gym.list === 'fit' && gym.star, 'gym parsed');

        b._toggle(gym);
        check(tasks.items.length === 5 && tasks.items.some(t => t.occurrenceOf === gym.id && t.done), 'repeat leaves a done copy');
        const plain = tasks.items.find(t => t.title === 'Plain task');
        b._toggle(plain);
        check(plain.done && b._undoBtn.visible, 'done + undo shown');
        b._undo();
        check(!tasks.get(plain.id).done, 'undo');

        b._edit(tasks.get(plain.id));
        check(b._editor, 'editor open');
        b._editor._title.text = 'Plain edited';
        b._editor._when.text = 'tomorrow 8am';
        b._editor._newSub.text = 'first step';
        b._editor._newSub.clutter_text.emit('activate');
        b._editor.save();
        const edited = tasks.get(plain.id);
        check(edited.title === 'Plain edited' && edited.due && edited.due.endsWith('T08:00') && edited.subtasks.length === 1, 'edit saved');
        check(!b._editor, 'editor closed');

        // An open editor survives the menu's own refreshes (adding another task, starring another row).
        b._edit(tasks.get(plain.id));
        b._editor._title.text = 'typed but not saved';
        b._entry.text = 'Another task';
        b._add();
        b._star(tasks.items.find(t => t.title === 'Buy milk'));
        check(b._editor && b._editor._title.text === 'typed but not saved', 'editor kept what was typed');
        b._editor._h.onCancel();
        check(!b._editor && tasks.get(plain.id).title === 'Plain edited', 'cancel keeps the saved title');
        b._star(tasks.items.find(t => t.title === 'Buy milk'));
        b._delete(tasks.items.find(t => t.title === 'Another task'));

        b._entry.text = '/milk';
        check(b._rows.length === 1, `search shows 1 row, got ${b._rows.length}`);
        b._entry.text = '';
        check(b._rows.length >= 5, 'search cleared');

        b._star(edited);
        b._delete(edited);
        check(!tasks.get(plain.id), 'deleted');
        b._undo();
        check(tasks.get(plain.id), 'delete undone');

        b._select(0);
        b._showSettings();
        // Sound: the button cycles Off -> Complete -> Bell -> ...; a custom file is used when it exists
        const RM = Main.extensionManager.lookup('taskly@niravpatel15').imports.reminders;
        const allButtons = a => [a, ...a.get_children().flatMap(allButtons)];
        const soundBtn = () => allButtons(b._settingsView.actor).find(x => x instanceof imports.gi.St.Button &&
            x.accessible_name === 'Reminder sound');
        settings.set_boolean('sound', true);
        settings.reset('sound-name');
        check(RM.soundChoice(settings).name === 'message-new-instant', 'the PC notification sound is the default');
        settings.set_string('sound-name', 'complete');
        check(RM.soundChoice(settings).name === 'complete', 'default sound');
        soundBtn().emit('clicked', 1);
        check(settings.get_string('sound-name') === 'bell' && soundBtn().label === 'Bell', `next sound: ${soundBtn().label}`);
        settings.set_string('sound-file', '/nonexistent/x.oga');
        check(RM.soundChoice(settings).name === 'bell', 'missing custom file falls back');
        settings.set_string('sound-file', '/usr/share/sounds/freedesktop/stereo/bell.oga');
        check(RM.soundChoice(settings).file === '/usr/share/sounds/freedesktop/stereo/bell.oga', 'custom file');
        settings.reset('sound-file');
        settings.set_string('sound-name', 'phone-incoming-call');
        soundBtn().emit('clicked', 1);
        check(!settings.get_boolean('sound') && soundBtn().label === 'Off', 'last one -> Off');
        check(RM.soundChoice(settings) === null, 'off plays nothing');
        soundBtn().emit('clicked', 1);
        check(settings.get_boolean('sound') && settings.get_string('sound-name') === 'message-new-instant', 'Off -> first');
        settings.reset('sound-name');
        b._closeSettings();
        settings.set_string('theme', 'light');
        check(ind.menu.actor.has_style_class_name('taskly-light'), 'light theme');
        settings.set_string('theme', 'dark');
        check(ind.menu.actor.has_style_class_name('taskly-dark'), 'dark theme');
        settings.set_string('theme', 'auto');
        check(ind._badge.visible, 'badge shows overdue');
        ind.menu.close();

        // Reminders: the overdue task notifies once, and its Done action checks it off.
        const ext = Main.extensionManager.lookup('taskly@niravpatel15').stateObj;
        check(ext._reminders, 'reminders running');
        const od = tasks.items.find(t => t.title === 'Overdue thing');
        ext._reminders.check();
        check(od.lastNotified === od.due, 'overdue notified');
        const src = Main.messageTray.getSources().find(x => x.title === 'Taskly');
        check(src, 'Taskly notification source');
        const n = src.notifications.find(x => x.taskId === od.id);
        check(n && n.actions.map(a => a.label).join() === 'Done,10 min,1 hour,Tomorrow', 'notification with actions');
        const shown = src.notifications.length;
        ext._reminders.check();
        check(src.notifications.length === shown, 'not notified twice');
        n.actions.find(a => a.label === '10 min').callback();
        check(tasks.get(od.id).snoozedUntil > Date.now(), 'snoozed');
        const meta = Main.extensionManager.lookup('taskly@niravpatel15').imports.row.metaText(tasks.get(od.id), new Date());
        check(/💤 Today \d+:\d\d/.test(meta), `row shows the snooze: ${meta}`);
        n.actions.find(a => a.label === 'Done').callback();
        check(tasks.get(od.id).done, 'Done action');

        // Clicking a reminder opens the menu on that task (after the menu's own deferred open work).
        const target = tasks.items.find(t => t.title === 'Buy milk');
        ext.openTask(target.id);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
            try {
                const row = b._rows[b._sel];
                check(ind.menu.isOpen && row && row.task.id === target.id, 'openTask selects the task');
                ind.menu.close();
                log(`TASKLY PROBE OK ${tasks.items.length} tasks`);
                if (GLib.getenv('TASKLY_SHOTS'))
                    shots(ind, settings);
            } catch (e) {
                logError(e, 'TASKLY PROBE FAILED');
            }
            return GLib.SOURCE_REMOVE;
        });
    } catch (e) {
        logError(e, 'TASKLY PROBE FAILED');
    }
}

/** Open the menu in each theme and save a screenshot of it to $TASKLY_SHOTS/menu-<theme>.png. */
function shots(ind, settings) {
    demo(ind.body._ctx.tasks);
    ind.update();
    const themes = ['dark', 'light'];
    const next = () => {
        const theme = themes.shift();
        if (!theme) {
            ind.menu.close();
            log('TASKLY SHOTS DONE');
            return;
        }
        settings.set_string('theme', theme);
        ind.menu.open();
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 900, () => {
            const box = ind.menu.actor;
            const [x, y] = box.get_transformed_position();
            const [w, h] = box.get_transformed_size();
            const file = Gio.File.new_for_path(`${GLib.getenv('TASKLY_SHOTS')}/menu-${theme}.png`);
            const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null);
            new Shell.Screenshot().screenshot_area(Math.max(0, x - 20), Math.max(0, y - 30), w + 40, h + 50, stream, (o, res) => {
                try {
                    o.screenshot_area_finish(res);
                } catch (e) {
                    logError(e, 'TASKLY SHOT FAILED');
                }
                stream.close(null);
                ind.menu.close();
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
                    next();
                    return GLib.SOURCE_REMOVE;
                });
            });
            return GLib.SOURCE_REMOVE;
        });
    };
    next();
}

/** Replace the probe's tasks with a realistic set for the README screenshots (sandbox only). */
function demo(tasks) {
    tasks._items = [];
    const day = (off, h, m) => {
        const d = new Date();
        d.setDate(d.getDate() + off);
        d.setHours(h, m, 0, 0);
        return d;
    };
    const now = new Date();
    const later = h => new Date(Math.min(day(0, 23, 0).getTime(), now.getTime() + h * 3600e3));
    tasks.add({ title: 'Call bank about card', due: day(-1, 17, 0), star: true });
    const inv = tasks.add({ title: 'Send invoice to client', due: day(0, 0, 30), list: 'work' });
    tasks.toggle(inv.id);
    tasks.add({ title: 'Review PR #42', due: later(1), list: 'work' });
    const g = tasks.add({ title: 'Buy groceries', due: later(3), list: 'home' });
    ['Milk', 'Eggs', 'Bread'].forEach(x => tasks.addSubtask(g.id, x));
    tasks.toggleSubtask(g.id, g.subtasks[0].id);
    tasks.toggleSubtask(g.id, g.subtasks[2].id);
    tasks.add({ title: 'Standup notes', due: day(1, 9, 30), repeat: { every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] }, list: 'work' });
    tasks.add({ title: 'Water plants', due: day(2, 9, 0), repeat: { every: 3, unit: 'day' }, list: 'home' });
    tasks.add({ title: 'Renew passport', list: 'home' });
}
