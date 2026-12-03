'use strict';
// Reminder scheduler: every 30 s, notify for tasks whose due time has come. Notifications have Done and Snooze
// actions and also show on the lock screen. A reminder fires once per due time (TaskList keeps lastNotified).
const { GLib, Gio } = imports.gi;
const Main = imports.ui.main;
const MessageTray = imports.ui.messageTray;
const Me = imports.misc.extensionUtils.getCurrentExtension();
const R = Me.imports.recur;
const { TaskList } = Me.imports.tasks;

const TICK_S = 30;
const MAX_SINGLE = 3; // more due at once (e.g. after a weekend off) -> one summary notification

/** Sounds offered by the Sound button in settings, in order (names from the system sound theme). */
var SOUNDS = [
    ['message-new-instant', 'Notification'], ['complete', 'Complete'], ['bell', 'Bell'], ['message', 'Message'],
    ['alarm-clock-elapsed', 'Alarm'], ['phone-incoming-call', 'Ring'],
];

/** What to play: { file } for an existing sound-file, else { name } from the theme; null when sound is off. */
function soundChoice(settings) {
    if (!settings.get_boolean('sound'))
        return null;
    const file = settings.get_string('sound-file').trim();
    if (file && GLib.path_is_absolute(file) && GLib.file_test(file, GLib.FileTest.IS_REGULAR))
        return { file };
    return { name: settings.get_string('sound-name') || 'message-new-instant' };
}

/** Play the reminder sound now (also used by settings to preview a choice). */
function playSound(settings) {
    const c = soundChoice(settings);
    if (!c)
        return;
    try {
        const player = global.display.get_sound_player();
        if (c.file)
            player.play_from_file(Gio.File.new_for_path(c.file), 'Taskly reminder', null);
        else
            player.play_from_theme(c.name, 'Taskly reminder', null);
    } catch (e) {
        logError(e, 'Taskly: could not play the reminder sound');
    }
}

var Reminders = class Reminders {
    /** opts: { tasks: TaskList, settings, changed(), openTask(id), openMenu(), onTick() } */
    constructor(opts) {
        this._o = opts;
        this._timer = 0;
        this._source = null;
    }

    start() {
        if (this._timer)
            return;
        this.check();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_S, () => {
            this.check(); // never throws, so the timer keeps running
            return GLib.SOURCE_CONTINUE;
        });
    }

    stop() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        if (this._source)
            this._source.destroy();
        this._source = null;
    }

    check() {
        try {
            this._check();
        } catch (e) {
            logError(e, 'Taskly: reminder check failed');
        }
    }

    _check() {
        const { tasks, settings } = this._o;
        const now = new Date();
        const due = tasks.dueReminders(now);
        if (due.length) {
            if (settings.get_boolean('notifications')) {
                // On-time reminders always get their own notification (several can share 09:00); only ones missed
                // while the PC was off or asleep are summed up when there are many.
                const { onTime, missed } = TaskList.splitMissed(due, now);
                onTime.forEach(t => this._notify(t, now));
                if (missed.length > MAX_SINGLE)
                    this._summary(missed.length);
                else
                    missed.forEach(t => this._notify(t, now));
                playSound(settings);
            }
            due.forEach(t => tasks.markNotified(t.id));
            this._o.changed();
        }
        if (this._o.onTick)
            this._o.onTick(now);
    }

    _ensureSource() {
        if (!this._source) {
            this._source = new MessageTray.Source('Taskly', 'alarm-symbolic');
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        return this._source;
    }

    _notify(task, now) {
        const source = this._ensureSource();
        const bits = [R.dueLabel(R.parseLocal(task.due), now)];
        if (task.repeat)
            bits.push(`↻ ${R.repeatLabel(task.repeat)}`);
        if (task.list)
            bits.push(`#${task.list}`);
        const n = new MessageTray.Notification(source, task.title, bits.join(' · '));
        n.setUrgency(MessageTray.Urgency.HIGH);
        n.setTransient(false);
        n.taskId = task.id;
        const id = task.id;
        const act = fn => () => {
            if (!this._timer || !this._o.tasks.get(id))
                return;
            fn();
            this._o.changed();
        };
        n.addAction('Done', act(() => {
            if (!this._o.tasks.get(id).done)
                this._o.tasks.toggle(id);
        }));
        n.addAction('10 min', act(() => this._o.tasks.snooze(id, Date.now() + 10 * 60e3)));
        n.addAction('1 hour', act(() => this._o.tasks.snooze(id, Date.now() + 60 * 60e3)));
        n.addAction('Tomorrow', act(() => {
            const t = this._o.tasks.get(id);
            const at = R.parseLocal(t.due); // null if the date was removed meanwhile: use the default time
            const [h, m] = at ? [at.getHours(), at.getMinutes()]
                : (this._o.settings.get_string('default-time').match(/^(\d{1,2}):(\d{2})$/) || [0, 9, 0]).slice(1).map(Number);
            const tomorrow = R.addDays(new Date(), 1);
            tomorrow.setHours(h, m, 0, 0);
            this._o.tasks.snooze(id, tomorrow.getTime());
        }));
        n.connect('activated', () => this._o.openTask(id));
        source.showNotification(n);
    }

    _summary(count) {
        const source = this._ensureSource();
        const n = new MessageTray.Notification(source, `${count} reminders missed`, 'Open Taskly to see them');
        n.setUrgency(MessageTray.Urgency.HIGH);
        n.setTransient(false);
        n.connect('activated', () => this._o.openMenu());
        source.showNotification(n);
    }

};
