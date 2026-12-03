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

const { TaskList } = imports.tasks;
const at = s => L(s);
const NOWMS = NOW.getTime();
function seed() {
    const t = new TaskList({ now: () => NOWMS });
    const ids = {};
    ids.bank = t.add({ title: 'Call bank about card', due: at('2026-12-02T17:00'), star: true }).id;
    ids.pr = t.add({ title: 'Review PR #42', due: at('2026-12-03T16:00'), list: 'work' }).id;
    ids.groc = t.add({ title: 'Buy groceries', due: at('2026-12-03T18:30'), list: 'home' }).id;
    ids.standup = t.add({ title: 'Standup notes', due: at('2026-12-04T09:30'), repeat: { every: 1, unit: 'week', weekdays: [1, 2, 3, 4, 5] }, list: 'work' }).id;
    ids.water = t.add({ title: 'Water plants', due: at('2026-12-05T09:00'), repeat: { every: 3, unit: 'day' }, list: 'home' }).id;
    ids.rent = t.add({ title: 'Pay rent', due: at('2027-01-01T10:00'), repeat: { every: 1, unit: 'month', monthDay: 1 }, star: true }).id;
    ids.read = t.add({ title: 'Read "Atomic Habits"' }).id;
    ids.pass = t.add({ title: 'Renew passport', list: 'home' }).id;
    return [t, ids];
}
const labels = gs => gs.map(g => g.label).join(' | ');

test('add_and_group', () => {
    const [t] = seed();
    const gs = t.groups(NOW);
    eq(labels(gs), 'Overdue | Today · Thu 3 Dec | Tomorrow · Fri 4 Dec | Sat 5 Dec | Fri 1 Jan 2027 | No date', 'groups');
    eq(gs.map(g => g.kind).join(), 'overdue,day,day,day,day,nodate', 'kinds');
    eq(gs[1].tasks.map(x => x.title).join(), 'Review PR #42,Buy groceries', 'today order');
    eq(gs[5].tasks.map(x => x.title).join(), 'Read "Atomic Habits",Renew passport', 'no date by created');
    eq(gs[1].total, 2, 'total'); eq(gs[1].done, 0, 'done');
});

test('done_stays_in_place', () => {
    const [t, ids] = seed();
    const label = t.toggle(ids.pr);
    eq(label, 'Done “Review PR #42”', 'label');
    const today = t.groups(NOW)[1];
    eq(today.tasks.map(x => `${x.title}:${x.done}`).join(), 'Review PR #42:true,Buy groceries:false', 'still there');
    eq(today.done, 1, 'done count');
    t.toggle(ids.pr);
    eq(t.groups(NOW)[1].done, 0, 'unchecked');
});

test('done_overdue_goes_to_its_day', () => {
    const [t, ids] = seed();
    t.toggle(ids.bank);
    eq(labels(t.groups(NOW)).split(' | ')[0], 'Yesterday · Wed 2 Dec', 'done overdue sits under its own day');
});

test('repeat_leaves_done_copy', () => {
    const [t, ids] = seed();
    t.update(ids.water, {});
    t.addSubtask(ids.water, 'Balcony');
    const sub = t.get(ids.water).subtasks[0];
    t.toggleSubtask(ids.water, sub.id);
    const label = t.toggle(ids.water);
    eq(label, '↻ Next: Tue 9:00', 'label');
    const water = t.get(ids.water);
    eq(water.due, '2026-12-08T09:00', 'rolled');
    eq(water.done, false, 'open');
    eq(water.subtasks[0].done, false, 'subtasks reset');
    const sat = t.groups(NOW).find(g => g.label === 'Sat 5 Dec');
    eq(sat.tasks.length, 1, 'copy on sat');
    const copy = sat.tasks[0];
    eq(copy.done && copy.occurrenceOf === ids.water && copy.title === 'Water plants', true, 'done copy');
    t.toggle(copy.id);
    eq(t.get(copy.id), null, 'copy removed');
    eq(t.get(ids.water).due, '2026-12-05T09:00', 'moved back');
});

test('repeat_far_overdue_rolls_to_future', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Plants', due: at('2026-11-01T09:00'), repeat: { every: 3, unit: 'day' } });
    t.toggle(x.id);
    eq(t.get(x.id).due, '2026-12-04T09:00', 'first future date');
});

