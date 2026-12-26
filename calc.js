/* calc.js: audio file size and loudness headroom math. Browser and Node. MIT license. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AudioCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Header sizes for a plain file without metadata chunks.
  var WAV_HEADER = 44;   // RIFF + fmt + data chunk headers (PCM)
  var AIFF_HEADER = 54;  // FORM + COMM + SSND chunk headers

  // FLAC is lossless but the ratio depends on the material. These are planning
  // bounds, not a measurement: quiet speech compresses more, dense music less.
  var FLAC_RATIO = { low: 0.5, high: 0.7 };

  var SAMPLE_RATES = [44100, 48000, 96000];
  var BIT_DEPTHS = [16, 24, 32];
  var LOSSY_KBPS = [128, 160, 192, 256, 320];

  // Loudness targets. kind: "spec" = published by the platform or standard body,
  // "practice" = no published number, value is common delivery practice.
  var TARGETS = [
    { key: "youtube", name: "YouTube", lufs: -14, tol: 1, tp: -1, kind: "practice",
      note: "YouTube turns louder uploads down and does not raise quieter ones. It publishes no exact figure; -14 LUFS is the level measured in practice." },
    { key: "spotify", name: "Spotify", lufs: -14, tol: 1, tp: -1, kind: "spec",
      note: "Default normalization level. Spotify asks for -2 dBTP when a master is louder than -14 LUFS." },
    { key: "apple-podcasts", name: "Apple Podcasts", lufs: -16, tol: 1, tp: -1, kind: "spec",
      note: "Apple's podcast audio requirements: -16 LKFS plus or minus 1 dB, true peak not above -1 dB." },
    { key: "tiktok", name: "TikTok", lufs: -14, tol: 1, tp: -1, kind: "practice",
      note: "TikTok publishes no loudness target. Creators commonly deliver at about -14 LUFS with -1 dBTP." },
    { key: "ebu-r128", name: "Broadcast EBU R128", lufs: -23, tol: 0.5, tp: -1, kind: "spec",
      note: "EBU R128: -23 LUFS, plus or minus 0.5 LU for most programmes, maximum true peak -1 dBTP." },
    { key: "atsc-a85", name: "US broadcast ATSC A/85", lufs: -24, tol: 2, tp: -2, kind: "spec",
      note: "ATSC A/85 and the CALM Act: -24 LKFS, plus or minus 2 dB, true peak commonly limited to -2 dBTP." }
  ];

  function num(v, name) {
    if (typeof v === "string" && !v.trim()) throw new Error(name + " must be a number");
    var n = typeof v === "string" ? Number(v.trim()) : v;
    if (typeof n !== "number" || !isFinite(n)) throw new Error(name + " must be a number");
    return n;
  }

  // "90", "90s", "1:30", "01:02:03", "2m", "1h 5m", "1.5h"
  function parseDuration(text) {
    var s = String(text == null ? "" : text).trim().toLowerCase();
    if (!s) throw new Error("Enter a duration");
    var m;
    if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
    if ((m = s.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/))) return Number(m[1]) * 60 + Number(m[2]);
    if ((m = s.match(/^(\d+):([0-5]?\d):([0-5]?\d(?:\.\d+)?)$/))) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    var re = /(\d+(?:\.\d+)?)\s*(hours?|hrs|hr|h|minutes?|mins|min|m|seconds?|secs|sec|s)\s*/g;
    var total = 0, used = "", part;
    while ((part = re.exec(s))) {
      var v = Number(part[1]), u = part[2][0];
      total += u === "h" ? v * 3600 : u === "m" ? v * 60 : v;
      used += part[0];
    }
    if (used.replace(/\s+/g, "") === s.replace(/\s+/g, "") && used) return total;
    throw new Error("Could not read the duration: use seconds, mm:ss or hh:mm:ss");
  }

  function formatDuration(sec) {
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var pad = function (x) { return (x < 10 ? "0" : "") + x; };
    return (h ? h + ":" + pad(m) : m) + ":" + pad(s);
  }

  function checkPcm(sampleRate, bitDepth, channels) {
    num(sampleRate, "Sample rate");
    if (sampleRate <= 0) throw new Error("Sample rate must be positive");
    if ([8, 16, 24, 32].indexOf(bitDepth) < 0) throw new Error("Bit depth must be 8, 16, 24 or 32");
    if (!(channels >= 1 && channels <= 32 && Math.floor(channels) === channels)) throw new Error("Channels must be a whole number from 1 to 32");
  }

  // PCM data rate in bits per second
  function pcmBitrate(sampleRate, bitDepth, channels) {
    checkPcm(sampleRate, bitDepth, channels);
    return sampleRate * bitDepth * channels;
  }

  function pcmDataBytes(seconds, sampleRate, bitDepth, channels) {
    checkPcm(sampleRate, bitDepth, channels);
    if (!(seconds >= 0)) throw new Error("Duration must be zero or more");
    var frames = Math.round(seconds * sampleRate);
    return frames * (bitDepth / 8) * channels;
  }

  function wavBytes(seconds, sampleRate, bitDepth, channels) {
    return pcmDataBytes(seconds, sampleRate, bitDepth, channels) + WAV_HEADER;
  }

  function aiffBytes(seconds, sampleRate, bitDepth, channels) {
    return pcmDataBytes(seconds, sampleRate, bitDepth, channels) + AIFF_HEADER;
  }

  function flacBytesRange(seconds, sampleRate, bitDepth, channels) {
    var pcm = pcmDataBytes(seconds, sampleRate, bitDepth, channels);
    return { low: Math.round(pcm * FLAC_RATIO.low), high: Math.round(pcm * FLAC_RATIO.high) };
  }

  // Constant bitrate: kilobits per second, 1 kbit = 1000 bits. Channels are part of the bitrate.
  function cbrBytes(seconds, kbps) {
    num(kbps, "Bitrate");
    if (kbps <= 0) throw new Error("Bitrate must be positive");
    if (!(seconds >= 0)) throw new Error("Duration must be zero or more");
    return Math.round((kbps * 1000 / 8) * seconds);
  }

  // How many seconds of audio fit in a byte budget
  function secondsForBytes(bytes, bitsPerSecond) {
    if (!(bytes > 0) || !(bitsPerSecond > 0)) throw new Error("Size and bitrate must be positive");
    return bytes * 8 / bitsPerSecond;
  }

  function sizeTable(opts) {
    var s = opts.seconds, sr = opts.sampleRate, bd = opts.bitDepth, ch = opts.channels;
    var rows = [
      { key: "wav", label: "WAV " + bd + "-bit PCM", bytes: wavBytes(s, sr, bd, ch), kbps: pcmBitrate(sr, bd, ch) / 1000 },
      { key: "aiff", label: "AIFF " + bd + "-bit PCM", bytes: aiffBytes(s, sr, bd, ch), kbps: pcmBitrate(sr, bd, ch) / 1000 }
    ];
    if (bd !== 32) {
      var f = flacBytesRange(s, sr, bd, ch);
      rows.push({ key: "flac", label: "FLAC " + bd + "-bit (estimate)", bytes: f.high, low: f.low, kbps: null, estimate: true });
    }
    (opts.lossy || LOSSY_KBPS).forEach(function (k) {
      rows.push({ key: "cbr" + k, label: "MP3 or AAC " + k + " kbps CBR", bytes: cbrBytes(s, k), kbps: k });
    });
    return rows;
  }

  function formatBytes(bytes) {
    if (bytes < 1000) return bytes + " B";
    var units = ["KB", "MB", "GB", "TB"], v = bytes / 1000, i = 0;
    while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
    return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + " " + units[i];
  }

  function formatMiB(bytes) {
    return (bytes / 1048576).toFixed(bytes >= 104857600 ? 0 : 2) + " MiB";
  }

  function round1(x) { return Math.round(x * 10) / 10; }

  // Gain needed to reach each target from a measured integrated loudness and true peak.
  function headroom(measuredLufs, measuredTp, target) {
    var l = num(measuredLufs, "Integrated loudness");
    var p = num(measuredTp, "True peak");
    if (l > 0 || l < -70) throw new Error("Integrated loudness should be between -70 and 0 LUFS");
    if (p > 6 || p < -70) throw new Error("True peak should be between -70 and +6 dBTP");
    var gain = round1(target.lufs - l);
    var peakAfter = round1(p + gain);
    var over = round1(Math.max(0, peakAfter - target.tp));
    var status;
    if (Math.abs(target.lufs - l) <= target.tol) status = p > target.tp ? "peak" : "ok";
    else status = gain < 0 ? "loud" : "quiet";
    return {
      key: target.key, name: target.name, target: target.lufs, tol: target.tol, tpMax: target.tp,
      gain: gain, peakAfter: peakAfter, limiterDb: over, status: status
    };
  }

  function headroomAll(measuredLufs, measuredTp) {
    return TARGETS.map(function (t) { return headroom(measuredLufs, measuredTp, t); });
  }

  return {
    WAV_HEADER: WAV_HEADER, AIFF_HEADER: AIFF_HEADER, FLAC_RATIO: FLAC_RATIO,
    SAMPLE_RATES: SAMPLE_RATES, BIT_DEPTHS: BIT_DEPTHS, LOSSY_KBPS: LOSSY_KBPS, TARGETS: TARGETS,
    parseDuration: parseDuration, formatDuration: formatDuration,
    pcmBitrate: pcmBitrate, pcmDataBytes: pcmDataBytes, wavBytes: wavBytes, aiffBytes: aiffBytes,
    flacBytesRange: flacBytesRange, cbrBytes: cbrBytes, secondsForBytes: secondsForBytes,
    sizeTable: sizeTable, formatBytes: formatBytes, formatMiB: formatMiB,
    headroom: headroom, headroomAll: headroomAll
  };
});
