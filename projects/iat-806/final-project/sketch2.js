// ============================================================
// Musical Message Garden — IAT 806 prototype (v2)
//
// LEFT hand  : show a NUMBER (1-5 fingers up) -> plays one of YOUR loops
//              fist (0) = stop the loop
// RIGHT hand : show a NUMBER (1-5 fingers up) -> drum beat layer
//              fist (0) = stop the beat
// Hands out of view = music keeps going (so you can lower your hands and sing!)
// Clap       : flowers close, then bloom again
// Major / minor of the loop -> flower colours (warm / cool)
//
// Keyboard backup:
//   1-5 loops | 0 stop loop | M switch track set | A S D F G beats | X stop beat | C clap | H swap hands
// Loop tuning (while a loop is playing):
//   [  = set loop START to the current position
//   ]  = set loop END to the current position   (numbers are printed in the console)
// ============================================================

// ---------- YOUR MUSIC (edit this!) ----------
// file      : path relative to index.html
// bpm       : tempo, used to keep the drum layer in time. *** My guesses from
//             analysing the audio — replace them with the real BPM if you know it ***
// mood      : "major" or "minor" -> flower colour (detected from the audio)
// loopStart / loopEnd : seconds. loopEnd null = loop the whole file.
//             Tip: loop points should be on a bar line (use [ and ] to find them).
// Two SETS of tracks. The left-hand number picks a track from the ACTIVE set;
// press M (or the "Switch set" button) to swap sets.
const SET_NAMES = { song: "Wait & see · song", mine: "My recordings" };
let activeSet = "song";

const TRACKS = [
  // ---- set "song": MIDI sections of one piece (68 BPM, D major / B minor family).
  // Switching between them waits for the next bar line, so it flows like a song.
  // Theme  = your score (replace the placeholder .mid with your MuseScore export)
  // Lift   = brighter, climbing, same signature rhythm  (ends on A/C# -> leads home to D)
  // Shadow = B-minor centre, slow melody over a rolling arpeggio (ends on A7sus4 -> leads home)
  // Calm   = sparse resolution / ending, lands on D
  {
    set: "song",
    name: "Theme",
    midi: "midi/wait_and_see.mid",
    key: "D major",
    mood: "major",
  },
  {
    set: "song",
    name: "Lift",
    midi: "midi/wait_and_see_2_lift.mid",
    key: "D major",
    mood: "major",
  },
  {
    set: "song",
    name: "Shadow",
    midi: "midi/wait_and_see_3_shadow.mid",
    key: "B minor",
    mood: "minor",
  },
  {
    set: "song",
    name: "Calm",
    midi: "midi/wait_and_see_4_calm.mid",
    key: "D major",
    mood: "major",
  },

  // ---- set "mine": your own audio recordings.
  // bpm 68 comes from your score (my audio analysis said 136 = double). The other
  // BPMs are still my guesses and might also be double/half — please check.
  {
    set: "mine",
    name: "Wait & see",
    file: "audio/wait_and_see.m4a",
    key: "D major",
    mood: "major",
    bpm: 68,
    loopStart: 0,
    loopEnd: null,
  },
  {
    set: "mine",
    name: "Recording",
    file: "audio/recording.m4a",
    key: "D major",
    mood: "major",
    bpm: 126,
    loopStart: 0,
    loopEnd: null,
  },
  {
    set: "mine",
    name: "Untitled",
    file: "audio/untitled.m4a",
    key: "F# minor",
    mood: "minor",
    bpm: 110,
    loopStart: 0,
    loopEnd: null,
  },
  {
    set: "mine",
    name: "Downtrend",
    file: "audio/downtrend.m4a",
    key: "B minor",
    mood: "minor",
    bpm: 103,
    loopStart: 0,
    loopEnd: null,
  },
];
const setTracks = () =>
  TRACKS.map((t, i) => i).filter((i) => TRACKS[i].set === activeSet);

// 8 steps (eighth notes) per bar. k = kick, s = snare, h = hi-hat
const BEATS = [
  { name: "Steady", steps: ["kh", "h", "sh", "h", "kh", "h", "sh", "h"] },
  { name: "Walk", steps: ["kh", "", "h", "h", "sh", "", "h", "h"] },
  { name: "Gallop", steps: ["kh", "k", "sh", "h", "kh", "k", "sh", "h"] },
  { name: "Rolling", steps: ["kh", "h", "h", "sh", "h", "kh", "sh", "h"] },
  { name: "Soft", steps: ["k", "", "h", "", "s", "", "h", "h"] },
];