test('monthly_keeps_day', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Bill', due: at('2027-01-31T09:00'), repeat: { every: 1, unit: 'month' } });
    eq(t.get(x.id).repeat.monthDay, 31, 'month day pinned from the due date');
});

test('undo_remove_and_toggle', () => {
    const [t, ids] = seed();
    eq(t.remove(ids.groc), 'Deleted “Buy groceries”', 'label');
    eq(t.get(ids.groc), null, 'gone');
    eq(t.undo(), true, 'undo'); eq(!!t.get(ids.groc), true, 'back');
    t.toggle(ids.water);
    t.undo();
    eq(t.get(ids.water).due, '2026-12-05T09:00', 'toggle undone');
    eq(t.items.length, 8, 'no copy left');
    eq(t.undo(), false, 'one level only');
});

test('star_first_in_group', () => {
    const [t, ids] = seed();
    t.toggleStar(ids.groc);
    eq(t.groups(NOW)[1].tasks[0].title, 'Buy groceries', 'star first');
});

test('query_filters', () => {
    const [t] = seed();
    const titles = q => t.groups(NOW, q).flatMap(g => g.tasks.map(x => x.title)).join();
    eq(titles('#work'), 'Review PR #42,Standup notes', 'list');
    eq(titles('pr'), 'Review PR #42', 'text');
});

test('badge_count', () => {
    const [t, ids] = seed();
    eq(t.badgeCount(NOW), 3, 'overdue + today');
    t.toggle(ids.pr);
    eq(t.badgeCount(NOW), 2, 'done not counted');
});

test('reminders_once', () => {
    const [t, ids] = seed();
    eq(t.dueReminders(NOW).map(x => x.title).join(), 'Call bank about card', 'only past due');
    t.markNotified(ids.bank);
    eq(t.dueReminders(NOW).length, 0, 'once');
    const t2 = TaskList.fromJSON(JSON.parse(JSON.stringify(t.toJSON())), { now: () => NOWMS });
    eq(t2.dueReminders(NOW).length, 0, 'still once after reload');
    t.update(ids.bank, { due: at('2026-12-03T13:00') });
    eq(t.dueReminders(NOW).length, 1, 'new due reminds again');
    t.toggle(ids.pr);
    eq(t.dueReminders(new Date(2026, 11, 3, 17)).map(x => x.title).join(), 'Call bank about card', 'done not reminded');
});

test('snooze', () => {
    const [t, ids] = seed();
    t.markNotified(ids.bank);
    t.snooze(ids.bank, NOWMS + 600e3);
    eq(t.dueReminders(NOW).length, 0, 'not before');
    eq(t.dueReminders(new Date(NOWMS + 601e3)).length, 1, 'after');
});

test('purge_done', () => {
    const t = new TaskList({ now: () => NOWMS });
    const a = t.add({ title: 'old' }), b = t.add({ title: 'new' });
    t.toggle(a.id); t.toggle(b.id);
    t.get(a.id).doneAt = NOWMS - 8 * 864e5;
    t.get(b.id).doneAt = NOWMS - 6 * 864e5;
    eq(t.purgeDone(0, NOW), 0, 'never');
    eq(t.purgeDone(7, NOW), 1, 'one removed');
    eq(t.items.map(x => x.title).join(), 'new', 'kept');
});

test('json_round_trip_and_invalid', () => {
    const [t] = seed();
    const t2 = TaskList.fromJSON(JSON.parse(JSON.stringify(t.toJSON())));
    eq(labels(t2.groups(NOW)), labels(t.groups(NOW)), 'round trip');
    eq(TaskList.check({}), 'invalid', 'empty object');
    eq(TaskList.check({ tasks: 3 }), 'invalid', 'bad tasks');
    eq(TaskList.check({ version: 1, tasks: [] }), 'ok', 'ok');
    const t3 = TaskList.fromJSON({ version: 1, tasks: [{ id: 'a' }, { id: 'b', title: 'B', due: 'junk' }, 5] });
    eq(t3.items.length, 1, 'bad entries skipped');
    eq(t3.items[0].due, null, 'bad due dropped');
});

