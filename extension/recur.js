'use strict';
// Dates and repeat rules. Pure JS, no Shell imports. All arithmetic is on local dates with setDate/setMonth/
// setFullYear, so a reminder keeps its wall-clock time across daylight-saving changes.
//
// Rule: { every: n, unit: 'minute'|'hour'|'day'|'week'|'month'|'year', weekdays?: [0..6] (0 = Sun), monthDay?: 1..31 | -1 (last day) }

var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = n => String(n).padStart(2, '0');

/** 'YYYY-MM-DDTHH:MM' (local wall time) -> Date, or null if it doesn't look like one. */
function parseLocal(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

/** The largest "every N" a repeat rule may have; bigger ones would push dates past year 9999. */
var MAX_EVERY = 1000;

/** formatLocal(d) if it can be read back by parseLocal (a valid date in years 1000-9999), else null. */
function safeFormat(d) {
    if (!(d instanceof Date) || isNaN(d.getTime()) || d.getFullYear() < 1000 || d.getFullYear() > 9999)
        return null;
    return formatLocal(d);
}

function formatLocal(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function dayKey(d) {
    return formatLocal(d).slice(0, 10);
}

function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
}

const lastDayOf = (y, m) => new Date(y, m + 1, 0).getDate();

/** Set the day of month on a copy of `d`, clamped to the month's length; -1 = last day. */
function withMonthDay(d, md) {
    const x = new Date(d);
    x.setDate(1);
    const last = lastDayOf(x.getFullYear(), x.getMonth());
    x.setDate(md === -1 ? last : Math.min(md, last));
    return x;
}

/** Length of one step in ms for minute/hour rules ("every 20 min"), else 0. */
function intervalMs(rule) {
    const unit = rule && !(rule.weekdays && rule.weekdays.length) && { minute: 60e3, hour: 3600e3 }[rule.unit];
    return unit ? unit * Math.max(1, rule.every || 1) : 0;
}

/** One occurrence after `d`. */
function step(d, rule) {
    const n = Math.max(1, rule.every || 1);
    const ms = intervalMs(rule);
    if (ms)
        return new Date(d.getTime() + ms);
    if (rule.weekdays && rule.weekdays.length) {
        let x = addDays(d, 1);
        while (!rule.weekdays.includes(x.getDay()))
            x = addDays(x, 1);
        return x;
    }
    if (rule.unit === 'day')
        return addDays(d, n);
    if (rule.unit === 'week')
        return addDays(d, 7 * n);
    if (rule.unit === 'month') {
        const x = new Date(d);
        x.setDate(1);
        x.setMonth(x.getMonth() + n);
        return withMonthDay(x, rule.monthDay || d.getDate());
    }
    // year: keep the month; 29 Feb becomes 28 Feb in other years and 29 Feb again in leap years (monthDay pinned)
    const x = new Date(d);
    x.setDate(1);
    x.setFullYear(x.getFullYear() + n);
    return withMonthDay(x, rule.monthDay || d.getDate());
}

/** At least one step, then the first occurrence after `now`. */
function nextAfter(d, rule, now) {
    const ms = intervalMs(rule);
    if (ms) // jump straight there: a laptop shut for a week would be thousands of 20-minute steps
        return new Date(d.getTime() + ms * Math.max(1, Math.floor((now - d) / ms) + 1));
    let x = step(d, rule);
    for (let i = 0; x <= now && i < 100000; i++)
        x = step(x, rule);
    return x;
}

/** The first occurrence on or after `start` that is after `now` (for a new repeating task without a date). */
function firstOnOrAfter(start, rule, now) {
    let x = new Date(start);
    if (intervalMs(rule))
        return x > now ? x : nextAfter(x, rule, now);
    if (rule.weekdays && rule.weekdays.length) {
        while (x <= now || !rule.weekdays.includes(x.getDay()))
            x = addDays(x, 1);
        return x;
    }
    if (rule.monthDay) {
        x = withMonthDay(x, rule.monthDay);
        while (x <= now) {
            x.setDate(1);
            x.setMonth(x.getMonth() + 1);
            x = withMonthDay(x, rule.monthDay);
        }
        return x;
    }
    while (x <= now)
        x = addDays(x, 1);
    return x;
}

const ordinal = n => {
    const t = n % 100;
    if (t >= 11 && t <= 13)
        return `${n}th`;
    return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
};

function repeatLabel(rule) {
    if (!rule)
        return '';
    if (rule.weekdays && rule.weekdays.length) {
        const s = [...rule.weekdays].sort((a, b) => a - b);
        if (s.join() === '1,2,3,4,5')
            return 'weekdays';
        if (s.length === 7)
            return 'daily';
        return s.map(i => DAY_NAMES[i]).join(', ');
    }
    const n = rule.every || 1;
    if (rule.unit === 'minute')
        return n === 1 ? 'every minute' : `every ${n} min`;
    const base = n === 1 ? { hour: 'hourly', day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[rule.unit]
        : `every ${n} ${rule.unit}s`;
    if (rule.unit === 'month' && rule.monthDay)
        return `${base} on ${rule.monthDay === -1 ? 'last day' : ordinal(rule.monthDay)}`;
    return base;
}

function timeLabel(d) {
    return `${d.getHours()}:${pad(d.getMinutes())}`;
}

/** Day heading: 'Today · Thu 3 Dec', 'Sat 5 Dec', 'Fri 1 Jan 2027'. */
function dayLabel(d, now) {
    const base = `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}` +
        (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '');
    if (sameDay(d, now))
        return `Today · ${base}`;
    if (sameDay(d, addDays(now, 1)))
        return `Tomorrow · ${base}`;
    if (sameDay(d, addDays(now, -1)))
        return `Yesterday · ${base}`;
    return base;
}

/** Due date and time in one short label: 'Today 16:00', 'Sat 9:00', 'Fri 1 Jan 10:00'. */
function dueLabel(d, now) {
    const t = timeLabel(d);
    if (sameDay(d, now))
        return `Today ${t}`;
    if (sameDay(d, addDays(now, 1)))
        return `Tomorrow ${t}`;
    if (sameDay(d, addDays(now, -1)))
        return `Yesterday ${t}`;
    const days = (d - now) / 864e5;
    if (days > 0 && days < 6)
        return `${DAY_NAMES[d.getDay()]} ${t}`;
    return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${t}`;
}