const DEFAULT_BPM = 96; // used for drums when no loop is playing
const STABLE_FRAMES = 12; // how long a number must be held (~0.2 s) before it counts

// ---------- Fingers ----------
const FINGERS = [
  { name: "Thumb", tip: 4, joint: 3 },
  { name: "Index", tip: 8, joint: 6 },
  { name: "Middle", tip: 12, joint: 10 },
  { name: "Ring", tip: 16, joint: 14 },
  { name: "Pinky", tip: 20, joint: 18 },
];

// ---------- State ----------
let video, handPose;
let hands = [];
let running = false;
let swapHands = false;
let senderName = "";
let receiverName = "";

let activeTrack = -1;
let activeBeat = -1;
let current = null; // the currently playing loop {src, g, t0, i}
let midiPlay = null; // state of the playing MIDI loop (null for audio tracks)
let moodTarget = 0; // 0 = major, 1 = minor
let moodT = 0;
let bloom = 0.35;
let pulse = 0;
let level = 0; // smoothed loudness of the music
let clapStart = -99999;
let clapReady = true;
let lastClap = 0;
let toast = { text: "", until: 0 };

// per-hand number detection
const num = {
  Left: { cand: -1, frames: 0, stable: -1, live: -1 },
  Right: { cand: -1, frames: 0, stable: -1, live: -1 },
};
let extendedNow = { Left: [], Right: [] };

let flowers = [];
let majorPal = [];
let minorPal = [];

// ---------- Audio ----------
let audioCtx, master, recDest, analyser, noiseBuf;
let nextStepTime = 0;
let stepIdx = 0;
let micOK = false;

// ---------- Recording ----------
let recording = false;
let recorder;
let chunks = [];
let recStart = 0;

// ============================================================
// p5
// ============================================================
function setup() {
  ensureUI();
  pixelDensity(1);
  const c = createCanvas(800, 600);
  c.parent("canvas-container");

  majorPal = [color(255, 200, 60), color(255, 150, 80), color(255, 232, 150)];
  minorPal = [color(90, 170, 210), color(120, 190, 150), color(160, 130, 220)];
  makeFlowers();
  setupUI();
}

function draw() {
  background(25, 20, 40);

  if (!running) {
    fill(255);
    textAlign(CENTER, CENTER);
    textSize(22);
    text("Enter your names and press Start", width / 2, height / 2);
    return;
  }

  // mirrored webcam
  push();
  translate(width, 0);
  scale(-1, 1);
  image(video, 0, 0, width, height);
  pop();

  // hands
  const { L, R } = assignHands();
  const together =
    L &&
    R &&
    dist(
      L.keypoints[9].x,
      L.keypoints[9].y,
      R.keypoints[9].x,
      R.keypoints[9].y,
    ) < 220;
  updateNumber("Left", L, together);
  updateNumber("Right", R, together);
  detectClap(L, R);

  noStroke();
  fill(0, 25);
  rect(0, 0, width, height);

  updateMusicVisuals();
  drawFlowers();
  if (!recording) drawHands(L, R);

  if (recording) drawCaption();
  else drawHUD();
}

function gotHands(results) {
  hands = results;
}

// ============================================================
// Hand logic — counting EXTENDED fingers
// ============================================================
function assignHands() {
  let L = null,
    R = null;
  const hs = hands.filter((h) => h.keypoints && h.keypoints.length === 21);

  if (hs.length >= 2) {
    // position is more reliable than the label: leftmost on screen = left hand
    const s = [...hs].sort((a, b) => a.keypoints[0].x - b.keypoints[0].x);
    L = s[0];
    R = s[1];
    if (swapHands) [L, R] = [R, L];
  } else if (hs.length === 1) {
    let isLeft = hs[0].handedness === "Left";
    if (swapHands) isLeft = !isLeft;
    if (isLeft) L = hs[0];
    else R = hs[0];
  }
  return { L, R };
}

function isExtended(hand, f) {
  const k = hand.keypoints;
  if (f.name === "Thumb") {
    const p = k[17]; // base of the pinky
    return (
      dist(k[4].x, k[4].y, p.x, p.y) > dist(k[3].x, k[3].y, p.x, p.y) * 1.05
    );
  }
  const w = k[0];
  return (
    dist(k[f.tip].x, k[f.tip].y, w.x, w.y) >
    dist(k[f.joint].x, k[f.joint].y, w.x, w.y)
  );
}

