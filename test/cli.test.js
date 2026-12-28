"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const BIN = path.join(__dirname, "..", "bin", "audio-calc.js");
const run = (...a) => spawnSync(process.execPath, [BIN, ...a], { encoding: "utf8" });

test("size: 60 s of 16-bit stereo 44.1 kHz WAV", () => {
  const r = run("size", "60");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /WAV 16-bit PCM\s+10\.6 MB/);
  const j = JSON.parse(run("size", "1:00", "--json").stdout);
  assert.equal(j.rows.find((x) => x.key === "wav").bytes, 10584044);
});

test("fit: 100 MB at 320 kbps is 41:40", () => {
  assert.match(run("fit", "100", "--kbps", "320").stdout, /100 MB holds 41:40 of 320 kbps/);
});

test("loudness: -9.5 LUFS master to Spotify needs -4.5 dB", () => {
  const rows = JSON.parse(run("loudness", "-9.5", "-0.3", "--json").stdout);
  const s = rows.find((x) => x.key === "spotify");
  assert.equal(s.gain, -4.5);
  assert.equal(s.status, "loud");
});

test("bad input exits 2", () => {
  assert.equal(run("size", "abc").status, 2);
  assert.equal(run("loudness", "5", "0").status, 2);
  assert.equal(run("nope").status, 2);
});
