# Taskly: Design

## Intent
A to-do list in the GNOME top bar with repeating reminders. It is the third sibling of Authora and Clipora: the user's
own project, MIT license, the same quality bar (smooth, never blocks the shell, tested) and the same look as Clipora.
Its standout feature is **quick-add**: typing `Pay rent every month on 1st 10am` creates the task *and* its repeating
reminder with no form to fill in.

## Target
- **Platform:** GNOME Shell 42 on Wayland and X11 (Ubuntu 22.04). Legacy `imports` API, like Clipora.
- **UUID and repo:** `taskly@niravpatel15`; repo `NIRAV-PATEL-15/taskly-gnome` (public); MIT license.
- **Pure GJS, no helper process.** Tasks aren't secret.
- **Shortcut:** Ctrl+Shift+3 toggles the menu. GSettings key `toggle-taskly` (shortcut names are shared by all
  extensions: Authora uses `toggle-menu`, Clipora `toggle-clipora`).

## Look (approved)
Looks A and B of `2026-12-03-taskly-mockup.html` (the same layout in two themes), approved by the user: Clipora's
"refined" frosted glass, ~380 px panel, 16 px corners, neutral monochrome, cards per task, thin overlay scrollbar,
fade/drop on open.
- **Theme setting:** Auto (default; follows `org.gnome.desktop.interface color-scheme`: `prefer-dark` = dark),
  Dark, Light. Switching applies live.

```
┌───────────────────────────────────────────┐
│ ＋ Pay rent every month on 1st 10am        │  ← quick-add box, focused on open
│   “Pay rent”  📅 Fri 1 Jan 10:00  ↻ monthly on 1st │ ← chips: what was understood
├───────────────────────────────────────────┤
│ OVERDUE ─────────────────────────────── 1 │  ← muted red
│ ○ Call bank about card                  ★ │
│   Yesterday 17:00                         │
│ TODAY · THU 3 DEC ────────────── 2/4 DONE │
│ ✓ B̶o̶o̶k̶ ̶d̶e̶n̶t̶i̶s̶t̶                           │
│   10:00                                   │
│ ○ Buy groceries                           │
│   ⏰ 18:30 · #home · ☑ 2/3                 │
│ TOMORROW · FRI 4 DEC ─────────────────  1 │
│ ○ Standup notes   ⏰ 9:30 · ↻ weekdays     │
│ SAT 5 DEC ────────────────────────────  1 │
│ NO DATE ──────────────────────────────  2 │
├───────────────────────────────────────────┤
│ 3 due today · 8 open  Space done E edit ⚙ │  ← or "Deleted 'x' · Undo" for 6 s
└───────────────────────────────────────────┘
```

- **Top-bar icon:** a rounded-square check mark with a small count badge: overdue + due today, open only (hidden
  when 0).
- **Day groups:** Overdue (open tasks only), then one heading per day that has tasks ("Yesterday · Wed 2 Dec",
  "Today · Thu 3 Dec", "Tomorrow · Fri 4 Dec", "Sat 5 Dec", "Fri 1 Jan 2027" (year only if not this year)), then
  No date. Each heading is the date, a thin line, and the count (`n`, or `d/n done` once any are done).
- **Row:** round checkbox, title, grey meta line (`⏰ time` under a day heading, the full date when overdue; ↻ repeat;
  `#list`; subtasks `☑ 2/3`), ★ if starred. Hover or keyboard selection shows ★ star, ✎ edit and ✕ delete.
- **Clicking a row marks it done** (and clicking again un-marks it). Only the ✎ pencil opens edit.
- **Done tasks stay where they are**, struck through and dimmed, in time order under their day; there is no
  "Completed" section.
- **Overdue** is the only accent colour (muted red); everything else stays monochrome.
- **Edit** expands the row in place: title, "When" (quick-add phrases, with chip preview), notes, subtasks
  (add / check), Stop repeating, Cancel, Save.

## Features
1. **Tasks:** add, edit, delete, check (strikethrough), uncheck.
2. **Quick-add parser** (English). Recognised parts are removed from the title and shown in the preview line:
   - dates: `today`, `tonight` (20:00), `tomorrow`, weekday names, `next friday`, `5 dec`, `dec 5`, `2026-12-24`,
     `in 3 days`, `in 2 hours`, `in 30 min`;
   - times: `10am`, `10:30`, `18:00`, `at 6pm`, `noon`;
   - repeats: `every day|week|month|year`, `daily|weekly|monthly|yearly`, `every 3 days`, `every weekday`,
     `every monday and thursday`, `every month on 1st|15th|last day`;
   - `!` star (priority), `#name` list.
   - A date with no time gets the default reminder time (setting, 09:00). A time with no date means today, or
     tomorrow if that time has passed.
   - Wrap text in quotes to keep it literal: `Read "every day I'm hustling"`.
3. **Reminders:** a GNOME notification at the due time with actions **Done**, **Snooze 10 min**, **1 hour**,
   **Tomorrow**. Clicking it opens the menu on that task.