function updateNumber(side, hand, together) {
  const st = num[side];
  // No hand (or hands clapping together): do nothing. Music keeps playing.
  if (!hand || together) {
    st.frames = 0;
    st.live = -1;
    extendedNow[side] = [];
    return;
  }
  const ext = FINGERS.map((f) => isExtended(hand, f));
  extendedNow[side] = ext;
  const count = ext.filter(Boolean).length;
  st.live = count;

  if (count === st.cand) st.frames++;
  else {
    st.cand = count;
    st.frames = 1;
  }

  if (st.frames === STABLE_FRAMES && count !== st.stable) {
    st.stable = count;
    if (side === "Left") onLeftNumber(count);
    else onRightNumber(count);
  }
}

function onLeftNumber(n) {
  const list = setTracks();
  if (n === 0) stopTrack();
  else if (n <= list.length) playTrack(list[n - 1]);
}

function toggleSet() {
  activeSet = activeSet === "song" ? "mine" : "song";
  flash("Set: " + SET_NAMES[activeSet]);
  const b = $("set-btn");
  if (b) b.textContent = "♫ Set: " + SET_NAMES[activeSet] + " (M)";
}

function onRightNumber(n) {
  if (n === 0) activeBeat = -1;
  else if (n <= BEATS.length) activeBeat = n - 1;
}

function detectClap(L, R) {
  if (!L || !R) return;
  const a = L.keypoints[9],
    b = R.keypoints[9];
  const d = dist(a.x, a.y, b.x, b.y);
  if (d > 260) clapReady = true;
  if (d < 90 && clapReady && millis() - lastClap > 700) {
    clap();
    clapReady = false;
  }
}

function clap() {
  clapStart = millis();
  lastClap = millis();
}

// ============================================================
// Audio engine
// ============================================================
function initAudio() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  master = audioCtx.createGain();
  master.gain.value = 0.9;
  master.connect(audioCtx.destination);

  recDest = audioCtx.createMediaStreamDestination();
  master.connect(recDest);

  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  master.connect(analyser);

  noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  nextStepTime = audioCtx.currentTime + 0.1;
  setInterval(scheduler, 25);
}

async function initMic() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    const src = audioCtx.createMediaStreamSource(stream);
    src.connect(recDest); // recording only (not speakers) -> no feedback
    micOK = true;
  } catch (e) {
    console.warn("No microphone:", e);
    micOK = false;
  }
}

// Load + decode all of YOUR audio files
async function loadTracks() {
  await Promise.all(
    TRACKS.map(async (t) => {
      const path = t.midi || t.file;
      try {
        const res = await fetch(path);
        if (!res.ok) throw new Error(res.status + " " + res.statusText);
        const data = await res.arrayBuffer();
        if (t.midi) {
          t.midiData = parseMidi(data);
          if (!t.bpm) t.bpm = Math.round(t.midiData.bpm);
        } else {
          t.buffer = await audioCtx.decodeAudioData(data);
        }
        t.ready = true;
      } catch (e) {
        console.warn("Could not load " + path, e);
        t.ready = false;
      }
    }),
  );
}

let pending = null; // queued switch {i, at}: waits for the next bar line

function playTrack(i, force = false) {
  const tr = TRACKS[i];
  if (!audioCtx || !tr) return;
  if (!tr.ready) {
    flash(tr.name + ": file not loaded (check the path / use a web server)");
    return;
  }
  if (pending && pending.i === i) return;
  if (!force && activeTrack === i && !pending) return;

  // MIDI -> MIDI at the same tempo: wait for the next bar line (feels like a song)
  if (
    !force &&
    midiPlay &&
    current &&
    tr.midiData &&
    Math.abs(midiPlay.tr.bpm - tr.bpm) < 0.5
  ) {
    if (current.i === i) return cancelPending(); // went back to what's playing
    const spb = 60 / midiPlay.tr.bpm;
    const now = audioCtx.currentTime + 0.2;
    const bars = Math.max(1, Math.ceil((now - midiPlay.t0) / (4 * spb)));
    const at = midiPlay.t0 + bars * 4 * spb;
    pending = { i, at };
    midiPlay.endTime = at; // old loop stops scheduling notes at the bar line
    activeTrack = i;
    moodTarget = tr.mood === "minor" ? 1 : 0;
    return;
  }
  startTrack(i, audioCtx.currentTime + 0.15, false);
}

