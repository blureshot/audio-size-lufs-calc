# Audio file size and LUFS calculator

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/blureshot/audio-size-lufs-calc)

A static page with two calculators for video editors, podcasters and sound designers:

1. **File size**: how big a recording or export will be as WAV, AIFF, FLAC, MP3 or AAC, from
   duration, sample rate (44.1, 48 or 96 kHz), bit depth (16, 24 or 32-bit) and channels
   (mono, stereo, 5.1). It also answers the reverse question: how many minutes fit in a size
   limit.
2. **Loudness headroom**: enter integrated loudness (LUFS) and true peak (dBTP) of a mix and see
   the gain each platform target needs, the true peak after that gain and how much a limiter
   has to take off.

Live page: https://blureshot.github.io/audio-size-lufs-calc/

Plain HTML, CSS and JavaScript, no dependencies, no build step, no tracking. Nothing is
uploaded: the page does arithmetic only and never reads audio files.

## The math

| Format | Size |
|---|---|
| WAV (PCM) | sample rate x bit depth / 8 x channels x seconds + 44 byte header |
| AIFF (PCM) | same audio data + 54 byte header |
| FLAC | 50 to 70 percent of the PCM data, shown as a range (real ratio depends on the audio) |
| MP3 / AAC CBR | kbps x 1000 / 8 x seconds, independent of sample rate and channels |

Example: one minute of 44.1 kHz, 16-bit stereo WAV is 44,100 x 2 x 2 x 60 = 10,584,000 bytes
of audio plus 44 bytes of header. A 320 kbps MP3 of the same minute is 2,400,000 bytes.

Sizes use decimal units (1 MB = 1,000,000 bytes) with a MiB column (1,048,576 bytes) next to
them, because upload limits and operating systems do not agree on which one to use. Files that
carry metadata chunks, markers or cover art are a little larger than the figures here. VBR
MP3 and AAC files vary with the content and are not covered.

## Loudness targets

| Target | Integrated | Max true peak | Source |
|---|---|---|---|
| YouTube | -14 LUFS | -1 dBTP | No published figure. -14 LUFS is the level measured in practice; YouTube turns louder uploads down and does not raise quieter ones |
| Spotify | -14 LUFS | -1 dBTP | Spotify for Artists loudness guidance (asks for -2 dBTP when a master is louder than -14 LUFS) |
| Apple Podcasts | -16 LKFS, +/- 1 dB | -1 dB | Apple Podcasts audio requirements |
| TikTok | -14 LUFS | -1 dBTP | No published figure; common delivery practice |
| Broadcast EBU R128 | -23 LUFS, +/- 0.5 LU | -1 dBTP | EBU R128 |
| US broadcast ATSC A/85 | -24 LKFS, +/- 2 dB | -2 dBTP | ATSC A/85 (CALM Act) |

The headroom check treats a mix as on target when its loudness is within the tolerance in the
table (1 LU when the platform does not state one) and its true peak is at or below the
ceiling. It uses the numbers you enter; measure them with a meter that follows ITU-R BS.1770,
for example `ffmpeg -i mix.wav -af loudnorm=print_format=summary -f null -`. To check many
files at once from the command line, see
[lufs-check](https://github.com/blureshot/lufs-check).

## Use the functions

`calc.js` works in the browser (`window.AudioCalc`) and in Node:

```js
const A = require("./calc.js");
A.wavBytes(60, 44100, 16, 2);          // 10584044
A.cbrBytes(60, 320);                   // 2400000
A.parseDuration("1h 5m");              // 3900
A.secondsForBytes(100e6, 320000);      // 2500
A.headroom(-9.5, -0.3, A.TARGETS[1]);  // { gain: -4.5, peakAfter: -4.8, status: "loud", ... }
```

## Command line

Node 18 or newer, no dependencies. Install with Homebrew:

```sh
brew install blureshot/tap/audio-size-lufs-calc
audio-calc size 3:30 --rate 48000 --bits 24
audio-calc fit 100 --kbps 320
audio-calc loudness -9.5 -0.3
```

Or run it from a clone:

```sh
git clone https://github.com/blureshot/audio-size-lufs-calc
cd audio-size-lufs-calc
node bin/audio-calc.js --help
```

`audio-calc --help` lists every option.

## Docker

Public image (`node:20-alpine`, runs as a non-root user):

```sh
docker run --rm ghcr.io/blureshot/audio-size-lufs-calc size 3:30 --rate 48000 --bits 24
docker run --rm ghcr.io/blureshot/audio-size-lufs-calc loudness -9.5 -0.3
docker run --rm -i ghcr.io/blureshot/audio-size-lufs-calc < jobs.txt   # one command per line, e.g. "size 3:00 --bits 24"
```

## Tests

```
npm test        # or: node --test test/*.test.js
```

20 tests cover PCM sizes and data rates, headers, the FLAC range, CBR sizes, duration parsing,
the reverse calculation, unit formatting, the target table, the headroom cases (loud, quiet
with limiter, in tolerance, peak warning) and input validation.

## Related

[WavStock](https://wavstock.com/?utm_source=github&utm_campaign=audio-size-lufs-calc) has a
free library of sound effects, loops and music and an AI generator for sound effects and
loops with MP3 and WAV downloads. This calculator is a separate open source tool.

## License

MIT