4. **Repeating tasks:** checking one leaves a done copy of that occurrence struck through on its day, and moves the
   task itself to its next date (unchecked, subtasks reset). Un-checking the done copy removes it and moves the task
   back. Next date is computed from the *scheduled* date, not from when it was checked, and
   skips past dates (so a task missed for a week rolls to the next future occurrence, not seven times).
   Months without the day (e.g. 31st) use the last day of that month. "Stop repeating" is in the edit view.
5. **Due dates and grouping:** by day, as in Look.
6. **Subtasks:** a checklist inside a task; the meta line shows `done/total`.
7. **Star** puts a task first in its day group. Otherwise a group is in time order (No date: newest last).
8. **Lists** via `#name`. Search: text in the box starting with `/` filters instead of adding (`/#work` shows one list).
9. **Undo:** delete and check show "Deleted 'x' · Undo" in the footer for 6 s; Ctrl+Z undoes the last action.
10. **Done tasks:** auto-removed N days after they were done (setting: never, 1, 7, 30; default 7). "Clear done"
    in settings.
11. **Keyboard:** Ctrl+Shift+3 toggles; type to add, Enter adds; ↓ moves into the list; ↑/↓ move; Space or Enter
    marks done; E edits; S stars; Delete deletes; Ctrl+Z undoes; Esc closes edit, then the menu.
12. **Settings sub-view** (like Clipora): theme (Auto/Dark/Light), default reminder time, auto-remove completed after, notifications on/off,
    badge on/off, play sound, current shortcut (read-only).

## Reminders: when they can fire
- An extension only runs while the user is logged in. To keep firing while the **screen is locked**, metadata declares
  `"session-modes": ["user", "unlock-dialog"]`; in the lock screen only the scheduler runs (the indicator is hidden).
- **Missed reminders** (PC off, logged out, suspended) fire once on the next start/resume: one notification per task,
  or a single "4 reminders missed" notification if there are more than 3.
- **Scheduler:** one `GLib.timeout_add_seconds` tick every 30 s compares the wall clock with the next due time.
  Cheap, and correct across suspend and clock changes (a single long timeout isn't). A task's reminder fires once per
  occurrence (`lastNotified` is stored).

## Persistence
- `~/.local/share/taskly/tasks.json` (folder 0700, file 0600). Async I/O (`load_contents_async` /
  `replace_contents_async`), writes debounced ~500 ms, atomic. Corrupt file → renamed `tasks.json.bad`, start empty,
  notify the user once. Invalid entries are skipped.
- **Task fields:** id, title, notes, done, doneAt, created, due (ISO local time, or date-only), hasTime, repeat
  (`{ every: n, unit: day|week|month|year, weekdays?: [0–6], monthDay?: 1–31|-1 }`), star, list, subtasks
  (`[{ id, title, done }]`), order, lastNotified, snoozedUntil, completions (count).
- Tasks survive disable/enable within one shell session (the lock screen disables extensions), like Clipora.

## Non-goals
- Sync, cloud, calendar (Evolution / GNOME Calendar) integration, sharing, languages other than English in the
  parser, GNOME 43+, a separate prefs window (settings live in the menu, like Clipora).
- Reminders while logged out or powered off (they fire late instead).
- Manual reordering: groups are in time order (the user chose day groups).

## Anti-goals
- Any stutter in the shell: no sync file I/O, no work on the main loop beyond the 30 s tick.
- A reminder firing twice for the same occurrence, or a repeating task silently losing its schedule.
- The parser eating words the user meant as the title with no way to see or undo it (the preview line shows exactly
  what was taken; quotes keep text literal).

## Testing
- **Pure logic modules** with no Shell imports, run under plain `gjs` (`make test`): quick-add parser (a table of
  phrases → expected title/due/repeat), recurrence (next occurrence, month-end, weekdays, skipping past dates,
  DST), task model (add, edit, check/uncheck, roll forward, undo, grouping, sort, auto-remove), serialisation.
- `make check`: JS syntax and the shortcut-name guard, like Clipora.
- `make test-wayland`: headless Wayland smoke test (copied from Clipora); the extension must report ENABLED with no
  errors.
- Manual check by the user on the real desktop.

## Approaches considered
1. **Pure-GJS extension modelled on Clipora (chosen).** Same stack, Makefile, tests and look; no extra process.
2. GJS extension + background helper (systemd user service) so reminders fire outside the shell: rejected; reminders
   would still need a logged-in session to show, and it doubles the moving parts (Authora needed a helper only for
   crypto).
3. Build on GNOME's Evolution Data Server tasks (shared with GNOME To Do): rejected; heavy D-Bus API, slow on the main
   loop, and its recurrence model doesn't fit quick-add.

## Calls made by the designer (the user can override)
- Repeating tasks roll forward when checked (they don't stay checked); reminders fire at the due time.
- shortcut Ctrl+Shift+3, default reminder time 09:00, `tonight` = 20:00, completed tasks removed after
  7 days, notification sound on.
- Lock-screen session mode so reminders fire while locked.
- 30 s scheduler tick; missed-reminder batching above 3.
- `/` for search; quotes for literal text; filter chips (look C) dropped since the user picked A/B.
- All eight suggested features are in scope.
