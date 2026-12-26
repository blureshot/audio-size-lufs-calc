const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const A = require("../calc.js");

test("one minute of CD audio as WAV is 10,584,044 bytes", () => {
  // 44100 frames * 2 bytes * 2 channels * 60 s + 44 byte header
  assert.equal(A.wavBytes(60, 44100, 16, 2), 10584000 + 44);
  assert.equal(A.formatBytes(A.wavBytes(60, 44100, 16, 2)), "10.6 MB");
});

test("24-bit 48 kHz stereo data rate is 2304 kbps", () => {
  assert.equal(A.pcmBitrate(48000, 24, 2), 2304000);
  assert.equal(A.pcmDataBytes(1, 48000, 24, 2), 288000);
});

test("96 kHz 32-bit mono and 5.1 channel sizes", () => {
  assert.equal(A.pcmDataBytes(10, 96000, 32, 1), 3840000);
  assert.equal(A.pcmDataBytes(10, 48000, 24, 6), 8640000);
});

test("AIFF adds a 54 byte header, WAV 44", () => {
  const data = A.pcmDataBytes(30, 44100, 24, 2);
  assert.equal(A.aiffBytes(30, 44100, 24, 2) - data, 54);
  assert.equal(A.wavBytes(30, 44100, 24, 2) - data, 44);
});

test("FLAC estimate is 50 to 70 percent of PCM", () => {
  const pcm = A.pcmDataBytes(60, 44100, 16, 2);
  const f = A.flacBytesRange(60, 44100, 16, 2);
  assert.equal(f.low, pcm * 0.5);
  assert.equal(f.high, Math.round(pcm * 0.7));
});

test("CBR size ignores sample rate: 320 kbps for 60 s is 2.4 MB", () => {
  assert.equal(A.cbrBytes(60, 320), 2400000);
  assert.equal(A.cbrBytes(60, 128), 960000);
  assert.equal(A.cbrBytes(0, 192), 0);
});

test("sizeTable lists PCM, FLAC and five CBR rates", () => {
  const rows = A.sizeTable({ seconds: 210, sampleRate: 48000, bitDepth: 24, channels: 2 });
  assert.deepEqual(rows.map((r) => r.key), ["wav", "aiff", "flac", "cbr128", "cbr160", "cbr192", "cbr256", "cbr320"]);
  assert.ok(rows.every((r) => r.bytes > 0));
  assert.ok(rows[0].bytes > rows[2].bytes && rows[2].bytes > rows[7].bytes);
});

test("sizeTable skips FLAC for 32-bit", () => {
  const rows = A.sizeTable({ seconds: 10, sampleRate: 48000, bitDepth: 32, channels: 2 });
  assert.ok(!rows.some((r) => r.key === "flac"));
});

test("parseDuration reads seconds, mm:ss, hh:mm:ss and units", () => {
  assert.equal(A.parseDuration("90"), 90);
  assert.equal(A.parseDuration("3:30"), 210);
  assert.equal(A.parseDuration("01:02:03"), 3723);
  assert.equal(A.parseDuration("1h 5m"), 3900);
  assert.equal(A.parseDuration("2m30s"), 150);
  assert.equal(A.parseDuration("1.5h"), 5400);
  assert.equal(A.parseDuration(" 45 sec "), 45);
});

test("parseDuration rejects bad input", () => {
  for (const bad of ["", "abc", "1:75", "5 parsecs", "-3", "1:2:3:4"]) {
    assert.throws(() => A.parseDuration(bad), Error, bad);
  }
});

test("formatDuration", () => {
  assert.equal(A.formatDuration(210), "3:30");
  assert.equal(A.formatDuration(3723), "1:02:03");
  assert.equal(A.formatDuration(5), "0:05");
});

test("invalid PCM settings throw", () => {
  assert.throws(() => A.pcmBitrate(48000, 20, 2), /Bit depth/);
  assert.throws(() => A.pcmBitrate(0, 16, 2), /positive/);
  assert.throws(() => A.pcmBitrate(48000, 16, 0), /Channels/);
  assert.throws(() => A.pcmDataBytes(-1, 48000, 16, 2), /Duration/);
  assert.throws(() => A.cbrBytes(10, 0), /Bitrate/);
});

test("secondsForBytes: 100 MB of 320 kbps MP3 is about 41.7 minutes", () => {
  const s = A.secondsForBytes(100e6, 320000);
  assert.equal(Math.round(s), 2500);
  assert.equal(A.formatDuration(s), "41:40");
  assert.throws(() => A.secondsForBytes(0, 1000));
});

test("formatBytes and formatMiB", () => {
  assert.equal(A.formatBytes(999), "999 B");
  assert.equal(A.formatBytes(1500), "1.50 KB");
  assert.equal(A.formatBytes(2400000), "2.40 MB");
  assert.equal(A.formatBytes(1.25e9), "1.25 GB");
  assert.equal(A.formatMiB(1048576), "1.00 MiB");
});

test("targets cover the platforms with their published levels", () => {
  const t = Object.fromEntries(A.TARGETS.map((x) => [x.key, x]));
  assert.equal(t.youtube.lufs, -14);
  assert.equal(t.spotify.lufs, -14);
  assert.equal(t["apple-podcasts"].lufs, -16);
  assert.equal(t["ebu-r128"].lufs, -23);
  assert.equal(t["ebu-r128"].tol, 0.5);
  assert.equal(t["atsc-a85"].lufs, -24);
  assert.equal(t.tiktok.kind, "practice");
  assert.ok(A.TARGETS.every((x) => x.tp <= -1 && x.note.length > 20));
});

test("headroom for a loud master: turn down, no limiter", () => {
  const r = A.headroom(-9.5, -0.3, A.TARGETS[1]);
  assert.equal(r.gain, -4.5);
  assert.equal(r.peakAfter, -4.8);
  assert.equal(r.limiterDb, 0);
  assert.equal(r.status, "loud");
});

test("headroom for a quiet podcast: turn up and limit", () => {
  const r = A.headroom(-22, -3, A.TARGETS.find((t) => t.key === "apple-podcasts"));
  assert.equal(r.gain, 6);
  assert.equal(r.peakAfter, 3);
  assert.equal(r.limiterDb, 4);
  assert.equal(r.status, "quiet");
});

test("headroom inside tolerance: ok, or peak warning", () => {
  const ebu = A.TARGETS.find((t) => t.key === "ebu-r128");
  assert.equal(A.headroom(-23.4, -3, ebu).status, "ok");
  assert.equal(A.headroom(-23.4, -0.5, ebu).status, "peak");
  assert.equal(A.headroom(-23.6, -3, ebu).status, "quiet");
});

test("headroom accepts strings from inputs and rejects nonsense", () => {
  assert.equal(A.headroomAll("-14", "-1").length, A.TARGETS.length);
  assert.throws(() => A.headroomAll("", "-1"), /number/);
  assert.throws(() => A.headroomAll("5", "-1"), /between/);
  assert.throws(() => A.headroomAll("-14", "abc"), /number/);
});

test("page has the controls app.js expects and no long dashes", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  for (const id of [...app.matchAll(/\$\("([a-zA-Z]+)"\)/g)].map((m) => m[1])) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /wavstock\.com\/\?utm_source=github&amp;utm_campaign=audio-size-lufs-calc/);
  for (const f of ["index.html", "README.md", "calc.js", "app.js", "style.css"]) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, f), "utf8"), /[\u2013\u2014]/, f);
  }
});
