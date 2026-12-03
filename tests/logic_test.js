// Plain-gjs tests for the pure logic modules. Usage: TZ=Europe/London gjs tests/logic_test.js (from the repo root)
imports.searchPath.unshift('extension');
const R = imports.recur;

function assert(ok, msg) { if (!ok) { printerr(`FAIL: ${msg}`); imports.system.exit(1); } }
function eq(a, b, msg) { assert(a === b, `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function test(name, fn) { fn(); print(`ok - ${name}`); }
const L = s => R.parseLocal(s);
const F = d => (d ? R.formatLocal(d) : null);
const NOW = new Date(2026, 11, 3, 14, 0); // Thu 3 Dec 2026 14:00

test('round_trip', () => {
    eq(F(L('2026-12-24T07:05')), '2026-12-24T07:05', 'round trip');
});

test('step_month_clamps', () => {
    const r = { every: 1, unit: 'month', monthDay: 31 };
    const feb = R.step(L('2027-01-31T10:00'), r);
    eq(F(feb), '2027-02-28T10:00', 'Jan 31 -> Feb 28');
    eq(F(R.step(feb, r)), '2027-03-31T10:00', 'Feb 28 -> Mar 31');
});

test('step_last_day', () => {
    eq(F(R.step(L('2027-04-30T09:00'), { every: 1, unit: 'month', monthDay: -1 })), '2027-05-31T09:00', 'last day');
});

test('step_year_leap', () => {
    eq(F(R.step(L('2028-02-29T09:00'), { every: 1, unit: 'year' })), '2029-02-28T09:00', 'leap year');
});

test('step_weekdays', () => {
    eq(F(R.step(L('2026-12-04T09:30'), { every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] })), '2026-12-07T09:30', 'Fri -> Mon');
});

test('step_units', () => {
    eq(F(R.step(L('2026-12-03T09:00'), { every: 3, unit: 'day' })), '2026-12-06T09:00', '3 days');
    eq(F(R.step(L('2026-12-03T09:00'), { every: 2, unit: 'week' })), '2026-12-17T09:00', '2 weeks');
});

test('next_after_skips_past', () => {
    eq(F(R.nextAfter(L('2026-11-01T09:00'), { every: 3, unit: 'day' }, NOW)), '2026-12-04T09:00', 'grid of 3 days');
    eq(F(R.nextAfter(L('2026-12-10T09:00'), { every: 1, unit: 'day' }, NOW)), '2026-12-11T09:00', 'steps at least once');
});

test('first_on_or_after', () => {
    eq(F(R.firstOnOrAfter(L('2026-12-03T07:00'), { every: 1, unit: 'week', weekdays: [1, 4] }, NOW)), '2026-12-07T07:00', 'mon/thu');
    eq(F(R.firstOnOrAfter(L('2026-12-03T10:00'), { every: 1, unit: 'month', monthDay: 15 }, NOW)), '2026-12-15T10:00', '15th');
    eq(F(R.firstOnOrAfter(L('2026-12-03T10:00'), { every: 1, unit: 'month', monthDay: 1 }, NOW)), '2027-01-01T10:00', '1st');
    eq(F(R.firstOnOrAfter(L('2026-12-03T09:00'), { every: 3, unit: 'day' }, NOW)), '2026-12-04T09:00', 'interval');
    eq(F(R.firstOnOrAfter(L('2026-12-03T18:00'), { every: 1, unit: 'day' }, NOW)), '2026-12-03T18:00', 'start itself');
});

test('dst_keeps_wall_time', () => {
    const r = { every: 1, unit: 'day' };
    const a = R.step(L('2026-03-28T09:00'), r);
    const b = R.step(a, r);
    eq(a.getHours(), 9, '29 Mar'); eq(b.getHours(), 9, '30 Mar');
    eq(F(b), '2026-03-30T09:00', 'date');
});

test('labels', () => {
    eq(R.repeatLabel({ every: 1, unit: 'day' }), 'daily', 'daily');
    eq(R.repeatLabel({ every: 1, unit: 'week' }), 'weekly', 'weekly');
    eq(R.repeatLabel({ every: 1, unit: 'month' }), 'monthly', 'monthly');
    eq(R.repeatLabel({ every: 1, unit: 'year' }), 'yearly', 'yearly');
    eq(R.repeatLabel({ every: 3, unit: 'day' }), 'every 3 days', '3 days');
    eq(R.repeatLabel({ every: 1, unit: 'week', weekdays: [5, 4, 3, 2, 1] }), 'weekdays', 'weekdays');
    eq(R.repeatLabel({ every: 1, unit: 'week', weekdays: [4, 1] }), 'Mon, Thu', 'mon thu');
    eq(R.repeatLabel({ every: 1, unit: 'month', monthDay: 1 }), 'monthly on 1st', '1st');
    eq(R.repeatLabel({ every: 1, unit: 'month', monthDay: -1 }), 'monthly on last day', 'last');
    eq(R.repeatLabel({ every: 2, unit: 'month', monthDay: 15 }), 'every 2 months on 15th', '2 months');
    eq(R.dayLabel(L('2026-12-03T16:00'), NOW), 'Today · Thu 3 Dec', 'today');
    eq(R.dayLabel(L('2026-12-04T09:00'), NOW), 'Tomorrow · Fri 4 Dec', 'tomorrow');
    eq(R.dayLabel(L('2026-12-02T09:00'), NOW), 'Yesterday · Wed 2 Dec', 'yesterday');
    eq(R.dayLabel(L('2026-12-05T09:00'), NOW), 'Sat 5 Dec', 'sat');
    eq(R.dayLabel(L('2027-01-01T10:00'), NOW), 'Fri 1 Jan 2027', 'next year');
    eq(R.timeLabel(L('2026-12-04T09:30')), '9:30', 'time');
    eq(R.dueLabel(L('2026-12-03T16:00'), NOW), 'Today 16:00', 'due today');
    eq(R.dueLabel(L('2026-12-02T17:00'), NOW), 'Yesterday 17:00', 'due yesterday');
    eq(R.dueLabel(L('2026-12-04T09:00'), NOW), 'Tomorrow 9:00', 'due tomorrow');
    eq(R.dueLabel(L('2026-12-05T09:00'), NOW), 'Sat 9:00', 'due sat');
    eq(R.dueLabel(L('2027-01-01T10:00'), NOW), 'Fri 1 Jan 10:00', 'due far');
    eq(R.dayKey(L('2026-12-05T09:00')), '2026-12-05', 'day key');
});

const { parse } = imports.parse;

test('parse_table', () => {
    const rows = [
        ['Pay rent every month on 1st 10am', 'Pay rent', '2027-01-01T10:00', 'monthly on 1st', null, false],
        ['Gym every mon and thu 7am', 'Gym', '2026-12-07T07:00', 'Mon, Thu', null, false],
        ['Call mom tomorrow 6pm', 'Call mom', '2026-12-04T18:00', null, null, false],
        ['Standup every weekday 9:30', 'Standup', '2026-12-04T09:30', 'weekdays', null, false],
        ['Water plants every 3 days', 'Water plants', '2026-12-04T09:00', 'every 3 days', null, false],
        ['Pay gas bill every month on 15th 10am #home !', 'Pay gas bill', '2026-12-15T10:00', 'monthly on 15th', 'home', true],
        ['Review PR #42 today 4pm', 'Review PR #42', '2026-12-03T16:00', null, null, false],
        ['Ship it tonight', 'Ship it', '2026-12-03T20:00', null, null, false],
        ['Standup at 10am', 'Standup', '2026-12-04T10:00', null, null, false],
        ['Dentist on next friday', 'Dentist', '2026-12-11T09:00', null, null, false],
        ['Party 24 dec 7pm', 'Party', '2026-12-24T19:00', null, null, false],
        ['Renew 2027-03-02', 'Renew', '2027-03-02T09:00', null, null, false],
        ['Tea in 30 min', 'Tea', '2026-12-03T14:30', null, null, false],
        ['Read "every day I\'m hustling"', 'Read every day I\'m hustling', null, null, null, false],
        ['Call 911 later', 'Call 911 later', null, null, null, false],
        ['Buy milk', 'Buy milk', null, null, null, false],
        // extra cases beyond the plan's table
        ['Daily standup', 'Standup', '2026-12-04T09:00', 'daily', null, false],
        ['Taxes dec 5', 'Taxes', '2026-12-05T09:00', null, null, false],
        ['Taxes nov 5', 'Taxes', '2027-11-05T09:00', null, null, false],
        ['Gym friday', 'Gym', '2026-12-04T09:00', null, null, false],
        ['Lunch noon tomorrow', 'Lunch', '2026-12-04T12:00', null, null, false],
        ['Rent every month on last day', 'Rent', '2026-12-31T09:00', 'monthly on last day', null, false],
        ['Stretch in 2 hours', 'Stretch', '2026-12-03T16:00', null, null, false],
        ['Bins weekly #home-chores', 'Bins', '2026-12-04T09:00', 'weekly', 'home-chores', false],
    ];
    for (const [input, title, due, rep, list, star] of rows) {
        const p = parse(input, NOW);
        eq(p.title, title, `${input} title`);
        eq(F(p.due), due, `${input} due`);
        eq(p.repeat ? R.repeatLabel(p.repeat) : null, rep, `${input} repeat`);
        eq(p.list, list, `${input} list`);
        eq(p.star, star, `${input} star`);
    }
});

test('parse_default_time', () => {
    eq(F(parse('Run tomorrow', NOW, { defaultTime: '07:15' }).due), '2026-12-04T07:15', 'default time');
});