function cancelPending() {
  if (!pending) return;
  pending = null;
  if (midiPlay) midiPlay.endTime = Infinity;
  if (current) {
    activeTrack = current.i;
    moodTarget = TRACKS[current.i].mood === "minor" ? 1 : 0;
  }
}

function startTrack(i, t0, keepGrid) {
  const tr = TRACKS[i];
  stopTrack(t0); // fades the old one out exactly when the new one starts
  const g = audioCtx.createGain();
  g.connect(master);

  if (tr.midiData) {
    // MIDI: notes are scheduled one by one by scheduleMidi()
    g.gain.setValueAtTime(1, t0);
    current = { src: null, g, t0, i };
    midiPlay = { tr, idx: 0, loop: 0, t0, g, endTime: Infinity };
  } else {
    const src = audioCtx.createBufferSource();
    src.buffer = tr.buffer;
    src.loop = true;
    src.loopStart = tr.loopStart || 0;
    src.loopEnd = tr.loopEnd || tr.buffer.duration;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(1, t0 + 0.2); // quick fade-in
    src.connect(g);
    src.start(t0, src.loopStart);
    current = { src, g, t0, i };
  }
  activeTrack = i;
  moodTarget = tr.mood === "minor" ? 1 : 0;

  // restart the drum grid so it lines up with the start of the loop
  // (not needed for a bar-quantized switch: the grid is already on the bar line)
  if (!keepGrid) {
    stepIdx = 0;
    nextStepTime = t0;
  }
}

function stopTrack(at) {
  pending = null;
  const now = audioCtx ? audioCtx.currentTime : 0;
  const when = Math.max(at === undefined ? now : at, now);
  if (current) {
    const gp = current.g.gain;
    gp.cancelScheduledValues(when);
    gp.setValueAtTime(when === now ? gp.value : 1, when);
    gp.linearRampToValueAtTime(0, when + 0.25); // quick fade-out
    if (current.src) current.src.stop(when + 0.3);
    current = null;
  }
  midiPlay = null;
  activeTrack = -1;
}

function trackPos() {
  if (!current || !current.src) return null; // audio tracks only
  const tr = TRACKS[current.i];
  const start = tr.loopStart || 0;
  const end = tr.loopEnd || tr.buffer.duration;
  const elapsed = Math.max(0, audioCtx.currentTime - current.t0);
  return start + (elapsed % (end - start));
}

// Live loop tuning: [ sets start, ] sets end
function markLoop(which) {
  if (!current)
    return flash(
      "Start a loop first (show a number with your left hand, or press 1-4)",
    );
  if (!current.src)
    return flash(
      "Loop tools are for audio tracks (MIDI loops whole bars automatically)",
    );
  const tr = TRACKS[current.i];
  const p = trackPos();
  if (which === "start") tr.loopStart = +p.toFixed(2);
  else if (p > (tr.loopStart || 0) + 0.5) tr.loopEnd = +p.toFixed(2);
  else return flash("Loop end must come after the start");
  const msg = `${tr.name}: loopStart: ${tr.loopStart}, loopEnd: ${tr.loopEnd}`;
  console.log(msg);
  flash(msg + "  (copy into TRACKS)");
  playTrack(current.i, true);
}

function flash(text) {
  toast = { text, until: millis() + 4000 };
}

