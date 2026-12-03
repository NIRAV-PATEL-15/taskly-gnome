# Taskly

A to-do list for the GNOME top bar, with **repeating reminders you set by typing**. Press **Ctrl+Shift+3**, type
`Pay rent every month on 1st 10am` and press **Enter**. The task is added, and you get a reminder on the 1st of every
month at 10:00.

| Dark | Light |
|---|---|
| ![Taskly, dark theme: tasks grouped by day, a done task struck through](images/preview-dark.png) | ![Taskly, light theme](images/preview-light.png) |

It's the sibling of [Authora](https://github.com/NIRAV-PATEL-15/authora-gnome) (2FA codes) and
[Clipora](https://github.com/NIRAV-PATEL-15/clipora-gnome) (clipboard history).

## Features
- **Quick-add that understands dates and repeats.** Chips under the box show what Taskly understood before you press
  Enter.
- **Tasks grouped by day:** Overdue, Today, Tomorrow, then each date, then No date. Each heading shows how many tasks
  that day has, and how many are done.
- **Click a task to mark it done.** It stays where it is, struck through, and is cleared after 7 days (you can change
  this). Click it again to un-check it.
- **Repeating tasks:** when you check one off, that day's copy stays struck through and the next one appears on its
  next date.
- **Reminders** as GNOME notifications at the due time, with **Done**, **10 min**, **1 hour** and **Tomorrow** buttons.
  A snoozed task shows when it will remind you again (`💤 Today 17:47`). Reminders also fire while the screen is locked.
- **Edit** with the ✎ pencil: title, date and repeat, notes and **subtasks**.
- **Star** important tasks (they go first in their day), **lists** with `#work`, **search** with `/`.
- **Undo** after checking off or deleting a task.
- **Dark and light themes.** Auto (the default) follows your system's dark/light style.
- A **badge** on the top-bar icon shows how many tasks are overdue or due today.

## Quick-add examples
| Type | You get |
|---|---|
| `Pay rent every month on 1st 10am` | "Pay rent", on the 1st of every month at 10:00 |
| `Gym every mon and thu 7am` | "Gym", Mondays and Thursdays at 7:00 |
| `Standup every weekday 9:30` | "Standup", Monday to Friday at 9:30 |
| `Drink water every 20 mins` | "Drink water", a reminder every 20 minutes, starting 20 minutes from now |
| `Stretch every 2 hours from 9am` | "Stretch", at 9:00, 11:00, 13:00… (the next one after now) |
| `Water plants every 3 days` | "Water plants", every 3 days at your default time (09:00) |
| `Call mom tomorrow 6pm` | "Call mom", tomorrow at 18:00 |
| `Dentist next friday` | "Dentist", Friday of next week at 09:00 |
| `Party 24 dec 7pm` · `Renew 2027-03-02` | the given date |
| `Tea in 30 min` · `Stretch in 2 hours` · `Call back in an hour` | a reminder that long from now |
| `after 5 mins tell me to drink water` | "drink water" in 5 minutes ("remind me to" / "tell me to" are dropped) |
| `Ship it tonight` | today at 20:00 |
| `Pay gas bill every month on 15th #home !` | on list **#home**, starred (`!`) |
| `Rent every month on last day` | the last day of every month |
| `Read "every day I'm hustling"` | text in quotes is kept as it is; no repeat |

What it understands:
- **Dates:** `today`, `tomorrow`, `tonight`, a weekday (`friday`, `next friday`; short names need a cue: `on fri`,
  `next sat`), `5 dec` or `dec 5`, `29 feb` (the next leap year), `2026-12-24`, `in N days|hours|min` (or `after N …`, `in an hour`).
- **Times:** `10am`, `6:30pm`, `18:00`, `at 7pm`, `noon`, `midnight`.
- **Repeats:** `hourly`, `daily`, `weekly`, `monthly`, `yearly`, `every N min|hours|days|weeks|months|years`, `every weekday`,
  `every mon and thu`, `every month on 15th` / `on last day`.

Minute and hour repeats are nudges: after each reminder the task moves on to its next time by itself, so you don't
have to tick it off. **Stop repeating** in the editor (✎) ends them.

A date without a time uses the **default reminder time** (09:00, changeable in settings). A time without a date means
today, or tomorrow if that time has already passed. A monthly task on the 31st falls on the last day of shorter months.

## Requirements
- **GNOME Shell 42**, on Wayland or X11. This is Ubuntu 22.04, with either the default "Ubuntu" (Wayland) session or
  "Ubuntu on Xorg".
- Nothing else to install.

## Install
**From a release** (no git needed):
```bash
wget https://github.com/NIRAV-PATEL-15/taskly-gnome/releases/latest/download/taskly@niravpatel15.zip
gnome-extensions install --force taskly@niravpatel15.zip
```

**From source:**
```bash
git clone https://github.com/NIRAV-PATEL-15/taskly-gnome.git
cd taskly-gnome
make install
```

Then:
1. Load it into GNOME Shell:
   - **Wayland** (Ubuntu's default): log out and log back in.
   - **X11** ("Ubuntu on Xorg"): press **Alt+F2**, type **`r`**, press **Enter**.
2. Enable it, first time only: `gnome-extensions enable taskly@niravpatel15`

The ☑ icon appears in the top bar.

**Uninstall:**
```bash
gnome-extensions uninstall taskly@niravpatel15
rm -rf ~/.local/share/taskly      # deletes your tasks
```

## Using it
| To… | Do this |
|---|---|
| Open or close | **Ctrl+Shift+3**, or click ☑ |
| Add a task | Type, then **Enter** |
| Search | Type `/` first: `/milk`, `/#work` |
| Go into the list | **↓** from the box, then **↑ / ↓** |
| Mark done / not done | Click the task, or **Space** / **Enter** |
| Edit | The ✎ pencil, or **E** |
| Star | ★, or **S** |
| Delete | ✕, or **Delete** |
| Undo | **Undo** in the footer, or **Ctrl+Z** |
| Close the editor, then the menu | **Esc** |
| Settings | ⚙ at the bottom |

In the editor, the **When** box takes the same phrases as quick-add (`tomorrow 6pm`, `every 2 weeks`). Type `none` to
remove the date.

**Settings:**
- theme (Auto / Dark / Light);
- default reminder time;
- when done tasks are removed (never, 1, 7 or 30 days);
- reminder notifications and badge;
- **sound** (your PC's notification sound by default): click to go through Notification, Complete, Bell, Message,
  Alarm, Ring and Off. Each one plays as you pick it;
- clear done tasks now.

**Use your own reminder sound** (an `.oga`, `.ogg` or `.wav` file):
```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/taskly@niravpatel15/schemas \
  set org.gnome.shell.extensions.taskly sound-file "$HOME/Music/ding.oga"
# back to the built-in sounds: ... reset org.gnome.shell.extensions.taskly sound-file
```
Settings then shows **Own file**. If the file is missing, Taskly plays the sound picked in settings instead.

**Change the shortcut** (it takes effect immediately):
```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/taskly@niravpatel15/schemas \
  set org.gnome.shell.extensions.taskly toggle-taskly "['<Super>t']"
# turn it off: ... toggle-taskly "[]"     back to Ctrl+Shift+3: ... reset ... toggle-taskly
```

## When reminders fire
Taskly runs inside GNOME Shell, so reminders fire while you're logged in, **including when the screen is locked**.
If a reminder was due while the computer was off or you were logged out, it fires as soon as you log back in. If more
than 3 are waiting, you get one "N reminders missed" notification instead. Each reminder fires once.

## Where your tasks live
`~/.local/share/taskly/tasks.json`, readable only by you. Saving happens in the background. If the file is ever
damaged, it is kept as `tasks.json.bad`, Taskly starts fresh, and you get a notification.

## Privacy and security
- Your tasks stay on this computer. Taskly makes no network connections and runs no other programs.
- The tasks folder is readable only by you (`0700`, file `0600`), and it is saved atomically, so a crash can't leave a
  half-written file.
- On the lock screen the ☑ icon and the shortcut are switched off. Reminders still fire, but GNOME shows only
  "Taskly", never the task's title.
- Task text is always shown as plain text, never as markup.

## Troubleshooting
- **No ☑ icon:** load the new code (log out and in on Wayland, or Alt+F2 → `r` on X11). Then check
  `gnome-extensions info taskly@niravpatel15` and the logs:
  `journalctl --user -b -o cat /usr/bin/gnome-shell | grep -i taskly`.
- **Shortcut does nothing:** another app or extension may already use Ctrl+Shift+3. Pick another one (see above).
- **No reminder pop-up:** check that Do Not Disturb is off and that **Reminders** is on in Taskly's settings.

## Develop
```bash
make test          # logic and storage tests (plain gjs)
make check         # JavaScript syntax check
make test-wayland  # hidden Wayland-only GNOME Shell: loads Taskly and drives its menu and reminders
make install       # copy into ~/.local/share/gnome-shell/extensions
make zip           # build build/taskly@niravpatel15.zip for a release
```
`TASKLY_SHOTS=/some/dir make test-wayland` also saves screenshots of the menu in both themes.

**Layout:**
- `extension/extension.js`: wiring, shortcut, theme, lock screen
- `menu.js`, `row.js`, `editor.js`, `settingsView.js`, `stylesheet.css`: the UI
- `reminders.js`: notifications
- `store.js`: saving
- `tasks.js`, `parse.js`, `recur.js`: the logic
- `tests/`: the tests (`tests/probe/` is a test-only extension that drives the menu)

## License
MIT. See [LICENSE](LICENSE).
