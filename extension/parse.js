'use strict';
// Quick-add parser: "Pay rent every month on 1st 10am #home !" -> title, due, repeat, list, star.
// Pure JS (only recur.js); every recognised piece is cut out of the title. Text in "quotes" is never parsed.
function _recur() {
    try {
        return imports.misc.extensionUtils.getCurrentExtension().imports.recur;
    } catch (e) {
        return imports.recur; // plain gjs (tests): extension/ is on the search path
    }
}
const R = _recur();

const WEEKDAY = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)';
// A lone date: full names always; short ones only after a cue, since "sun cream" and "sat nav" are not dates.
const FULL_DAY = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday)';
const SHORT_DAY = '(mon|tues|tue|wed|thurs|thur|thu|fri)';
const WORD_DAY = '(sun|sat)'; // also ordinary words: need "next"/"this", or "on" plus a time
const MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|' +
    'jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const UNITS = { hourly: 'hour', daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };

const weekdayIndex = w => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3).toLowerCase());
const monthIndex = m => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    .indexOf(m.slice(0, 3).toLowerCase());

/**
 * @param {string} text
 * @param {Date} now
 * @param {{defaultTime?: string}} opts  'HH:MM' used when a date has no time
 * @returns {{title: string, due: Date|null, repeat: object|null, list: string|null, star: boolean}}
 */
function parse(text, now, opts = {}) {
    const literals = [];
    let s = ` ${text} `.replace(/"[^"]*"/g, m => {
        literals.push(m.slice(1, -1));
        return `\u0001${literals.length - 1}\u0001`;
    });
    const o = { repeat: null, h: null, min: 0, day: null, list: null, star: false };
    // Cut the first match of `re` out of the text (leaving a \u0002 mark, so a dangling "on/at/by/for" right before a
    // cut can be dropped later) and hand its groups to `fn`. If `fn` returns false, the text is kept as it was.
    const take = (re, fn) => {
        const m = re.exec(s);
        if (!m)
            return false;
        const before = s;
        s = `${s.slice(0, m.index)} \u0002 ${s.slice(m.index + m[0].length)}`;
        if (fn(m) === false) {
            s = before;
            return false;
        }
        return true;
    };
    const w = src => new RegExp(`(?<=\\s)${src}(?=[\\s,.!?]|$)`, 'i');

    // Repeats
    take(w('every\\s+weekday'), () => (o.repeat = { every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] })) ||
    take(w(`every\\s+(${WEEKDAY}(?:\\s*(?:,|and|&)\\s*${WEEKDAY})*)`), m => {
        const days = m[1].toLowerCase().match(new RegExp(WEEKDAY, 'g')).map(weekdayIndex);
        o.repeat = { every: 1, unit: 'week', weekdays: [...new Set(days)].sort((a, b) => a - b) };
    }) ||
    take(w('every\\s+(?:(\\d+)\\s+)?(minutes?|mins?|hours?|hrs?)'), m => {
        o.repeat = { every: m[1] ? Math.min(R.MAX_EVERY, Math.max(1, +m[1])) : 1, unit: /^h/i.test(m[2]) ? 'hour' : 'minute' };
    }) ||
    take(w('every\\s+(?:(\\d+)\\s+)?(day|week|month|year)s?(?:\\s+on\\s+(?:the\\s+)?(?:(\\d{1,2})(?:st|nd|rd|th)?|(last\\s+day)))?'), m => {
        o.repeat = { every: m[1] ? Math.min(R.MAX_EVERY, Math.max(1, +m[1])) : 1, unit: m[2].toLowerCase() };
        if (o.repeat.unit === 'month' && m[4])
            o.repeat.monthDay = -1;
        else if (o.repeat.unit === 'month' && m[3] && +m[3] >= 1 && +m[3] <= 31)
            o.repeat.monthDay = +m[3];
    }) ||
    take(w('(hourly|daily|weekly|monthly|yearly)'), m => (o.repeat = { every: 1, unit: UNITS[m[1].toLowerCase()] }));

    // Times
    take(w('(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)'), m => {
        const h = +m[1];
        if (h >= 1 && h <= 12 && (!m[2] || +m[2] < 60)) {
            o.h = (h % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0);
            o.min = +(m[2] || 0);
        }
    }) ||
    take(w('(?:at\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)'), m => {
        o.h = +m[1];
        o.min = +m[2];
    }) ||
    take(w('(?:at\\s+)?(noon|midnight)'), m => {
        o.h = m[1].toLowerCase() === 'noon' ? 12 : 0;
        o.min = 0;
    });

    // Dates
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    take(w('today'), () => (o.day = today)) ||
    take(w('tonight'), () => {
        o.day = today;
        if (o.h === null) {
            o.h = 20;
            o.min = 0;
        }
    }) ||
    take(w('tomorrow'), () => (o.day = R.addDays(today, 1))) ||
    take(w('(?:in|after)\\s+(\\d+|an?)\\s+(days?|hours?|hrs?|min|mins|minutes?)'), m => {
        const n = /^an?$/i.test(m[1]) ? 1 : +m[1], u = m[2].toLowerCase();
        if (u.startsWith('d')) {
            o.day = R.addDays(today, n);
        } else {
            const x = new Date(now.getTime() + n * (u.startsWith('h') ? 3600e3 : 60e3));
            o.day = new Date(x.getFullYear(), x.getMonth(), x.getDate());
            o.h = x.getHours();
            o.min = x.getMinutes();
        }
    }) ||
    take(w('(\\d{4})-(\\d{2})-(\\d{2})'), m => {
        const d = new Date(+m[1], +m[2] - 1, +m[3]);
        if (d.getMonth() !== +m[2] - 1)
            return false;
        o.day = d;
        return true;
    }) ||
    take(w(`(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}`), m => !!(o.day = dateOf(+m[1], monthIndex(m[2]), today))) ||
    take(w(`(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?`), m => !!(o.day = dateOf(+m[2], monthIndex(m[1]), today))) ||
    take(w(`(?:on\\s+)?(?:(next|this)\\s+)?${FULL_DAY}`), m => (o.day = weekday(m[2], m[1], today))) ||
    take(w(`(?:on\\s+(?:(next|this)\\s+)?|(next|this)\\s+)${SHORT_DAY}`), m => (o.day = weekday(m[3], m[1] || m[2], today))) ||
    take(w(`(?:(next|this)\\s+|${o.h !== null ? 'on\\s+' : '(?!)'})${WORD_DAY}`), m => (o.day = weekday(m[2], m[1], today)));

    // List and star
    take(/(?<=\s)#([A-Za-z][\w-]*)(?=\s|$)/, m => (o.list = m[1]));
    take(/(?<=\s)!(?=\s|$)/, () => (o.star = true));

    // Title: drop an "on/at/by/for" left right before a cut piece ("Buy gift for wednesday"), then the marks
    let title = s.replace(/(^|\s)(on|at|by|for|from)\s+(?=\u0002)/gi, '$1').replace(/\u0002/g, ' ')
        .replace(/\s+/g, ' ').trim();
    // "remind me to …", "tell me to …" say nothing about the task itself
    title = title.replace(/^(?:please\s+)?(?:remind|tell|ping)\s+me\s+to\s+/i, '');
    title = title.replace(/\u0001(\d+)\u0001/g, (_m, i) => literals[+i]);
    if (/^[A-Z]/.test(text.trim()) && /^[a-z]/.test(title))
        title = title[0].toUpperCase() + title.slice(1);

    return { title, due: resolveDue(o, now, today, opts.defaultTime), repeat: o.repeat, list: o.list, star: o.star };
}