// ---------- MIDI support ----------
const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Minimal Standard-MIDI-File reader: returns notes in BEATS (quarter notes),
// leading empty bars trimmed, length rounded up to whole 4/4 bars.
function parseMidi(buf) {
  const d = new DataView(buf);
  let p = 0;
  const u32 = () => ((p += 4), d.getUint32(p - 4));
  const u16 = () => ((p += 2), d.getUint16(p - 2));
  const vlq = () => {
    let v = 0,
      b;
    do {
      b = d.getUint8(p++);
      v = (v << 7) | (b & 0x7f);
    } while (b & 0x80);
    return v;
  };

  if (u32() !== 0x4d546864) throw new Error("Not a MIDI file");
  const hlen = u32();
  u16(); // format
  const ntracks = u16();
  const div = u16();
  p += hlen - 6;
  if (div & 0x8000) throw new Error("SMPTE-timed MIDI not supported");
  const ppq = div;

  const notes = [];
  let usPerBeat = null;

  for (let t = 0; t < ntracks; t++) {
    if (u32() !== 0x4d54726b) throw new Error("Bad track header");
    const end = u32() + p;
    let tick = 0,
      run = 0;
    const on = {};
    while (p < end) {
      tick += vlq();
      let st = d.getUint8(p);
      if (st < 0x80)
        st = run; // running status
      else {
        p++;
        if (st < 0xf0) run = st;
      }
      if (st === 0xff) {
        const type = d.getUint8(p++);
        const len = vlq();
        if (type === 0x51 && len === 3 && usPerBeat === null)
          usPerBeat =
            (d.getUint8(p) << 16) |
            (d.getUint8(p + 1) << 8) |
            d.getUint8(p + 2);
        p += len;
      } else if (st === 0xf0 || st === 0xf7) {
        p += vlq();
      } else {
        const kind = st & 0xf0,
          ch = st & 0x0f;
        const a = d.getUint8(p++);
        const b = kind === 0xc0 || kind === 0xd0 ? 0 : d.getUint8(p++);
        if (ch === 9) continue; // skip percussion channel
        const key = ch * 128 + a;
        if (kind === 0x90 && b > 0) on[key] = { tick, vel: b };
        else if (kind === 0x80 || (kind === 0x90 && b === 0)) {
          const o = on[key];
          if (o) {
            notes.push({
              t: o.tick / ppq,
              dur: (tick - o.tick) / ppq,
              midi: a,
              vel: o.vel / 127,
            });
            delete on[key];
          }
        }
      }
    }
    p = end;
  }
  if (!notes.length) throw new Error("No notes in MIDI file");

  notes.sort((x, y) => x.t - y.t);
  const offset = Math.floor(notes[0].t / 4) * 4; // drop leading empty bars
  notes.forEach((n) => (n.t -= offset));
  const last = Math.max(...notes.map((n) => n.t + n.dur));
  return {
    notes,
    beats: Math.max(4, Math.ceil(last / 4 - 0.001) * 4),
    bpm: usPerBeat ? 60e6 / usPerBeat : DEFAULT_BPM,
  };
}

// Schedules MIDI notes slightly ahead of time (called from scheduler())
function scheduleMidi() {
  if (!midiPlay) return;
  const m = midiPlay;
  const data = m.tr.midiData;
  const spb = 60 / m.tr.bpm; // seconds per beat
  const loopDur = data.beats * spb;
  while (true) {
    const n = data.notes[m.idx];
    const when = m.t0 + m.loop * loopDur + n.t * spb;
    if (when >= m.endTime || when > audioCtx.currentTime + 0.12) break;
    if (when >= audioCtx.currentTime - 0.05)
      pianoNote(n.midi, when, n.dur * spb, n.vel, m.g);
    m.idx++;
    if (m.idx >= data.notes.length) {
      m.idx = 0;
      m.loop++;
    }
  }
}

// Soft piano / music-box style tone
function pianoNote(midi, t, dur, vel, dest) {
  const f = midiToFreq(midi);
  const peak = 0.12 + 0.3 * vel;
  const hold = Math.max(dur, 0.15);
  const g = audioCtx.createGain();
  const lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = Math.min(9000, f * 7);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.008); // attack
  g.gain.setTargetAtTime(peak * 0.35, t + 0.01, 0.35); // decay
  g.gain.setTargetAtTime(0.0001, t + hold, 0.12); // release
  [
    ["triangle", 1, 1],
    ["sine", 2, 0.3],
    ["sine", 3, 0.08],
  ].forEach(([type, mult, vol]) => {
    const o = audioCtx.createOscillator();
    const og = audioCtx.createGain();
    o.type = type;
    o.frequency.value = f * mult;
    og.gain.value = vol;
    o.connect(og).connect(lp);
    o.start(t);
    o.stop(t + hold + 0.8);
  });
  lp.connect(g).connect(dest);
}

function scheduler() {
  if (!audioCtx) return;
  scheduleMidi();
  if (pending && audioCtx.currentTime + 0.1 >= pending.at) {
    const p = pending;
    pending = null;
    startTrack(p.i, p.at, true);
  }
  const bpm = activeTrack >= 0 ? TRACKS[activeTrack].bpm : DEFAULT_BPM;
  const stepDur = 60 / bpm / 2; // eighth note
  while (nextStepTime < audioCtx.currentTime + 0.12) {
    playStep(stepIdx % 8, nextStepTime);
    nextStepTime += stepDur;
    stepIdx++;
  }
}

function playStep(s, t) {
  if (activeBeat < 0) return;
  const hits = BEATS[activeBeat].steps[s];
  if (hits.includes("k")) {
    kick(t);
    const delay = Math.max(0, (t - audioCtx.currentTime) * 1000);
    setTimeout(() => (pulse = 1), delay);
  }
  if (hits.includes("s")) noiseHit(t, "bandpass", 1800, 0.15, 0.5);
  if (hits.includes("h")) noiseHit(t, "highpass", 7000, 0.05, 0.25);
}

