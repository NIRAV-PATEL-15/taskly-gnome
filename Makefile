UUID := taskly@niravpatel15
DEST := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

.PHONY: test check test-wayland install uninstall zip guard

test:
	TZ=Europe/London gjs tests/logic_test.js
	gjs tests/store_test.js

check:
	@grep -q '<key name="toggle-taskly"' extension/schemas/*.gschema.xml || { echo "shortcut key must be named toggle-taskly: GNOME shortcut names are shared by all extensions (Authora uses toggle-menu, Clipora toggle-clipora)"; exit 1; }
	@for f in $$(find extension tests -name '*.js'); do node --check $$f || exit 1; done; echo "js syntax ok"

test-wayland:
	tests/wayland_smoke.sh

install: guard
	mkdir -p "$(DEST)"
	rsync -a --delete extension/ "$(DEST)/"
	glib-compile-schemas --strict "$(DEST)/schemas"
	@echo "Installed to $(DEST)."
	@echo "Load it: on X11 press Alt+F2, type r, Enter; on Wayland log out and back in."
	@echo "Then (first time only): gnome-extensions enable $(UUID)"

uninstall: guard
	rm -rf -- "$(DEST)"

# Refuse to install or delete anywhere but an extension folder named after Taskly.
guard:
	@case "$(DEST)" in */gnome-shell/extensions/$(UUID)) ;; *) echo "unsafe DEST: $(DEST)"; exit 1;; esac

zip:
	rm -rf -- "$(CURDIR)/build" && mkdir -p "$(CURDIR)/build/pkg"
	rsync -a "$(CURDIR)/extension/" "$(CURDIR)/build/pkg/"
	glib-compile-schemas --strict "$(CURDIR)/build/pkg/schemas"
	chmod -R go-w "$(CURDIR)/build/pkg"
	cd "$(CURDIR)/build/pkg" && zip -qr "../$(UUID).zip" .
	@echo build/$(UUID).zip
