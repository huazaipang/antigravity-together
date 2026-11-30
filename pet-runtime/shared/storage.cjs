/**
 * @module pet-runtime/shared/storage
 * Process-safe JSON storage helpers with unique temp-file atomic writes
 * and Windows lock-retry fallback for Star Companion state files.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function readJson(file, fallback) {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const payload = JSON.stringify(value, null, 2) + "\n";
  const tmpFile = `${file}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpFile, payload, { mode: 0o600 });
    let renamed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.renameSync(tmpFile, file);
        renamed = true;
        break;
      } catch (err) {
        const code = err && err.code;
        if ((code === "EPERM" || code === "EACCES" || code === "EBUSY") && attempt < 2) {
          continue;
        }
        if (code === "EPERM" || code === "EACCES" || code === "EBUSY") {
          fs.writeFileSync(file, payload, { mode: 0o600 });
          renamed = true;
          break;
        }
        throw err;
      }
    }
    if (!renamed) {
      fs.writeFileSync(file, payload, { mode: 0o600 });
    }
  } finally {
    try {
      fs.rmSync(tmpFile, { force: true });
    } catch {
      // Ignore cleanup failures for temporary files.
    }
  }
}

const finite = (v, f, min, max) =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : f;

const bool = (v, f) => (typeof v === "boolean" ? v : f);

module.exports = { readJson, writeJson, finite, bool };
