'use strict';
// The task list: add, edit, check off, repeat, undo, day groups, reminders. Pure JS (only recur.js).
// Dues are stored as local wall time 'YYYY-MM-DDTHH:MM'; every due has a time.
function _recur() {
    try {
        return imports.misc.extensionUtils.getCurrentExtension().imports.recur;
    } catch (e) {
        return imports.recur; // plain gjs (tests): extension/ is on the search path
    }
}
const R = _recur();

const UNITS = ['minute', 'hour', 'day', 'week', 'month', 'year'];
let _counter = 0;
const newId = () => `${Date.now().toString(36)}${(_counter++).toString(36)}`;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const copy = x => JSON.parse(JSON.stringify(x));

function cleanRule(r) {
    if (!r || typeof r !== 'object' || !UNITS.includes(r.unit))
        return null;
    const out = { every: Math.min(R.MAX_EVERY, Math.max(1, Math.floor(+r.every) || 1)), unit: r.unit };
    if (Array.isArray(r.weekdays)) {
        const w = [...new Set(r.weekdays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
        if (w.length)
            out.weekdays = w;
    }
    if (Number.isInteger(r.monthDay) && (r.monthDay === -1 || (r.monthDay >= 1 && r.monthDay <= 31)))
        out.monthDay = r.monthDay;
    return out;
}

function cleanTask(t) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.title !== 'string' || !t.title)
        return null;
    const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
    return {
        id: t.id,
        title: t.title,
        notes: typeof t.notes === 'string' ? t.notes : '',
        done: t.done === true,
        doneAt: num(t.doneAt),
        created: num(t.created) || 0,
        due: R.parseLocal(t.due) ? t.due : null,
        repeat: cleanRule(t.repeat),
        star: t.star === true,
        list: typeof t.list === 'string' && t.list ? t.list : null,
        subtasks: Array.isArray(t.subtasks) ? t.subtasks.filter(s => s && typeof s.id === 'string' && typeof s.title === 'string')
            .map(s => ({ id: s.id, title: s.title, done: s.done === true })) : [],
        lastNotified: typeof t.lastNotified === 'string' ? t.lastNotified : null,
        snoozedUntil: num(t.snoozedUntil),
        occurrenceOf: typeof t.occurrenceOf === 'string' ? t.occurrenceOf : null,
    };
}

