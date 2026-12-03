#!/bin/bash
# Loads Taskly into a hidden, Wayland-only GNOME Shell (no Xwayland) with a throwaway home folder and checks
# GNOME reports it ENABLED with no error. Never touches your real history, settings or keyring.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SB="$(mktemp -d /tmp/twl-XXXX)"            # short path: Wayland socket paths must be < 108 bytes
cleanup() { sleep 1; [[ "$SB" == /tmp/twl-* ]] && rm -rf -- "$SB" 2>/dev/null || true; }  # never change the exit code
trap cleanup EXIT
mkdir -p "$SB/home" "$SB/run" && chmod 700 "$SB/run"
make -s -C "$ROOT" install HOME="$SB/home" >/dev/null
# Load Authora and Clipora too when their repos sit next to this one: both register global shortcuts, and names must not clash.
ENABLED="'taskly@niravpatel15'"
if [[ -f "$ROOT/../authora-gnome/Makefile" ]]; then
  make -s -C "$ROOT/../authora-gnome" install HOME="$SB/home" >/dev/null && ENABLED="$ENABLED, 'authora@niravpatel15'"
fi
# The test-only probe opens the Taskly menu and drives the real UI code (tests/probe/extension.js).
mkdir -p "$SB/home/.local/share/gnome-shell/extensions/taskly-probe@test"
cp "$ROOT"/tests/probe/* "$SB/home/.local/share/gnome-shell/extensions/taskly-probe@test/"
ENABLED="$ENABLED, 'taskly-probe@test'"
if [[ -f "$ROOT/../clipora-gnome/Makefile" ]]; then
  make -s -C "$ROOT/../clipora-gnome" install HOME="$SB/home" >/dev/null && ENABLED="$ENABLED, 'clipora@niravpatel15'"
fi
cat > "$SB/inner.sh" <<'INNER'
#!/bin/bash
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell enabled-extensions "[$ENABLED]"
gnome-shell --headless --wayland --no-x11 --virtual-monitor 1280x800 > "$SB/shell.log" 2>&1 &
PID=$!
info() { gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
  --method org.gnome.Shell.Extensions.GetExtensionInfo taskly@niravpatel15 2>/dev/null; }
for _ in $(seq 1 40); do sleep 1; info | grep -q "'state'" && break; done
sleep 9; [[ -n "${TASKLY_SHOTS:-}" ]] && sleep 5
info > "$SB/info.txt" || true
kill $PID 2>/dev/null; wait $PID 2>/dev/null || true
INNER
chmod +x "$SB/inner.sh"
env -i HOME="$SB/home" XDG_RUNTIME_DIR="$SB/run" PATH=/usr/bin:/bin SB="$SB" \
  ENABLED="$ENABLED" TASKLY_SHOTS="${TASKLY_SHOTS:-}" timeout 120 dbus-run-session -- "$SB/inner.sh" >/dev/null 2>&1 || true
STATE=$(grep -oE "'state': <[0-9.]+>" "$SB/info.txt" || true)
ERRORS=$(grep -iE "taskly.*(error|exception)|JS ERROR|re-add keybinding|tried to allocate a size of -" "$SB/shell.log" || true)
DATA_OK=$([[ -s "$SB/home/.local/share/taskly/tasks.json" ]] && echo yes || echo no)
PROBE=$(grep -o "TASKLY PROBE OK.*" "$SB/shell.log" || true)
echo "Wayland (no Xwayland): ${STATE:-no state reported}; tasks saved: $DATA_OK; ui probe: ${PROBE:-did not finish}; loaded: $ENABLED"
if [[ "$STATE" == "'state': <1.0>" && -z "$ERRORS" && "$DATA_OK" == yes && -n "$PROBE" ]]; then echo "WAYLAND SMOKE TEST PASSED"; exit 0; fi
[[ -n "$ERRORS" ]] && echo "$ERRORS" | sort | uniq -c | head -10; grep -iE -A8 "JS ERROR|probe" "$SB/shell.log" | head -40; echo "WAYLAND SMOKE TEST FAILED"; exit 1
