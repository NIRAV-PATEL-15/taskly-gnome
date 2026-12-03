'use strict';
// Settings inside the drop-down: theme, default reminder time, auto-remove done, notifications, sound, badge,
// clear done, shortcut.
const { St, Clutter } = imports.gi;
const Me = imports.misc.extensionUtils.getCurrentExtension();
const { SOUNDS, playSound } = Me.imports.reminders;

const THEMES = ['auto', 'dark', 'light'];
const THEME_LABEL = { auto: 'Auto', dark: 'Dark', light: 'Light' };
const REMOVE_AFTER = [0, 1, 7, 30];

function shortcutText(settings) {
    const a = settings.get_strv('toggle-taskly')[0];
    if (!a)
        return 'None';
    const names = { Control: 'Ctrl', Primary: 'Ctrl', Alt: 'Alt', Super: 'Super', Shift: 'Shift' };
    const mods = [...a.matchAll(/<([^>]+)>/g)].map(m => names[m[1]] || m[1]);
    const key = a.replace(/<[^>]+>/g, '');
    return [...mods, key.length === 1 ? key.toUpperCase() : key].join('+');
}

/** 'H:MM' or 'HH:MM' with a real time -> 'HH:MM', else null. */
function cleanTime(text) {
    const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
    if (!m || +m[1] > 23 || +m[2] > 59)
        return null;
    return `${m[1].padStart(2, '0')}:${m[2]}`;
}

var SettingsView = class SettingsView {
    /** ctx: { settings, onBack(), onClearDone() -> number } */
    constructor(ctx) {
        const s = ctx.settings;
        this.actor = new St.BoxLayout({ vertical: true, style_class: 'taskly-settings', x_expand: true });
        const back = new St.Button({ label: '‹  Settings', style_class: 'taskly-back', x_align: Clutter.ActorAlign.START });
        back.connect('clicked', () => ctx.onBack());
        this.actor.add_child(back);

        const row = (title, sub, control) => {
            const line = new St.BoxLayout({ style_class: 'taskly-setting', x_expand: true });
            const t = new St.BoxLayout({ vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER });
            t.add_child(new St.Label({ text: title, style_class: 'taskly-title' }));
            if (sub)
                t.add_child(new St.Label({ text: sub, style_class: 'taskly-meta' }));
            line.add_child(t);
            line.add_child(control);
            this.actor.add_child(line);
        };
        const chip = (labelFn, onClick) => {
            const b = new St.Button({ style_class: 'taskly-btn', y_align: Clutter.ActorAlign.CENTER, label: labelFn() });
            b.connect('clicked', () => {
                onClick();
                b.label = labelFn();
            });
            return b;
        };
        const toggle = key => chip(() => (s.get_boolean(key) ? 'On' : 'Off'), () => s.set_boolean(key, !s.get_boolean(key)));

        row('Theme', 'Auto follows the system style', chip(() => THEME_LABEL[s.get_string('theme')] || 'Auto', () => {
            const i = THEMES.indexOf(s.get_string('theme'));
            s.set_string('theme', THEMES[(i + 1) % THEMES.length]);
        }));

        const time = new St.Entry({ text: s.get_string('default-time'), style_class: 'taskly-field time', can_focus: true,
            y_align: Clutter.ActorAlign.CENTER });
        const commit = () => {
            const t = cleanTime(time.text);
            if (t)
                s.set_string('default-time', t);
            time.text = s.get_string('default-time');
        };
        time.clutter_text.connect('activate', commit);
        time.clutter_text.connect('key-focus-out', commit);
        row('Default reminder time', 'For a date without a time', time);

        row('Remove done tasks', 'Done tasks stay struck through until then', chip(() => {
            const d = s.get_uint('remove-done-after');
            return d === 0 ? 'Never' : `After ${d} day${d === 1 ? '' : 's'}`;
        }, () => {
            const i = REMOVE_AFTER.indexOf(s.get_uint('remove-done-after'));
            s.set_uint('remove-done-after', REMOVE_AFTER[(i + 1) % REMOVE_AFTER.length]);
        }));
        row('Reminders', 'Notifications at the due time', toggle('notifications'));
        // Sound: Off -> Complete -> Bell -> … -> Off, playing each one as you pick it
        const soundLabel = () => {
            if (!s.get_boolean('sound'))
                return 'Off';
            if (s.get_string('sound-file').trim())
                return 'Own file';
            const found = SOUNDS.find(([n]) => n === s.get_string('sound-name'));
            return found ? found[1] : s.get_string('sound-name');
        };
        const sound = chip(soundLabel, () => {
            if (!s.get_boolean('sound')) {
                s.set_boolean('sound', true);
                s.set_string('sound-name', SOUNDS[0][0]);
            } else {
                s.reset('sound-file');
                const i = SOUNDS.findIndex(([n]) => n === s.get_string('sound-name'));
                if (i === SOUNDS.length - 1)
                    s.set_boolean('sound', false);
                else
                    s.set_string('sound-name', SOUNDS[i + 1][0]);
            }
            playSound(s);
        });
        sound.accessible_name = 'Reminder sound';
        row('Sound', 'Click to hear the next one', sound);
        row('Badge', 'Due-today count on the top-bar icon', toggle('badge'));
        row('Shortcut', 'Change with gsettings (see README)',
            new St.Label({ text: shortcutText(s), style_class: 'taskly-kbd', y_align: Clutter.ActorAlign.CENTER }));

        let armed = false;
        const clear = new St.Button({ label: 'Clear done tasks now', style_class: 'taskly-danger', x_align: Clutter.ActorAlign.START });
        clear.connect('clicked', () => {
            if (!armed) {
                armed = true;
                clear.label = 'Click again to delete all done tasks';
                return;
            }
            const n = ctx.onClearDone();
            clear.label = `Removed ${n} done task${n === 1 ? '' : 's'}`;
        });
        this.actor.add_child(clear);
    }

    destroy() {
        this.actor.destroy();
    }
};
