'use strict';
// Saves tasks.json under ~/.local/share/taskly/. All reads and writes are asynchronous;
// writes are debounced and atomic (Gio replace = temp file + rename) and owner-only (PRIVATE flag).
const { Gio, GLib } = imports.gi;
const ByteArray = imports.byteArray;

const SAVE_DELAY_MS = 500;

var Store = class Store {
    constructor(dir = GLib.build_filenamev([GLib.get_user_data_dir(), 'taskly'])) {
        this.dir = dir;
        GLib.mkdir_with_parents(dir, 0o700); // tiny, once at startup
        try { // keep the data folder private even if it already existed with looser permissions
            Gio.File.new_for_path(dir).set_attribute_uint32('unix::mode', 0o700, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        } catch (e) {
            logError(e, 'Taskly: could not tighten data folder permissions');
        }
        this._file = Gio.File.new_for_path(GLib.build_filenamev([dir, 'tasks.json']));
        this._timer = 0;
        this._pending = null;
        this._destroyed = false;
    }

    /** { state: 'missing' | 'ok' | 'corrupt' | 'error', json }.
     *  corrupt: not JSON, already kept aside as tasks.json.bad. error: couldn't read it; the caller must not overwrite it. */
    load() {
        return new Promise(resolve => {
            this._file.load_contents_async(null, (f, res) => {
                let bytes;
                try {
                    [, bytes] = f.load_contents_finish(res);
                } catch (e) {
                    const missing = e.matches && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND);
                    if (!missing)
                        logError(e, 'Taskly: could not read tasks.json; not saving until the next start');
                    resolve({ state: missing ? 'missing' : 'error', json: null });
                    return;
                }
                try {
                    resolve({ state: 'ok', json: JSON.parse(ByteArray.toString(bytes)) });
                } catch (e) {
                    logError(e, 'Taskly: tasks.json is damaged; starting empty (kept as tasks.json.bad)');
                    this.setAside();
                    resolve({ state: 'corrupt', json: null });
                }
            });
        });
    }

    /** Parse any JSON file asynchronously; null when missing or unreadable. */
    readJson(path) {
        return new Promise(resolve => {
            Gio.File.new_for_path(path).load_contents_async(null, (f, res) => {
                try {
                    const [, bytes] = f.load_contents_finish(res);
                    resolve(JSON.parse(ByteArray.toString(bytes)));
                } catch (e) {
                    resolve(null);
                }
            });
        });
    }

    /** Keep the current tasks.json as tasks.json.bad (it will not be overwritten). */
    setAside() {
        const bad = Gio.File.new_for_path(`${this._file.get_path()}.bad`);
        this._file.move_async(bad, Gio.FileCopyFlags.OVERWRITE, GLib.PRIORITY_DEFAULT, null, null, (f, res) => {
            try {
                f.move_finish(res);
            } catch (e) {
                logError(e, 'Taskly: could not set the damaged tasks file aside');
            }
        });
    }

    /** Queue a save of `json`; several quick changes become one write. */
    save(json) {
        if (this._destroyed)
            return;
        this._pending = json;
        if (this._timer)
            return;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_DELAY_MS, () => {
            this._timer = 0;
            this._write();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Write any pending save now (used when the extension is disabled). */
    flush() {
        if (this._timer) {
            GLib.source_remove(this._timer);
            this._timer = 0;
        }
        this._write();
    }

    /** One write at a time: a save that comes in while a write is running goes right after it, so an older
     *  write can never finish last and overwrite newer tasks. */
    _write() {
        if (!this._pending || this._writing)
            return;
        const bytes = new GLib.Bytes(ByteArray.fromString(JSON.stringify(this._pending)));
        this._pending = null;
        this._writing = true;
        this._file.replace_contents_bytes_async(bytes, null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION | Gio.FileCreateFlags.PRIVATE, null, (f, res) => {
                try {
                    f.replace_contents_finish(res);
                } catch (e) {
                    logError(e, 'Taskly: could not save tasks');
                }
                this._writing = false;
                this._write();
            });
    }

    /** Write anything pending and stop: later saves are ignored. */
    destroy() {
        this.flush();
        this._destroyed = true;
    }
};
