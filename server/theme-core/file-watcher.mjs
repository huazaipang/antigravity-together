import fs from "node:fs";

/**
 * Watch theme directories for edits and trigger a debounced reload callback.
 */
export class ThemeFileWatcher {
  /**
   * @param {string[]} directories
   * @param {(info: { dir: string, filename: string }) => void} onChange
   * @param {number} debounceMs
   */
  constructor(directories, onChange, debounceMs = 150) {
    this.directories = directories;
    this.onChange = onChange;
    this.debounceMs = debounceMs;
    this.watchers = [];
    this.timer = null;
    this.closed = false;
  }

  start() {
    for (const dir of this.directories) {
      if (!fs.existsSync(dir)) continue;
      try {
        const watcher = fs.watch(dir, { persistent: false }, (_eventType, filename) => {
          if (this.closed) return;
          const name = typeof filename === "string" ? filename : "";
          if (name && !name.endsWith(".css") && !name.endsWith(".json") && !name.endsWith(".mjs")) return;
          clearTimeout(this.timer);
          this.timer = setTimeout(() => {
            if (!this.closed) {
              this.onChange({ dir, filename: name });
            }
          }, this.debounceMs);
        });
        this.watchers.push(watcher);
      } catch {
        // Ignore watch errors on unsupported directories.
      }
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    for (const watcher of this.watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore close errors.
      }
    }
    this.watchers = [];
  }
}
