'use strict';
// In-place task editor: title, When (quick-add phrases), notes, subtasks, Stop repeating / Cancel / Save.
const { St, Clutter } = imports.gi;
const Me = imports.misc.extensionUtils.getCurrentExtension();
const R = Me.imports.recur;
const { parse } = Me.imports.parse;
const { struck } = Me.imports.row;

const NO_DATE = /^(none|no date|clear|-)$/i;

/** Chips for a parse result: 📅 due, ↻ repeat, #list, ★. Shared with the quick-add preview. */
function chipTexts(p, now) {
    const out = [];
    if (p.due)
        out.push(`📅 ${R.dueLabel(p.due, now)}`);
    if (p.repeat)
        out.push(`↻ ${R.repeatLabel(p.repeat)}`);
    if (p.list)
        out.push(`#${p.list}`);
    if (p.star)
        out.push('★ starred');
    return out;
}

function fillChips(box, texts) {
    box.destroy_all_children();
    for (const t of texts)
        box.add_child(new St.Label({ text: t, style_class: 'taskly-chip' }));
    box.visible = texts.length > 0;
}

var TaskEditor = class TaskEditor {
    /**
     * ctx: { tasks: TaskList, defaultTime: () => 'HH:MM' }
     * handlers: { onSave(fields), onCancel(), onStopRepeating(), onSubtasks() }
     */
    constructor(task, ctx, handlers) {
        this._task = task;
        this._ctx = ctx;
        this._h = handlers;
        this.actor = new St.BoxLayout({ vertical: true, style_class: 'taskly-editor', x_expand: true });

        this._title = this._entry(task.title, 'Title');
        this.actor.add_child(this._title);

        this.actor.add_child(this._label('When'));
        const now = new Date();
        const current = task.due ? `Now: ${R.dueLabel(R.parseLocal(task.due), now)}${task.repeat ? ` · ↻ ${R.repeatLabel(task.repeat)}` : ''}`
            : 'No date';
        this._when = this._entry('', `${current} — type e.g. tomorrow 6pm, every 2 weeks, none`);
        this._whenChips = new St.BoxLayout({ style_class: 'taskly-chips', visible: false });
        this._when.clutter_text.connect('text-changed', () => {
            const text = this._when.text.trim();
            if (!text) {
                fillChips(this._whenChips, []);
                return;
            }
            if (NO_DATE.test(text)) {
                fillChips(this._whenChips, ['No date']);
                return;
            }
            fillChips(this._whenChips, chipTexts(this._parseWhen(), new Date()));
        });
        this.actor.add_child(this._when);
        this.actor.add_child(this._whenChips);

        this.actor.add_child(this._label('Notes'));
        this._notes = this._entry(task.notes, 'Add notes');
        this.actor.add_child(this._notes);

        this.actor.add_child(this._label('Subtasks'));
        this._subs = new St.BoxLayout({ vertical: true, style_class: 'taskly-subs' });
        this.actor.add_child(this._subs);
        this._drawSubs();
        this._newSub = this._entry('', '+ Add subtask, Enter');
        this._newSub.clutter_text.connect('activate', () => {
            const t = this._newSub.text.trim();
            if (!t)
                return;
            this._ctx.tasks.addSubtask(this._task.id, t);
            this._newSub.text = '';
            this._drawSubs();
            this._h.onSubtasks();
        });
        this.actor.add_child(this._newSub);

        const buttons = new St.BoxLayout({ style_class: 'taskly-ed-buttons', x_align: Clutter.ActorAlign.END });
        if (task.repeat)
            buttons.add_child(this._button('Stop repeating', '', () => this._h.onStopRepeating()));
        buttons.add_child(this._button('Cancel', '', () => this._h.onCancel()));
        buttons.add_child(this._button('Save', 'primary', () => this.save()));
        this.actor.add_child(buttons);

        for (const e of [this._title, this._when, this._notes])
            e.clutter_text.connect('activate', () => this.save());
        for (const e of [this._title, this._when, this._notes, this._newSub])
            e.clutter_text.connect('key-press-event', (_a, ev) => {
                if (ev.get_key_symbol() === Clutter.KEY_Escape) {
                    this._h.onCancel();
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });
    }

    focus() {
        global.stage.set_key_focus(this._title.clutter_text);
        this._title.clutter_text.set_selection(0, -1);
    }

    _parseWhen() {
        return parse(`x ${this._when.text.trim()}`, new Date(), { defaultTime: this._ctx.defaultTime() });
    }

    save() {
        const fields = { title: this._title.text, notes: this._notes.text };
        const when = this._when.text.trim();
        if (NO_DATE.test(when)) {
            fields.due = null;
            fields.repeat = null;
        } else if (when) {
            const p = this._parseWhen();
            if (p.due)
                fields.due = p.due;
            if (p.repeat)
                fields.repeat = p.repeat;
            if (p.list)
                fields.list = p.list;
            if (p.star)
                fields.star = true;
        }
        this._h.onSave(fields);
    }

    _drawSubs() {
        this._subs.destroy_all_children();
        for (const s of this._task.subtasks) {
            const check = new St.Bin({ style_class: `taskly-ck small${s.done ? ' on' : ''}`, y_align: Clutter.ActorAlign.CENTER });
            if (s.done)
                check.set_child(new St.Icon({ icon_name: 'object-select-symbolic', icon_size: 9, style_class: 'taskly-ck-icon' }));
            const label = new St.BoxLayout({ x_expand: true, y_align: Clutter.ActorAlign.CENTER });
            label.add_child(struck(new St.Label({ text: s.title, style_class: `taskly-sub-title${s.done ? ' done' : ''}` }), s.done));
            const del = new St.Button({ style_class: 'taskly-ib', child: new St.Icon({ icon_name: 'window-close-symbolic', icon_size: 12 }),
                accessible_name: 'Remove subtask' });
            del.connect('clicked', () => {
                this._ctx.tasks.removeSubtask(this._task.id, s.id);
                this._drawSubs();
                this._h.onSubtasks();
            });
            const line = new St.BoxLayout({ style_class: 'taskly-sub', x_expand: true });
            [check, label, del].forEach(a => line.add_child(a));
            const b = new St.Button({ child: line, x_expand: true, style_class: 'taskly-sub-row', can_focus: false });
            b.connect('clicked', () => {
                this._ctx.tasks.toggleSubtask(this._task.id, s.id);
                this._drawSubs();
                this._h.onSubtasks();
            });
            this._subs.add_child(b);
        }
    }

    _entry(text, hint) {
        const e = new St.Entry({ text: text || '', hint_text: hint, style_class: 'taskly-field', can_focus: true, x_expand: true });
        return e;
    }

    _label(text) {
        return new St.Label({ text, style_class: 'taskly-field-label' });
    }

    _button(label, extra, fn) {
        const b = new St.Button({ label, style_class: `taskly-btn ${extra}`, can_focus: true });
        b.connect('clicked', fn);
        return b;
    }

    destroy() {
        this.actor.destroy();
    }
};