// ---- final review fixes ----
test('review1_undo_never_loses_later_work', () => {
    const t = new TaskList({ now: () => NOWMS });
    const a = t.add({ title: 'A' });
    t.remove(a.id);
    const b = t.add({ title: 'B' });
    eq(t.undo(), false, 'undo is gone after another change');
    eq(t.items.map(x => x.title).join(), 'B', 'B kept');
    const c = t.add({ title: 'C', due: at('2026-12-03T13:00') });
    t.remove(b.id);
    t.markNotified(c.id);
    eq(t.undo(), false, 'a reminder firing also ends the undo window');
    t.toggle(c.id);
    t.dropUndo();
    eq(t.undo(), false, 'dropUndo ends it');
});

test('review3_prepositions_kept_unless_beside_a_cut', () => {
    for (const s of ['Turn the heating on', 'Leave porch light on', 'Drop by', 'On call rota'])
        eq(parse(s, NOW).title, s, s);
    eq(parse('Buy gift for wednesday', NOW).title, 'Buy gift', 'for + date');
    eq(parse('Plan for 2 dec', NOW).title, 'Plan', 'for + date 2');
    eq(parse('Meet at 5pm', NOW).title, 'Meet', 'at + time');
});

test('review4_short_weekdays_need_a_cue', () => {
    for (const s of ['Buy sun cream', 'Fix the sat nav', 'Ask about Sat exam', 'Put on sun cream']) {
        const p = parse(s, NOW);
        eq(p.title, s, `${s} title`);
        eq(p.due, null, `${s} due`);
    }
    eq(F(parse('Gym on fri', NOW).due), '2026-12-04T09:00', 'on fri');
    eq(F(parse('Gym next sat', NOW).due), '2026-12-12T09:00', 'next sat');
    eq(F(parse('Gym friday', NOW).due), '2026-12-04T09:00', 'full name');
    eq(R.repeatLabel(parse('Gym every mon and thu', NOW).repeat), 'Mon, Thu', 'every + short');
});

test('review5_split_missed', () => {
    const t = new TaskList({ now: () => NOWMS });
    for (let i = 0; i < 4; i++)
        t.add({ title: `on time ${i}`, due: at('2026-12-03T14:00') });
    t.add({ title: 'missed', due: at('2026-12-01T09:00') });
    const { onTime, missed } = TaskList.splitMissed(t.dueReminders(new Date(NOWMS + 20e3)), new Date(NOWMS + 20e3));
    eq(onTime.length, 4, 'on time'); eq(missed.map(x => x.title).join(), 'missed', 'missed');
});

test('review6_leap_day_yearly', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Birthday', due: at('2028-02-29T09:00'), repeat: { every: 1, unit: 'year' } });
    let d = R.parseLocal(t.get(x.id).due);
    const seen = [];
    for (let i = 0; i < 4; i++) {
        d = R.step(d, t.get(x.id).repeat);
        seen.push(F(d).slice(0, 10));
    }
    eq(seen.join(), '2029-02-28,2030-02-28,2031-02-28,2032-02-29', 'back to the 29th');
    const p = parse('Birthday 29 feb every year', NOW);
    eq(p.title, 'Birthday', 'title'); eq(F(p.due), '2028-02-29T09:00', 'next leap year');
    eq(parse('Party 31 feb', NOW).title, 'Party 31 feb', 'impossible date kept as text');
});

test('review7_moving_monthly_task_moves_its_day', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Rent', due: at('2026-12-03T09:00'), repeat: { every: 1, unit: 'month' } });
    t.update(x.id, { due: at('2026-12-15T09:00') });
    t.toggle(x.id);
    eq(t.get(x.id).due, '2027-01-15T09:00', 'follows the new day');
    const y = t.add({ title: 'Last', due: at('2026-12-31T09:00'), repeat: { every: 1, unit: 'month', monthDay: -1 } });
    t.update(y.id, { due: at('2026-12-30T09:00') });
    eq(t.get(y.id).repeat.monthDay, -1, 'explicit last day kept');
});

test('review14_uncheck_copy_without_source', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Plants', due: at('2026-12-03T09:00'), repeat: { every: 3, unit: 'day' } });
    t.toggle(x.id);
    const copy = t.items.find(i => i.occurrenceOf === x.id);
    t.remove(x.id);
    t.toggle(copy.id);
    const back = t.get(copy.id);
    eq(!!back && !back.done && back.occurrenceOf === null, true, 'becomes an open task');
});