/** The next day `d` of month `m` from today (29 Feb: the next leap year); null if it never exists (31 Feb). */
function dateOf(d, m, today) {
    for (let y = today.getFullYear(); y <= today.getFullYear() + 8; y++) {
        const x = new Date(y, m, d);
        if (x.getMonth() === m && x >= today)
            return x;
    }
    return null;
}

/** The next given weekday after today; "next friday" is the one a week later. */
function weekday(name, cue, today) {
    let d = R.addDays(today, 1);
    while (d.getDay() !== weekdayIndex(name))
        d = R.addDays(d, 1);
    return cue && cue.toLowerCase() === 'next' ? R.addDays(d, 7) : d;
}

function resolveDue(o, now, today, defaultTime) {
    if (!o.day && o.h === null && !o.repeat)
        return null;
    const dm = /^(\d{1,2}):(\d{2})$/.exec(defaultTime || '09:00');
    const h = o.h !== null ? o.h : dm ? +dm[1] : 9;
    const min = o.h !== null ? o.min : dm ? +dm[2] : 0;
    if (o.day) {
        const d = new Date(o.day);
        d.setHours(h, min, 0, 0);
        return d;
    }
    if (o.repeat && R.intervalMs(o.repeat) && o.h === null) // "every 20 min": the first one is 20 min from now
        return R.nextAfter(new Date(Math.floor(now.getTime() / 60e3) * 60e3), o.repeat, now);
    const start = new Date(today);
    start.setHours(h, min, 0, 0);
    if (o.repeat)
        return R.firstOnOrAfter(start, o.repeat, now);
    return start > now ? start : R.addDays(start, 1);
}