var TaskList = class TaskList {
    constructor({ now = () => Date.now() } = {}) {
        this._now = now;
        this._items = [];
        this._snapshot = null;
    }

    get items() {
        return this._items;
    }

    get(id) {
        return this._items.find(t => t.id === id) || null;
    }

    /** A monthly or yearly rule keeps the due's day (so the 31st doesn't drift to the 28th after February, and
     *  29 Feb comes back in leap years). `force` re-pins after the task moved to another day; "last day" stays. */
    _pinMonthDay(t, force = false) {
        const r = t.repeat;
        if (!r || !t.due || r.weekdays || (r.unit !== 'month' && r.unit !== 'year'))
            return;
        if (!r.monthDay || (force && r.monthDay !== -1))
            r.monthDay = R.parseLocal(t.due).getDate();
    }

    /** End the undo window (any other change makes the snapshot stale). */
    dropUndo() {
        this._snapshot = null;
    }

    add({ title, due = null, repeat = null, list = null, star = false, notes = '' }) {
        const t = cleanTask({
            id: newId(), title: String(title).trim() || 'Untitled', notes, done: false, created: this._now(),
            due: due ? R.safeFormat(due) : null, repeat, star: !!star, list, subtasks: [],
        });
        this._pinMonthDay(t);
        this._items.push(t);
        this.dropUndo();
        return t;
    }

    /** fields: title, notes, due (Date|null), repeat, list, star. A new due clears reminder state. */
    update(id, fields) {
        const t = this.get(id);
        if (!t)
            return;
        this.dropUndo();
        let moved = false;
        if (typeof fields.title === 'string' && fields.title.trim())
            t.title = fields.title.trim();
        if (typeof fields.notes === 'string')
            t.notes = fields.notes;
        if ('due' in fields) {
            const due = fields.due ? R.safeFormat(fields.due) : null;
            if ((due || !fields.due) && due !== t.due) { // an unusable date (NaN, past year 9999) is ignored
                moved = true;
                t.due = due;
                t.lastNotified = null;
                t.snoozedUntil = null;
            }
        }
        if ('repeat' in fields)
            t.repeat = cleanRule(fields.repeat);
        if ('list' in fields)
            t.list = fields.list || null;
        if ('star' in fields)
            t.star = !!fields.star;
        this._pinMonthDay(t, moved && !('repeat' in fields));
    }

    /** Check or un-check. Returns the undo label. */
    toggle(id) {
        const t = this.get(id);
        if (!t)
            return '';
        this._snap();
        if (t.done) {
            if (t.occurrenceOf) { // un-checking a past occurrence moves its task back to that date
                const src = this.get(t.occurrenceOf);
                if (!src || src.done) { // its task is gone: it becomes an ordinary open task
                    Object.assign(t, { done: false, doneAt: null, occurrenceOf: null });
                    return `Not done “${clip(t.title, 20)}”`;
                }
                this._items = this._items.filter(x => x !== t);
                {
                    src.due = t.due;
                    src.lastNotified = t.due;
                    src.snoozedUntil = null;
                    src.subtasks = copy(t.subtasks);
                }
                return `Not done “${clip(t.title, 20)}”`;
            }
            t.done = false;
            t.doneAt = null;
            return `Not done “${clip(t.title, 20)}”`;
        }
        if (t.repeat && t.due) {
            const occ = Object.assign(copy(t), {
                id: newId(), done: true, doneAt: this._now(), occurrenceOf: t.id, lastNotified: t.due, snoozedUntil: null,
            });
            this._items.push(occ);
            const next = R.safeFormat(R.nextAfter(R.parseLocal(t.due), t.repeat, new Date(this._now())));
            if (!next) { // the rule runs past year 9999: finish the task instead
                this._items = this._items.filter(x => x !== occ);
                t.done = true;
                t.doneAt = this._now();
                return `Done “${clip(t.title, 22)}”`;
            }
            t.due = next;
            t.lastNotified = null;
            t.snoozedUntil = null;
            t.subtasks.forEach(s => (s.done = false));
            return `↻ Next: ${R.dueLabel(R.parseLocal(t.due), new Date(this._now()))}`;
        }
        t.done = true;
        t.doneAt = this._now();
        return `Done “${clip(t.title, 22)}”`;
    }

    remove(id) {
        const t = this.get(id);
        if (!t)
            return '';
        this._snap();
        this._items = this._items.filter(x => x !== t);
        return `Deleted “${clip(t.title, 20)}”`;
    }

    toggleStar(id) {
        this.dropUndo();
        const t = this.get(id);
        if (t)
            t.star = !t.star;
    }

    stopRepeating(id) {
        this.dropUndo();
        const t = this.get(id);
        if (t)
            t.repeat = null;
    }

    addSubtask(id, title) {
        this.dropUndo();
        const t = this.get(id);
        if (t && String(title).trim())
            t.subtasks.push({ id: newId(), title: String(title).trim(), done: false });
    }

    toggleSubtask(id, subId) {
        this.dropUndo();
        const s = this.get(id) && this.get(id).subtasks.find(x => x.id === subId);
        if (s)
            s.done = !s.done;
    }

    removeSubtask(id, subId) {
        this.dropUndo();
        const t = this.get(id);
        if (t)
            t.subtasks = t.subtasks.filter(x => x.id !== subId);
    }

    _snap() {
        this._snapshot = copy(this._items);
    }

    /** Undo the last check or delete (one level). */
    undo() {
        if (!this._snapshot)
            return false;
        this._items = this._snapshot;
        this._snapshot = null;
        return true;
    }

    /** [{ key, kind: 'overdue'|'day'|'nodate', label, tasks, done, total }] in display order. */
    groups(now, query = '') {
        const q = query.trim().toLowerCase();
        const match = t => !q || (q.startsWith('#') ? (t.list || '').toLowerCase() === q.slice(1)
            : t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q));
        const byKey = new Map();
        for (const t of this._items.filter(match)) {
            const due = t.due && R.parseLocal(t.due);
            let key, kind, label;
            if (!due) {
                [key, kind, label] = ['8', 'nodate', 'No date'];
            } else if (!t.done && due < now) {
                [key, kind, label] = ['0', 'overdue', 'Overdue'];
            } else {
                [key, kind, label] = [`1${R.dayKey(due)}`, 'day', R.dayLabel(due, now)];
            }
            if (!byKey.has(key))
                byKey.set(key, { key, kind, label, tasks: [], done: 0, total: 0 });
            byKey.get(key).tasks.push(t);
        }
        const groups = [...byKey.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        for (const g of groups) {
            g.tasks.sort((a, b) => (b.star - a.star) ||
                (g.kind === 'nodate' ? a.created - b.created : (a.due < b.due ? -1 : a.due > b.due ? 1 : 0)));
            g.total = g.tasks.length;
            g.done = g.tasks.filter(t => t.done).length;
        }
        return groups;
    }

    /** Open tasks that are overdue or due today. */
    badgeCount(now) {
        return this._items.filter(t => {
            const d = !t.done && t.due && R.parseLocal(t.due);
            return d && (d < now || R.sameDay(d, now));
        }).length;
    }

    /** Open tasks whose reminder is due now and hasn't been shown for this due time. */
    dueReminders(now) {
        const n = now.getTime();
        return this._items.filter(t => !t.done && !t.occurrenceOf && R.parseLocal(t.due) && R.parseLocal(t.due).getTime() <= n &&
            t.lastNotified !== t.due && (t.snoozedUntil === null || t.snoozedUntil <= n))
            .sort((a, b) => (a.due < b.due ? -1 : 1));
    }

    /** A reminder was shown. Minute/hour repeats ("every 20 min") then move on by themselves, so they nudge again. */
    markNotified(id) {
        this.dropUndo();
        const t = this.get(id);
        if (!t)
            return;
        t.lastNotified = t.due;
        t.snoozedUntil = null;
        const d = R.parseLocal(t.due);
        if (d && R.intervalMs(t.repeat)) {
            const next = R.safeFormat(R.nextAfter(d, t.repeat, new Date(this._now())));
            if (next) {
                t.due = next;
                t.lastNotified = null;
            }
        }
    }

    snooze(id, untilMs) {
        this.dropUndo();
        const t = this.get(id);
        if (t) {
            t.snoozedUntil = untilMs;
            t.lastNotified = null;
        }
    }

    /** Delete tasks done more than `days` days ago (0 = never). Returns how many. */
    purgeDone(days, now) {
        if (!days)
            return 0;
        const limit = now.getTime() - days * 864e5;
        const before = this._items.length;
        this._items = this._items.filter(t => !(t.done && t.doneAt !== null && t.doneAt < limit));
        if (this._items.length !== before)
            this.dropUndo();
        return before - this._items.length;
    }

    /** Delete every done task now. */
    clearDone() {
        this.dropUndo();
        const before = this._items.length;
        this._items = this._items.filter(t => !t.done);
        return before - this._items.length;
    }

    /** Split due reminders into on-time ones and ones missed (due more than `graceMs` ago: PC off, suspended). */
    static splitMissed(due, now, graceMs = 120e3) {
        const limit = now.getTime() - graceMs;
        const missed = due.filter(t => { const d = R.parseLocal(t.due); return d && d.getTime() < limit; });
        return { onTime: due.filter(t => !missed.includes(t)), missed };
    }

    toJSON() {
        return { version: 1, tasks: copy(this._items) };
    }

    static check(json) {
        return json && typeof json === 'object' && Array.isArray(json.tasks) ? 'ok' : 'invalid';
    }

    static fromJSON(json, opts) {
        const list = new TaskList(opts);
        if (TaskList.check(json) === 'ok')
            list._items = json.tasks.map(cleanTask).filter(Boolean);
        return list;
    }
};