test('sec1_huge_repeat_and_dates_stay_valid', () => {
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Test', due: at('2026-12-03T09:00'), repeat: { every: 999999999, unit: 'day' } });
    eq(t.get(x.id).repeat.every, 1000, 'every is capped');
    t.toggle(x.id);
    assert(R.parseLocal(t.get(x.id).due), `next due readable: ${t.get(x.id).due}`);
    eq(parse('Test every 999999999 days', NOW).repeat.every, 1000, 'parser caps every');
    const y = t.add({ title: 'Far', due: at('2026-12-03T09:00') });
    t.update(y.id, { due: new Date(NOWMS + 3000000 * 864e5) });
    eq(t.get(y.id).due, '2026-12-03T09:00', 'unreadable due is ignored');
    t.update(y.id, { due: new Date(NaN) });
    eq(t.get(y.id).due, '2026-12-03T09:00', 'invalid date ignored');
    eq(t.add({ title: 'Z', due: new Date(NaN) }).due, null, 'add drops invalid due');
    const bad = t.add({ title: 'B' });
    bad.due = 'NaN-NaN-NaNTNaN:NaN';
    t.dueReminders(NOW); TaskList.splitMissed([bad], NOW); // must not throw
    const fresh = TaskList.fromJSON({ version: 1, tasks: [{ id: 'a', title: 'A', due: '2026-12-03T09:00', repeat: { every: 1e308, unit: 'year' } }] });
    eq(fresh.items[0].repeat.every, 1000, 'loaded every is capped');
});

test('interval_repeats_minutes_and_hours', () => {
    const p = parse('drink water every 20 mins', NOW);
    eq(p.title, 'drink water', 'title');
    eq(JSON.stringify(p.repeat), '{"every":20,"unit":"minute"}', 'rule');
    eq(F(p.due), '2026-12-03T14:20', 'first one 20 min from now');
    eq(R.repeatLabel(p.repeat), 'every 20 min', 'label');
    eq(JSON.stringify(parse('Stretch every hour', NOW).repeat), '{"every":1,"unit":"hour"}', 'every hour');
    eq(R.repeatLabel({ every: 1, unit: 'hour' }), 'hourly', 'hourly label');
    eq(R.repeatLabel({ every: 2, unit: 'hour' }), 'every 2 hours', 'hours label');
    eq(JSON.stringify(parse('Eyes hourly', NOW).repeat), '{"every":1,"unit":"hour"}', 'hourly');
    eq(F(parse('Meds every 2 hrs from 9am', NOW).due), '2026-12-03T15:00', 'anchored on 9:00, next after now');
    eq(F(R.nextAfter(L('2026-12-01T09:00'), { every: 20, unit: 'minute' }, NOW)), '2026-12-03T14:20', 'jumps ahead quickly');
    // a reminder for an interval task moves it to the next time, so it nudges again
    const t = new TaskList({ now: () => NOWMS });
    const x = t.add({ title: 'Water', due: at('2026-12-03T14:00'), repeat: p.repeat });
    eq(t.dueReminders(NOW).length, 1, 'due now');
    t.markNotified(x.id);
    eq(t.get(x.id).due, '2026-12-03T14:20', 'rolled to next');
    eq(t.dueReminders(NOW).length, 0, 'not again until then');
    eq(t.dueReminders(new Date(NOWMS + 20 * 60e3)).length, 1, 'fires again 20 min later');
    eq(TaskList.fromJSON({ version: 1, tasks: [{ id: 'a', title: 'A', due: '2026-12-03T14:00', repeat: { every: 5, unit: 'minute' } }] }).items[0].repeat.unit, 'minute', 'loads');
});

test('after_n_mins_and_remind_me_to', () => {
    const p = parse('after 5 mins tell me to drnk water', NOW);
    eq(p.title, 'drnk water', 'title'); eq(F(p.due), '2026-12-03T14:05', 'after 5 mins');
    const q = parse('Remind me in 10 minutes to call mom', NOW);
    eq(q.title, 'Call mom', 'remind me … to'); eq(F(q.due), '2026-12-03T14:10', 'in 10 minutes');
    eq(F(parse('Stretch in an hour', NOW).due), '2026-12-03T15:00', 'an hour');
    eq(F(parse('Tea in a min', NOW).due), '2026-12-03T14:01', 'a min');
    eq(F(parse('Trip after 2 days', NOW).due), '2026-12-05T09:00', 'after 2 days');
    eq(parse('Read after dinner', NOW).title, 'Read after dinner', 'plain "after" kept');
    eq(parse('Tell me a joke', NOW).title, 'Tell me a joke', 'only "tell me to" is dropped');
});
