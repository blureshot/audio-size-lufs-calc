#!/usr/bin/env node
'use strict';
const A = require('../calc.js');

const USAGE = `audio-calc: audio file size and loudness headroom

Usage:
  audio-calc size <duration> [--rate 48000] [--bits 24] [--channels 2] [--json]
      WAV, AIFF, FLAC estimate and MP3/AAC CBR sizes. Duration: 90, 1:30, 01:02:03, 3m 20s
  audio-calc fit <size MB> [--kbps 320 | --rate 48000 --bits 24 --channels 2]
      how much audio fits in a size (1 MB = 1,000,000 bytes)
  audio-calc loudness <integrated LUFS> <true peak dBTP> [--json]
      gain to each streaming and broadcast target, peak after gain, limiting needed
  printf "size 3:00\\nloudness -9.5 -0.3\\n" | audio-calc
      batch: each stdin line is one set of arguments

Defaults: 44100 Hz, 16-bit, 2 channels.`;

// Batch mode: no arguments and piped stdin, each non-empty line is one set of arguments.
if (!process.argv.slice(2).length && !process.stdin.isTTY) {
  let input = '';
  try { input = require('fs').readFileSync(0, 'utf8'); } catch (e) { input = ''; }
  const lines = input.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (lines.length) {
    const { spawnSync } = require('child_process');
    let code = 0;
    lines.forEach((l, i) => {
      if (lines.length > 1) console.log(`${i ? '\n' : ''}== ${l}`);
      const r = spawnSync(process.execPath, [__filename, ...l.split(/\s+/)], { stdio: ['ignore', 'inherit', 'inherit'] });
      code = Math.max(code, r.status === null ? 1 : r.status);
    });
    process.exit(code);
  }
}
const fail = (m) => { console.error(m); process.exit(2); };
const args = process.argv.slice(2);
if (!args.length || args.includes('--help') || args.includes('-h')) { console.log(USAGE); process.exit(args.length ? 0 : 2); }
const opt = {}; let json = false; const pos = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--json') json = true;
  else if (a.startsWith('--')) { opt[a.slice(2)] = args[++i]; if (args[i] === undefined) fail(`Missing value for ${a}`); }
  else pos.push(a);
}
const n = (v, d) => (v === undefined ? d : Number(v));
const rate = n(opt.rate, 44100), bits = n(opt.bits, 16), ch = n(opt.channels, 2);
const signed = (x) => (x > 0 ? '+' : '') + x.toFixed(1);
try {
  const cmd = pos[0];
  if (cmd === 'size') {
    const sec = A.parseDuration(pos.slice(1).join(' '));
    const rows = A.sizeTable({ seconds: sec, sampleRate: rate, bitDepth: bits, channels: ch });
    if (json) { console.log(JSON.stringify({ seconds: sec, sampleRate: rate, bitDepth: bits, channels: ch, rows }, null, 1)); process.exit(0); }
    console.log(`${A.formatDuration(sec)} at ${rate} Hz, ${bits}-bit, ${ch} ch\n`);
    rows.forEach((r) => {
      const size = r.estimate ? `${A.formatBytes(r.low)} to ${A.formatBytes(r.bytes)}` : `${A.formatBytes(r.bytes)} (${A.formatMiB(r.bytes)})`;
      console.log(`${r.label.padEnd(26)} ${size}`);
    });
  } else if (cmd === 'fit') {
    const mb = Number(pos[1]);
    if (!(mb > 0)) fail('Give a size in MB greater than 0.');
    const bps = opt.kbps !== undefined ? Number(opt.kbps) * 1000 : A.pcmBitrate(rate, bits, ch);
    const sec = A.secondsForBytes(mb * 1e6, bps);
    const what = opt.kbps !== undefined ? `${opt.kbps} kbps` : `PCM ${rate} Hz, ${bits}-bit, ${ch} ch`;
    console.log(json ? JSON.stringify({ megabytes: mb, bitsPerSecond: bps, seconds: sec }) : `${mb} MB holds ${A.formatDuration(sec)} of ${what}`);
  } else if (cmd === 'loudness') {
    if (pos.length < 3) fail('Give integrated loudness and true peak, for example: audio-calc loudness -9.5 -0.3');
    const rows = A.headroomAll(pos[1], pos[2]);
    if (json) { console.log(JSON.stringify(rows, null, 1)); process.exit(0); }
    console.log('Target                     LUFS   Gain    Peak after  Limit  Status');
    rows.forEach((r) => console.log(`${r.name.padEnd(26)} ${String(r.target).padEnd(6)} ${signed(r.gain).padEnd(7)} ${r.peakAfter.toFixed(1).padEnd(11)} ${r.limiterDb.toFixed(1).padEnd(6)} ${r.status}`));
  } else fail(`Unknown command "${cmd || ''}". Run audio-calc --help.`);
} catch (e) { fail(e.message); }
