// Generates an original, royalty-free soft music-box/piano loop for the invitation.
// Usage: node tools/generate-music.mjs && ffmpeg -y -i /tmp/music.wav -ac 1 -b:a 64k public/assets/music.mp3
import { writeFileSync } from "node:fs";

const SR = 22050;
const BPM = 68;
const beat = 60 / BPM;
const bar = beat * 4;

// D major: D – Bm – G – A | D – F#m – G – A  (each one bar), played twice with melody variations
const chords = [
  [50, 54, 57], [47, 50, 54], [43, 47, 50], [45, 49, 52],
  [50, 54, 57], [42, 45, 49], [43, 47, 50], [45, 49, 52],
];
// melody: [beat, midi, lengthInBeats]
const melodyA = [
  [[0, 74, 1.5], [1.5, 73, .5], [2, 71, 1], [3, 69, 1]],
  [[0, 71, 2], [2, 74, 1], [3, 76, 1]],
  [[0, 78, 1.5], [1.5, 76, .5], [2, 74, 2]],
  [[0, 73, 2], [2, 76, 2]],
  [[0, 78, 1.5], [1.5, 79, .5], [2, 81, 1], [3, 78, 1]],
  [[0, 76, 2], [2, 73, 2]],
  [[0, 74, 1], [1, 76, 1], [2, 78, 1], [3, 79, 1]],
  [[0, 76, 3], [3, 73, 1]],
];
const melodyB = [
  [[0, 81, 1.5], [1.5, 78, .5], [2, 74, 2]],
  [[0, 78, 1], [1, 76, 1], [2, 74, 1], [3, 71, 1]],
  [[0, 74, 1.5], [1.5, 76, .5], [2, 79, 2]],
  [[0, 76, 1], [1, 73, 1], [2, 69, 2]],
  [[0, 74, 1.5], [1.5, 76, .5], [2, 78, 1], [3, 81, 1]],
  [[0, 78, 2], [2, 76, 1], [3, 73, 1]],
  [[0, 74, 1], [1, 71, 1], [2, 76, 2]],
  [[0, 74, 4]],
];

const bars = chords.length * 2;
const loopLen = Math.round(bars * bar * SR);
const tail = Math.round(5 * SR);
const buf = new Float32Array(loopLen + tail);
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function piano(t0, midi, dur, amp) {
  const f = hz(midi), start = Math.round(t0 * SR), len = Math.round((dur + 2.2) * SR);
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const t = i / SR;
    const atk = Math.min(1, t / 0.006);
    const rel = t > dur ? Math.exp(-(t - dur) * 3.2) : 1;
    let s = 0;
    for (let k = 1; k <= 5; k++) s += Math.sin(2 * Math.PI * f * k * t * (1 + 0.0004 * k)) * Math.exp(-t * (1.1 + k * 0.9)) / k ** 1.7;
    // music-box shimmer
    s += 0.18 * Math.sin(2 * Math.PI * f * 3.01 * t) * Math.exp(-t * 6);
    buf[start + i] += s * amp * atk * rel;
  }
}
function pad(t0, notes, dur, amp) {
  const start = Math.round(t0 * SR), len = Math.round((dur + 1.5) * SR);
  for (let i = 0; i < len && start + i < buf.length; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.9) * (t > dur ? Math.exp(-(t - dur) * 2.5) : 1);
    let s = 0;
    for (const m of notes) { const f = hz(m); s += Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 1.003 * t + 1); }
    buf[start + i] += (s / notes.length) * amp * env;
  }
}

for (let b = 0; b < bars; b++) {
  const ch = chords[b % chords.length];
  const t = b * bar;
  pad(t, ch.map((m) => m + 12), bar, 0.05);
  piano(t, ch[0] - 12, bar, 0.22); // bass
  // gentle arpeggio: 8 eighth notes
  const arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2], ch[1]];
  arp.forEach((m, i) => piano(t + i * beat / 2, m + 12, beat / 2, 0.075));
  const mel = (b < chords.length ? melodyA : melodyB)[b % chords.length];
  mel.forEach(([bt, m, len]) => piano(t + bt * beat, m, len * beat, 0.19));
}

// Schroeder reverb
function reverb(x) {
  const out = new Float32Array(x.length);
  const combs = [1116, 1188, 1277, 1356].map((d) => ({ d: Math.round(d * SR / 44100), b: null, i: 0 }));
  combs.forEach((c) => (c.b = new Float32Array(c.d)));
  for (let n = 0; n < x.length; n++) {
    let s = 0;
    for (const c of combs) { const y = c.b[c.i]; c.b[c.i] = x[n] + y * 0.8; c.i = (c.i + 1) % c.d; s += y; }
    out[n] = s / 4;
  }
  for (const d of [556, 441].map((v) => Math.round(v * SR / 44100))) {
    const b = new Float32Array(d); let i = 0;
    for (let n = 0; n < out.length; n++) { const y = b[i]; const v = out[n] + y * 0.5; b[i] = v; out[n] = y - v * 0.5; i = (i + 1) % d; }
  }
  return out;
}
const wet = reverb(buf);
const mix = new Float32Array(buf.length);
for (let i = 0; i < buf.length; i++) mix[i] = buf[i] * 0.8 + wet[i] * 0.35;
// wrap tail into the start for a seamless loop
const loop = mix.slice(0, loopLen);
for (let i = 0; i < tail; i++) loop[i] += mix[loopLen + i];
// normalise
let peak = 0; for (const v of loop) peak = Math.max(peak, Math.abs(v));
const gain = 0.85 / peak;

const data = Buffer.alloc(44 + loopLen * 2);
data.write("RIFF", 0); data.writeUInt32LE(36 + loopLen * 2, 4); data.write("WAVE", 8);
data.write("fmt ", 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
data.write("data", 36); data.writeUInt32LE(loopLen * 2, 40);
for (let i = 0; i < loopLen; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(loop[i] * gain * 32767))), 44 + i * 2);
writeFileSync("/tmp/music.wav", data);
console.log(`wrote /tmp/music.wav (${(loopLen / SR).toFixed(1)}s)`);