function kick(t) {
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
  g.gain.setValueAtTime(0.8, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + 0.3);
}

function noiseHit(t, type, freq, dur, vol) {
  const s = audioCtx.createBufferSource();
  s.buffer = noiseBuf;
  const f = audioCtx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = audioCtx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t);
  s.stop(t + dur + 0.02);
}

function measureLevel() {
  if (!analyser) return 0;
  const buf = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / buf.length);
}

// ============================================================
// Flowers
// ============================================================
function makeFlowers() {
  const spots = [
    [50, 330],
    [120, 260],
    [190, 410],
    [45, 480],
    [260, 510],
    [750, 330],
    [680, 260],
    [610, 410],
    [755, 480],
    [540, 510],
  ];
  flowers = spots.map(([x, y], i) => ({
    x,
    y,
    size: random(60, 90),
    delay: random(0, 0.25),
    pal: i % 3,
    seed: random(1000),
  }));
}

function updateMusicVisuals() {
  const playing = activeTrack >= 0 || activeBeat >= 0;
  if (playing) bloom = min(1, bloom + 0.004);
  else bloom = max(0.3, bloom - 0.0015);
  moodT += (moodTarget - moodT) * 0.05;

  // flowers breathe with the loudness of the music
  level += (measureLevel() - level) * 0.3;
  pulse = max(pulse * 0.9, min(1, level * 2.5));
}

function clapFactor() {
  const t = (millis() - clapStart) / 1300;
  if (t >= 1) return 1;
  if (t < 0.25) return 1 - t / 0.25;
  const u = (t - 0.25) / 0.75;
  return 1 - pow(1 - u, 3);
}

function drawFlowers() {
  const cf = clapFactor();
  flowers.forEach((fl) => {
    const open = constrain(bloom * 1.25 - fl.delay, 0, 1) * cf;
    const col = lerpColor(majorPal[fl.pal], minorPal[fl.pal], moodT);
    drawFlower(fl, open, col);
  });
}

function drawFlower(fl, open, col) {
  const sway = sin(frameCount * 0.02 + fl.seed) * 5;
  const hx = fl.x + sway;
  const hy = fl.y;
  const x0 = constrain(fl.x + (fl.x < width / 2 ? -30 : 30), 0, width);
  const midY = hy + (height - hy) * 0.5;

  noFill();
  stroke(70, 130, 80);
  strokeWeight(5);
  bezier(x0, height, x0, midY, hx, midY, hx, hy);
  noStroke();
  fill(90, 150, 95);
  push();
  translate((x0 + hx) / 2, midY + 20);
  rotate(fl.x < width / 2 ? -0.7 : 0.7);
  ellipse(0, 0, 40, 16);
  pop();

  push();
  translate(hx, hy);
  const s = fl.size * (0.45 + 0.55 * open) * (1 + pulse * 0.12);
  const n = 7;
  const len = s * 0.55;
  const w = s * (0.22 + 0.2 * open);
  stroke(red(col) * 0.7, green(col) * 0.7, blue(col) * 0.7, 160);
  strokeWeight(1.5);
  fill(col);
  for (let k = 0; k < n; k++) {
    push();
    rotate(((TWO_PI * k) / n) * open);
    ellipse(0, -len / 2, w, len);
    pop();
  }
  noStroke();
  fill(255, 225, 130, 80 + 175 * open);
  circle(0, 0, s * 0.16);
  pop();
}

// ============================================================
// Drawing: hands, HUD, caption
// ============================================================
function drawHands(L, R) {
  [
    [L, color(80, 255, 120), "Left"],
    [R, color(255, 100, 100), "Right"],
  ].forEach(([h, c, side]) => {
    if (!h) return;
    noStroke();
    fill(red(c), green(c), blue(c), 150);
    h.keypoints.forEach((k) => circle(k.x, k.y, 7));
    // white ring on every finger that is UP (these are the ones being counted)
    FINGERS.forEach((f, i) => {
      if (extendedNow[side][i]) {
        const t = h.keypoints[f.tip];
        fill(255, 255, 255, 220);
        circle(t.x, t.y, 24);
      }
    });
  });
}

