'use strict';
// One task row: round checkbox, title (struck through when done), meta line, star; hover actions ★ ✎ ✕.
// Clicking the row checks it off; only the pencil opens the editor.
const { St, Clutter } = imports.gi;
const Me = imports.misc.extensionUtils.getCurrentExtension();
const R = Me.imports.recur;

function iconButton(name, tooltip, onClick) {
    const b = new St.Button({
        style_class: 'taskly-ib', can_focus: false, reactive: true, track_hover: true, accessible_name: tooltip,
        child: new St.Icon({ icon_name: name, icon_size: 14 }),
    });
    b.connect('clicked', () => onClick());
    return b;
}

/** Wrap a label so a done item gets a line drawn through it (a 1.5 px bar over the text, like the mockup). */
function struck(label, done) {
    if (!done)
        return label;
    const bin = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_align: Clutter.ActorAlign.START });
    bin.add_child(label);
    bin.add_child(new St.Widget({ style_class: 'taskly-strike', x_expand: true, x_align: Clutter.ActorAlign.FILL,
        y_align: Clutter.ActorAlign.CENTER }));
    return bin;
}

/** The grey line under the title: time (or full date when overdue/done), repeat, list, subtasks. */
function metaText(task, now) {
    const bits = [];
    if (task.due) {
        const d = R.parseLocal(task.due);
        bits.push(!task.done && d < now ? R.dueLabel(d, now) : `⏰ ${R.timeLabel(d)}`);
    }
    if (!task.done && task.snoozedUntil && task.snoozedUntil > now.getTime()) // "10 min" on a reminder
        bits.push(`💤 ${R.dueLabel(new Date(task.snoozedUntil), now)}`);
    if (task.repeat)
        bits.push(`↻ ${R.repeatLabel(task.repeat)}`);
    if (task.list)
        bits.push(`#${task.list}`);
    if (task.subtasks.length)
        bits.push(`☑ ${task.subtasks.filter(s => s.done).length}/${task.subtasks.length}`);
    if (task.notes)
        bits.push('✎ note');
    return bits.join('  ·  ');
}

var TaskRow = class TaskRow {
    /** handlers: { onToggle(task), onStar(task), onEdit(task), onDelete(task) } */
    constructor(task, now, handlers) {
        this.task = task;
        const overdue = !task.done && task.due && R.parseLocal(task.due) < now;

        this._check = new St.Bin({ style_class: 'taskly-ck', y_align: Clutter.ActorAlign.START });
        if (task.done)
            this._check.set_child(new St.Icon({ icon_name: 'object-select-symbolic', icon_size: 11, style_class: 'taskly-ck-icon' }));

        const text = new St.BoxLayout({ vertical: true, x_expand: true, style_class: 'taskly-text' });
        text.add_child(struck(new St.Label({ text: task.title, style_class: 'taskly-title' }), task.done));
        const meta = metaText(task, now);
        if (meta)
            text.add_child(new St.Label({ text: meta, style_class: `taskly-meta${overdue ? ' overdue' : ''}` }));

        this._acts = new St.BoxLayout({ style_class: 'taskly-acts', y_align: Clutter.ActorAlign.CENTER, visible: false });
        this._acts.add_child(iconButton(task.star ? 'starred-symbolic' : 'non-starred-symbolic', task.star ? 'Unstar' : 'Star',
            () => handlers.onStar(task)));
        this._acts.add_child(iconButton('document-edit-symbolic', 'Edit', () => handlers.onEdit(task)));
        this._acts.add_child(iconButton('window-close-symbolic', 'Delete', () => handlers.onDelete(task)));

        this._star = new St.Icon({ icon_name: 'starred-symbolic', icon_size: 13, style_class: 'taskly-star',
            y_align: Clutter.ActorAlign.START, visible: task.star });

        const line = new St.BoxLayout({ style_class: 'taskly-line', x_expand: true });
        [this._check, text, this._star, this._acts].forEach(a => line.add_child(a));
        this.actor = new St.Button({ style_class: `taskly-row${task.done ? ' done' : ''}`, child: line, x_expand: true,
            reactive: true, track_hover: true, can_focus: false, accessible_name: task.title });
        this.actor.connect('clicked', () => handlers.onToggle(task));
        this.actor.connect('notify::hover', () => this._sync());
        this._selected = false;
    }

    setSelected(s) {
        this._selected = s;
        if (s)
            this.actor.add_style_pseudo_class('selected');
        else
            this.actor.remove_style_pseudo_class('selected');
        this._sync();
    }

    _sync() {
        const show = this._selected || this.actor.hover;
        this._acts.visible = show;
        this._star.visible = this.task.star && !show;
    }
};