function drawHUD() {
  textAlign(LEFT, TOP);
  const list = setTracks();
  const lRows = [["0", "Fist: stop"]].concat(
    list.map((gi, k) => [
      String(k + 1),
      TRACKS[gi].name +
        " (" +
        TRACKS[gi].key +
        ")" +
        (TRACKS[gi].ready === false ? " ✗" : ""),
    ]),
  );
  const leftActive =
    activeTrack < 0
      ? 0
      : list.includes(activeTrack)
        ? list.indexOf(activeTrack) + 1
        : -1;
  const rRows = [["0", "Fist: stop"]].concat(
    BEATS.map((b, i) => [String(i + 1), b.name]),
  );

  panel(
    12,
    12,
    "LEFT · " + SET_NAMES[activeSet] + " · seeing " + liveStr("Left"),
    lRows,
    leftActive,
    260,
  );
  panel(
    width - 202,
    12,
    "RIGHT · beats · seeing " + liveStr("Right"),
    rRows,
    activeBeat + 1,
    190,
  );

  textAlign(CENTER, CENTER);
  textSize(15);
  fill(255, 230);
  let status =
    "Show a number with your left hand to start a loop · clap to re-bloom";
  if (pending) {
    status =
      "♪ " +
      TRACKS[current.i].name +
      "  →  " +
      TRACKS[pending.i].name +
      " at the next bar";
  } else if (activeTrack >= 0) {
    const t = TRACKS[activeTrack];
    status = "♪ " + t.name + " · " + t.key + " · lower your hands and sing!";
  }
  text(status, width / 2, height - 20);

  if (!micOK) {
    textSize(12);
    fill(255, 160, 160);
    text(
      "No microphone detected — singing won't be recorded",
      width / 2,
      height - 42,
    );
  }
  if (millis() < toast.until) {
    textSize(13);
    fill(255, 240, 150);
    text(toast.text, width / 2, height - 64);
  }
  if (current && current.src) {
    textAlign(RIGHT, BOTTOM);
    textSize(11);
    fill(255, 160);
    text(
      "loop tools: [ start   ] end   · pos " + trackPos().toFixed(1) + "s",
      width - 10,
      height - 6,
    );
  }
}

function liveStr(side) {
  return num[side].live >= 0 ? num[side].live : "–";
}

function panel(x, y, title, rows, activeRow, w) {
  const h = 30 + rows.length * 19;
  noStroke();
  fill(0, 150);
  rect(x, y, w, h, 8);
  textAlign(LEFT, TOP);
  fill(255, 200);
  textSize(11);
  text(title, x + 10, y + 8);
  textSize(13);
  rows.forEach(([n, label], i) => {
    fill(i === activeRow ? color(255, 230, 100) : color(255, 210));
    text(
      (i === activeRow ? "▶ " : "") + n + "  " + label,
      x + 10 + (i === activeRow ? 0 : 14),
      y + 28 + i * 19,
    );
  });
}

function drawCaption() {
  noStroke();
  textAlign(CENTER, CENTER);
  fill(0, 110);
  rect(width / 2 - 200, height - 58, 400, 36, 18);
  fill(255);
  textSize(16);
  const line =
    receiverName || senderName
      ? "For " +
        (receiverName || "you") +
        ", with love from " +
        (senderName || "me")
      : "A musical message";
  text(line, width / 2, height - 40);
  const sec = floor((millis() - recStart) / 1000);
  fill(255, 60, 60);
  circle(30, 28, 14);
  fill(255);
  textAlign(LEFT, CENTER);
  textSize(14);
  text(nf(floor(sec / 60), 2) + ":" + nf(sec % 60, 2), 44, 28);
}

// ============================================================
// UI + recording
// ============================================================
function $(id) {
  return document.getElementById(id);
}

// If the page's HTML lacks our controls, create them so the sketch is self-contained.
function ensureUI() {
  if ($("start-btn")) return;
  let cc = $("canvas-container");
  if (!cc) {
    cc = document.createElement("div");
    cc.id = "canvas-container";
    (document.querySelector("main") || document.body).appendChild(cc);
  }
  const top = document.createElement("div");
  top.innerHTML = `
    <div id="intro" style="margin:1rem 0">
      <label style="display:block;margin:.4rem 0">Your name: <input id="sender" type="text" /></label>
      <label style="display:block;margin:.4rem 0">Receiver's name: <input id="receiver" type="text" /></label>
      <button id="start-btn">Start</button>
    </div>
    <div id="controls" hidden style="margin:1rem 0">
      <button id="record-btn" style="color:#c00">&#9679; Record</button>
      <small>Left hand: number = loop · Right hand: number = beat · fist = stop · clap = re-bloom</small>
    </div>`;
  cc.parentNode.insertBefore(top, cc);

  const res = document.createElement("div");
  res.id = "result";
  res.hidden = true;
  res.innerHTML = `
    <h2>Your message</h2>
    <video id="result-video" controls playsinline style="max-width:100%;width:480px;display:block;margin:.5rem 0"></video>
    <a id="download-link" href="#"><button type="button">Download video</button></a>
    <button id="copy-btn" type="button">Copy link</button>
    <button id="again-btn" type="button">Record again</button>
    <p><small>(Prototype: the link only works in this browser tab. Download the video to send it.)</small></p>`;
  cc.parentNode.insertBefore(res, cc.nextSibling);
}

function setupUI() {
  $("start-btn").addEventListener("click", async () => {
    senderName = $("sender").value.trim();
    receiverName = $("receiver").value.trim();
    $("start-btn").disabled = true;
    try {
      $("start-btn").textContent = "Loading music…";
      initAudio();
      await audioCtx.resume();
      await initMic();
      await loadTracks();
      $("start-btn").textContent = "Loading camera…";
      video = await createCapture(VIDEO);
      video.size(800, 600);
      video.hide();
      handPose = await ml5.handPose({ flipped: true });
      handPose.detectStart(video, gotHands);
      running = true;
      $("intro").hidden = true;
      $("controls").hidden = false;
      const missing = TRACKS.filter((t) => !t.ready).map(
        (t) => t.midi || t.file,
      );
      if (missing.length) flash("Couldn't load: " + missing.join(", "));
    } catch (e) {
      console.error(e);
      $("start-btn").disabled = false;
      $("start-btn").textContent = "Start (retry)";
      alert("Couldn't start camera/audio. Please allow access and try again.");
    }
  });

  const sb = document.createElement("button");
  sb.id = "set-btn";
  sb.type = "button";
  sb.style.marginLeft = ".5rem";
  sb.textContent = "♫ Set: " + SET_NAMES[activeSet] + " (M)";
  sb.addEventListener("click", toggleSet);
  $("record-btn").after(sb);

  $("record-btn").addEventListener("click", () => {
    if (!recording) startRecording();
    else stopRecording();
  });

  $("again-btn").addEventListener("click", () => {
    $("result").hidden = true;
  });

  $("copy-btn").addEventListener("click", async () => {
    const url = $("result-video").src;
    try {
      await navigator.clipboard.writeText(url);
      $("copy-btn").textContent = "Copied!";
    } catch (e) {
      $("copy-btn").textContent = "Copy failed";
    }
    setTimeout(() => ($("copy-btn").textContent = "Copy link"), 1500);
  });
}

function startRecording() {
  const canvasEl = document.querySelector("#canvas-container canvas");
  const stream = canvasEl.captureStream(30);
  recDest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));

  const types = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  chunks = [];
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.onstop = showResult;
  recorder.start();
  recording = true;
  recStart = millis();
  $("record-btn").textContent = "■ Stop & save";
  $("result").hidden = true;
}

function stopRecording() {
  if (recorder && recorder.state !== "inactive") recorder.stop();
  recording = false;
  $("record-btn").textContent = "● Record";
}

function showResult() {
  const type = recorder.mimeType || "video/webm";
  const blob = new Blob(chunks, { type });
  const url = URL.createObjectURL(blob);
  const ext = type.includes("mp4") ? "mp4" : "webm";
  $("result-video").src = url;
  const dl = $("download-link");
  dl.href = url;
  dl.download = "message-for-" + (receiverName || "you") + "." + ext;
  $("result").hidden = false;
  // TODO (stretch): upload `blob` to Firebase/Supabase storage and show that
  // public URL instead, so the link works on someone else's computer.
}

// ============================================================
// Keyboard backup
// ============================================================
function keyPressed() {
  if (document.activeElement && document.activeElement.tagName === "INPUT")
    return;
  if (!running) return;
  const k = key.toLowerCase();
  if (k === "0") stopTrack();
  else if ("12345".includes(k) && k.length === 1) onLeftNumber(parseInt(k));
  const bi = "asdfg".indexOf(k);
  if (bi >= 0 && k.length === 1) onRightNumber(bi + 1);
  if (k === "x") activeBeat = -1;
  if (k === "c") clap();
  if (k === "m") toggleSet();
  if (k === "h") swapHands = !swapHands;
  if (k === "[") markLoop("start");
  if (k === "]") markLoop("end");
}
