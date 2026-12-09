// ============================================================
// Bloomnote — Virtual Musical Message Garden (Full-Screen App)
//
// States:
//   "intro"    -> Dark botanical full-screen welcome card
//   "studio"   -> Balanced full-screen studio with flanking Left/Right panels
//   "review"   -> Clean playback & share screen with "Go back"
// ============================================================

// ---------- YOUR MUSIC ----------
const SET_NAMES = { song: "Melody", mine: "My recordings" };
let activeSet = "song";

const TRACKS = [
  {
    set: "song",
    name: "Melody 1",
    midi: "midi/melody1.mid",
    key: "D major",
    mood: "major",
  },
  {
    set: "song",
    name: "Melody 2",
    midi: "midi/melody2.mid",
    key: "D major",
    mood: "major",
  },
  {
    set: "song",
    name: "Melody 3",
    midi: "midi/melody3.mid",
    key: "B minor",
    mood: "minor",
  },
  {
    set: "song",
    name: "Melody 4",
    midi: "midi/melody4.mid",
    key: "D major",
    mood: "major",
  },
  {
    set: "song",
    name: "Melody 5",
    midi: "midi/melody5.mid",
    key: "D major",
    mood: "major",
  },
];

const setTracks = () =>
  TRACKS.map((_, i) => i).filter((i) => TRACKS[i].set === activeSet);

const BEATS = [
  { name: "Steady", steps: ["kh", "h", "sh", "h", "kh", "h", "sh", "h"] },
  { name: "Walk", steps: ["kh", "", "h", "h", "sh", "", "h", "h"] },
  { name: "Gallop", steps: ["kh", "k", "sh", "h", "kh", "k", "sh", "h"] },
  { name: "Rolling", steps: ["kh", "h", "h", "sh", "h", "kh", "sh", "h"] },
  { name: "Soft", steps: ["k", "", "h", "", "s", "", "h", "h"] },
];

const DEFAULT_BPM = 96;
const STABLE_FRAMES = 12;

const FINGERS = [
  { name: "Thumb", tip: 4, joint: 3 },
  { name: "Index", tip: 8, joint: 6 },
  { name: "Middle", tip: 12, joint: 10 },
  { name: "Ring", tip: 16, joint: 14 },
  { name: "Pinky", tip: 20, joint: 18 },
];

// ---------- App & Garden State ----------
let appState = "intro"; // "intro" | "studio" | "review"
let video, handPose;
let hands = [];
let swapHands = false;
let senderName = "";
let receiverName = "";

let activeTrack = -1;
let activeBeat = -1;
let current = null;
let midiPlay = null;
let pending = null;
let moodTarget = 0;
let moodT = 0;
let bloom = 0.42;
let pulse = 0;
let level = 0;
let clapStart = -99999;
let clapReady = true;
let lastClap = 0;
let toastText = "";
let toastUntil = 0;
// let flowersReady = false;

const num = {
  Left: { cand: -1, frames: 0, stable: -1, live: -1 },
  Right: { cand: -1, frames: 0, stable: -1, live: -1 },
};
let extendedNow = { Left: [], Right: [] };

let introFlowers = [];
let studioFlowers = [];
let majorPal = [];
let minorPal = [];

// ---------- Audio & Recording ----------
let audioCtx, master, recDest, analyser, noiseBuf;
let nextStepTime = 0;
let stepIdx = 0;
let micOK = false;

let recording = false;
let recorder;
let chunks = [];
let recStart = 0;
let recordedUrl = "";
let recordedExt = "webm";

let ui = {};

// ============================================================
// p5 Lifecycle
// ============================================================

function preload() {
  handPose = ml5.handPose({ flipped: true });
}

async function setup() {
  pixelDensity(1);
  const c = createCanvas(800, 600);
  c.id("garden-canvas");

  handPose = ml5.handPose({ flipped: true });

  initBodyPose();

  await loadFlowerImages();

  buildAppLayout(c.elt);
  setAppState("intro");
}

function draw() {
  if (appState === "intro") {
    background(25, 20, 40);
    updateMusicVisuals();
    drawIntroGarden();
    return;
  }

  if (appState !== "studio") return;

  background(20);

  // Mirrored webcam feed
  if (video) {
    push();
    translate(width, 0);
    scale(-1, 1);
    image(video, 0, 0, width, height);
    pop();
  }

  // Hand tracking & gesture evaluation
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
  fill(0, 18);
  rect(0, 0, width, height);

  updateMusicVisuals();
  updateStudioFlowers();

  if (!recording) {
    drawHands(L, R);
  } else {
    drawRecordingCaption();
  }

  updateStudioDOM();
}

function gotHands(results) {
  const vw = video?.elt?.videoWidth || video?.width || width;
  const vh = video?.elt?.videoHeight || video?.height || height;

  hands = (results || []).map((h) => ({
    ...h,
    keypoints: h.keypoints.map((kp) => ({
      ...kp,
      x: (kp.x / vw) * width,
      y: (kp.y / vh) * height,
    })),
  }));
}

// ============================================================
// Full-Screen DOM Architecture (Balanced Vertical Margins)
// ============================================================
function buildAppLayout(canvasElt) {
  const root = document.getElementById("canvas-container");

  // 1. INTRO OVERLAY
  const introLayer = document.createElement("div");
  introLayer.id = "intro-layer";
  introLayer.style.cssText = `
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    pointer-events: none; z-index: 10;
  `;
  introLayer.innerHTML = `
    <div style="
      pointer-events: auto; width: 400px; padding: 34px 36px 32px;
      background: rgba(25, 20, 40, 0.86); backdrop-filter: blur(10px);
      border: 1px solid rgba(255, 232, 150, 0.25); border-radius: 18px;
      box-shadow: 0 20px 50px rgba(0,0,0,0.45); color: #fff; text-align: center;
    ">
      <div style="font-size: 26px; font-weight: 700; letter-spacing: 0.06em; color: #ffe896;">Bloomnote</div>
      <div style="font-size: 13px; color: rgba(255,255,255,0.75); margin-top: 4px; margin-bottom: 24px;">
        Virtual Musical Message Garden
      </div>

      <div style="text-align: left; margin-bottom: 16px;">
        <label style="display: block; font-size: 13px; color: rgba(255,255,255,0.88); margin-bottom: 6px;">Your name:</label>
        <input id="inp-sender" type="text" placeholder="Enter your name" style="
          width: 100%; height: 40px; padding: 0 14px; border-radius: 9px;
          border: 1px solid rgba(255,255,255,0.28); background: rgba(255,255,255,0.1);
          color: #fff; font-size: 15px; outline: none;
        " />
      </div>

      <div style="text-align: left; margin-bottom: 26px;">
        <label style="display: block; font-size: 13px; color: rgba(255,255,255,0.88); margin-bottom: 6px;">Receiver's name:</label>
        <input id="inp-receiver" type="text" placeholder="Enter receiver's name" style="
          width: 100%; height: 40px; padding: 0 14px; border-radius: 9px;
          border: 1px solid rgba(255,255,255,0.28); background: rgba(255,255,255,0.1);
          color: #fff; font-size: 15px; outline: none;
        " />
      </div>

      <button id="btn-start" type="button" style="
        width: 180px; height: 44px; border: none; border-radius: 22px;
        background: #f4c95d; color: #1f1a30; font-size: 15px; font-weight: 600;
        cursor: pointer;
      ">Start Garden</button>
    </div>
  `;
  root.appendChild(introLayer);

  // 2. STUDIO & REVIEW SHELL — balanced top/bottom spacing via justify-content: space-between
  const studioShell = document.createElement("div");
  studioShell.id = "studio-shell";
  studioShell.style.cssText = `
    position: absolute; inset: 0; background: #ffffff; color: #18181b;
    display: none; flex-direction: column; justify-content: space-between;
    padding: 24px 32px; z-index: 20;
  `;

  studioShell.innerHTML = `
    <!-- Top Header Bar -->
    <header style="
      position: relative; display: flex; align-items: center; justify-content: center;
      min-height: 64px; flex-shrink: 0;
    ">
      <!-- Top-Left Pill Buttons -->
      <div style="position: absolute; left: 0; top: 50%; transform: translateY(-50%); display: flex; gap: 10px; align-items: center;">
        <button id="btn-primary-action" type="button" style="
          display: inline-flex; align-items: center; gap: 10px;
          height: 44px; padding: 0 22px; border-radius: 12px;
          border: 1px solid #d4d4d8; background: #ffffff; color: #111827;
          font-size: 16px; font-weight: 600; cursor: pointer;
          box-shadow: 0 1px 3px rgba(0,0,0,0.06);
        ">
          <span id="btn-primary-label">Record</span>
          <span id="btn-primary-icon" style="color: #dc2626; font-size: 14px;">●</span>
        </button>

        <button id="btn-set-switch" type="button" style="
          height: 36px; padding: 0 14px; border-radius: 10px;
          border: 1px solid #e4e4e7; background: #fafafa; color: #3f3f46;
          font-size: 13px; font-weight: 500; cursor: pointer;
        ">♫ Set: ${SET_NAMES[activeSet]} (M)</button>
      </div>

      <!-- Center Title & Subtitle -->
      <div style="text-align: center; max-width: 540px;">
        <h1 style="font-size: 22px; font-weight: 700; letter-spacing: -0.01em; color: #111827;">
          Bloomnote, a Musical Message
        </h1>
        <p id="studio-subtitle" style="font-size: 14px; line-height: 1.45; color: #52525b; margin-top: 4px;">
          Show a number (1–5) with your <strong>left hand</strong> for melody and <strong>right hand</strong> for beats.
          Lower your hands to sing, and press <strong>Record</strong> when ready to send the message to your distant loved ones.
        </p>
      </div>

<!-- Top-Right Status & Home -->
<div style="
  position: absolute; right: 0; top: 50%; transform: translateY(-50%);
  display: flex; align-items: center; gap: 12px;
">
  <div id="header-right-status" style="font-size: 13px; color: #71717a; text-align: right;"></div>
  <button id="btn-home" type="button" style="
    height: 36px; padding: 0 14px; border-radius: 10px;
    border: 1px solid #e4e4e7; background: #fafafa; color: #3f3f46;
    font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap;
  ">← Change names</button>
</div>
    </header>

    <!-- Main 3-Column Stage (Vertically centered & sized proportionally to viewport height) -->
    <main style="
      flex: 1; display: flex; align-items: center; justify-content: center;
      gap: 28px; min-height: 0; padding: 12px 0;
    ">
      <!-- Left Flanking Card -->
      <aside id="panel-left" style="
        width: 235px; background: #18181b; color: #f4f4f5; border-radius: 12px;
        padding: 16px 18px; box-shadow: 0 8px 24px rgba(0,0,0,0.12); flex-shrink: 0;
      "></aside>

      <!-- Center Stage: Scales cleanly to fill vertical space evenly -->
      <div id="center-stage" style="
        position: relative;
        height: min(68vh, 640px);
        width: calc(min(68vh, 640px) * 4 / 3);
        max-width: 58vw;
        border-radius: 14px; overflow: hidden; background: #141417;
        box-shadow: 0 12px 32px rgba(0,0,0,0.14); flex-shrink: 0;
      ">
        <div id="live-canvas-slot" style="width: 100%; height: 100%;"></div>

        <div id="review-slot" style="
          display: none; position: absolute; inset: 0; background: #000;
        ">
          <video id="review-video" playsinline style="width: 100%; height: 100%; object-fit: cover;"></video>
          <button id="btn-center-play" type="button" aria-label="Play or pause video" style="
            position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
            width: 68px; height: 68px; border-radius: 50%;
            border: 2px solid #18181b; background: rgba(255, 255, 255, 0.85);
            color: #18181b; font-size: 24px; cursor: pointer;
            display: flex; align-items: center; justify-content: center;
            box-shadow: 0 8px 24px rgba(0,0,0,0.28);
          ">▶</button>
        </div>
      </div>

      <!-- Right Flanking Card -->
      <aside id="panel-right" style="
        width: 215px; background: #18181b; color: #f4f4f5; border-radius: 12px;
        padding: 16px 18px; box-shadow: 0 8px 24px rgba(0,0,0,0.12); flex-shrink: 0;
      "></aside>
    </main>

    <!-- Bottom Status / Share Action Bar -->
    <footer style="
      text-align: center; flex-shrink: 0; min-height: 44px;
      display: flex; flex-direction: column; justify-content: center;
    ">
      <div id="studio-status-line" style="font-size: 14px; font-weight: 500; color: #27272a;"></div>
      <div id="studio-toast-line" style="font-size: 13px; color: #b45309; min-height: 18px; margin-top: 2px;"></div>

      <div id="review-actions" style="display: none; justify-content: center; gap: 12px; margin-top: 6px;">
        <a id="btn-download" href="#" style="text-decoration: none;">
          <button type="button" style="
            height: 40px; padding: 0 20px; border-radius: 10px; border: none;
            background: #18181b; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
          ">Download Video</button>
        </a>
        <button id="btn-copy-link" type="button" style="
          height: 40px; padding: 0 20px; border-radius: 10px;
          border: 1px solid #d4d4d8; background: #fff; color: #18181b;
          font-size: 14px; font-weight: 600; cursor: pointer;
        ">Copy Link</button>
      </div>
    </footer>
  `;

  root.appendChild(studioShell);

  canvasElt.style.width = "100%";
  canvasElt.style.height = "100%";
  document.getElementById("live-canvas-slot").appendChild(canvasElt);

  ui = {
    introLayer,
    studioShell,
    senderInput: document.getElementById("inp-sender"),
    receiverInput: document.getElementById("inp-receiver"),
    startBtn: document.getElementById("btn-start"),
    primaryBtn: document.getElementById("btn-primary-action"),
    primaryLabel: document.getElementById("btn-primary-label"),
    primaryIcon: document.getElementById("btn-primary-icon"),
    setSwitchBtn: document.getElementById("btn-set-switch"),
    subtitle: document.getElementById("studio-subtitle"),
    rightStatus: document.getElementById("header-right-status"),
    panelLeft: document.getElementById("panel-left"),
    panelRight: document.getElementById("panel-right"),
    liveSlot: document.getElementById("live-canvas-slot"),
    reviewSlot: document.getElementById("review-slot"),
    reviewVideo: document.getElementById("review-video"),
    centerPlayBtn: document.getElementById("btn-center-play"),
    statusLine: document.getElementById("studio-status-line"),
    toastLine: document.getElementById("studio-toast-line"),
    reviewActions: document.getElementById("review-actions"),
    downloadLink: document.getElementById("btn-download"),
    copyBtn: document.getElementById("btn-copy-link"),
    homeBtn: document.getElementById("btn-home"),
  };

  ui.startBtn.addEventListener("click", handleStartGarden);
  ui.setSwitchBtn.addEventListener("click", toggleSet);
  ui.homeBtn.addEventListener("click", goToIntro);

  ui.primaryBtn.addEventListener("click", () => {
    if (appState === "studio") {
      if (!recording) startRecording();
      else stopRecording();
    } else if (appState === "review") {
      ui.reviewVideo.pause();
      setAppState("studio");
    }
  });

  ui.centerPlayBtn.addEventListener("click", () => {
    if (ui.reviewVideo.paused) {
      ui.reviewVideo.play();
      ui.centerPlayBtn.style.opacity = "0";
    } else {
      ui.reviewVideo.pause();
      ui.centerPlayBtn.textContent = "▶";
      ui.centerPlayBtn.style.opacity = "1";
    }
  });

  ui.reviewVideo.addEventListener("click", () => ui.centerPlayBtn.click());
  ui.reviewVideo.addEventListener("ended", () => {
    ui.centerPlayBtn.textContent = "▶";
    ui.centerPlayBtn.style.opacity = "1";
  });

  ui.copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(recordedUrl);
      ui.copyBtn.textContent = "Copied!";
    } catch {
      ui.copyBtn.textContent = "Copy failed";
    }
    setTimeout(() => (ui.copyBtn.textContent = "Copy Link"), 1600);
  });
}

function setAppState(nextState) {
  appState = nextState;
  const root = document.getElementById("canvas-container");
  const canvasElt = document.getElementById("garden-canvas");

  if (nextState === "intro") {
    resizeCanvas(windowWidth, windowHeight);
    canvasElt.style.position = "fixed";
    canvasElt.style.inset = "0";
    canvasElt.style.zIndex = "1";
    root.appendChild(canvasElt);

    ui.introLayer.style.display = "flex";
    ui.studioShell.style.display = "none";
  } else if (nextState === "studio") {
    resizeCanvas(800, 600, true);
    introGarden = [];
    canvasElt.style.position = "static";
    canvasElt.style.width = "100%";
    canvasElt.style.height = "100%";
    ui.liveSlot.appendChild(canvasElt);

    ui.introLayer.style.display = "none";
    ui.studioShell.style.display = "flex";
    ui.liveSlot.style.display = "block";
    ui.reviewSlot.style.display = "none";

    ui.panelLeft.style.visibility = "visible";
    ui.panelRight.style.visibility = "visible";
    ui.setSwitchBtn.style.display = "inline-block";
    ui.subtitle.style.visibility = "visible";
    ui.reviewActions.style.display = "none";

    ui.primaryLabel.textContent = "Record";
    ui.primaryIcon.textContent = recording ? "❚❚" : "●";
    ui.primaryIcon.style.color = "#dc2626";
  } else if (nextState === "review") {
    ui.liveSlot.style.display = "none";
    ui.reviewSlot.style.display = "block";
    ui.centerPlayBtn.textContent = "▶";
    ui.centerPlayBtn.style.opacity = "1";

    ui.panelLeft.style.visibility = "hidden";
    ui.panelRight.style.visibility = "hidden";
    ui.setSwitchBtn.style.display = "none";
    ui.subtitle.style.visibility = "hidden";
    ui.reviewActions.style.display = "flex";

    ui.primaryLabel.textContent = "Go back";
    ui.primaryIcon.textContent = "";
    ui.statusLine.textContent =
      receiverName || senderName
        ? `Message ready for ${receiverName || "your loved one"} from ${senderName || "you"}`
        : "Your musical video message is ready";
  }
}

function goToIntro() {
  if (recording) {
    flash("Stop recording first");
    return;
  }
  ui.reviewVideo.pause();
  stopTrack();
  activeBeat = -1;
  liveFlowers = [];
  num.Left.stable = -1;
  num.Right.stable = -1;

  ui.startBtn.disabled = false;
  ui.startBtn.textContent = "Start Garden";
  setAppState("intro");
}

async function handleStartGarden() {
  senderName = ui.senderInput.value.trim();
  receiverName = ui.receiverInput.value.trim();

  ui.startBtn.disabled = true;
  ui.startBtn.textContent = "Loading music…";

  // Coming back from the intro: everything is already running
  if (video) {
    setAppState("studio");
    return;
  }

  try {
    initAudio();
    await audioCtx.resume();
    await initMic();
    await loadTracks();

    // Ask for a 4:3 feed so it matches your 800x600 canvas
    video = createCapture({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    video.hide();

    // Wait until the camera reports its real resolution
    await new Promise((resolve) => {
      if (video.elt.readyState >= 2) resolve();
      else video.elt.addEventListener("loadeddata", resolve, { once: true });
    });

    // Make the element size match the real resolution
    video.size(video.elt.videoWidth, video.elt.videoHeight);
    console.log("camera:", video.elt.videoWidth, video.elt.videoHeight);

    // Ensure handPose finished loading if user clicked Start immediately

    if (handPose.ready) {
      await handPose.ready;
    }

    handPose.detectStart(video.elt, gotHands);
    if (bodyPose?.ready) await bodyPose.ready;
    bodyPose.detectStart(video.elt, gotBodies);

    setAppState("studio");

    const missing = TRACKS.filter((t) => !t.ready).map((t) => t.midi || t.file);
    if (missing.length) flash("Couldn't load: " + missing.join(", "));
  } catch (e) {
    console.error(e);
    ui.startBtn.disabled = false;
    ui.startBtn.textContent = "Start (retry)";
    alert("Couldn't start camera/audio. Please allow access and try again.");
  }
}

function updateStudioDOM() {
  const list = setTracks();
  const leftActive =
    activeTrack < 0
      ? 0
      : list.includes(activeTrack)
        ? list.indexOf(activeTrack) + 1
        : -1;

  const lItems = [{ n: "0", label: "Fist: stop" }].concat(
    list.map((gi, k) => ({
      n: String(k + 1),
      label: `${TRACKS[gi].name} (${TRACKS[gi].key})${TRACKS[gi].ready === false ? " ✗" : ""}`,
    })),
  );

  ui.panelLeft.innerHTML = `
    <div style="font-size: 11px; color: #a1a1aa; margin-bottom: 8px; letter-spacing: 0.02em;">
      LEFT · ${SET_NAMES[activeSet]} · credit: John Kyle ${liveStr("Left")}
    </div>
    ${lItems
      .map(
        (item, idx) => `
      <div style="
        font-size: 13px; line-height: 1.75;
        color: ${idx === leftActive ? "#fde047" : "#e4e4e7"};
        font-weight: ${idx === leftActive ? "600" : "400"};
      ">
        ${idx === leftActive ? "▶ " : "&nbsp;&nbsp;&nbsp;"}${item.n} &nbsp;${item.label}
      </div>`,
      )
      .join("")}
  `;

  const rItems = [{ n: "0", label: "Fist: stop" }].concat(
    BEATS.map((b, i) => ({ n: String(i + 1), label: b.name })),
  );

  ui.panelRight.innerHTML = `
    <div style="font-size: 11px; color: #a1a1aa; margin-bottom: 8px; letter-spacing: 0.02em;">
      RIGHT · beats ${liveStr("Right")}
    </div>
    ${rItems
      .map(
        (item, idx) => `
      <div style="
        font-size: 13px; line-height: 1.75;
        color: ${idx === activeBeat + 1 ? "#fde047" : "#e4e4e7"};
        font-weight: ${idx === activeBeat + 1 ? "600" : "400"};
      ">
        ${idx === activeBeat + 1 ? "▶ " : "&nbsp;&nbsp;&nbsp;"}${item.n} &nbsp;${item.label}
      </div>`,
      )
      .join("")}
  `;

  if (recording) {
    const sec = floor((millis() - recStart) / 1000);
    ui.rightStatus.innerHTML = `<span style="color:#dc2626; font-weight:700;">● REC ${nf(floor(sec / 60), 2)}:${nf(sec % 60, 2)}</span>`;
  } else {
    ui.rightStatus.innerHTML = micOK
      ? `<span style="color:#16a34a;">● Mic ready</span>`
      : `<span style="color:#dc2626;">No mic detected</span>`;
  }

  if (pending) {
    ui.statusLine.textContent = `♪ ${TRACKS[current.i].name} → ${TRACKS[pending.i].name} at the next bar`;
  } else if (activeTrack >= 0) {
    const t = TRACKS[activeTrack];
    ui.statusLine.textContent = `♪ ${t.name} · ${t.key} · lower your hands and sing!`;
  } else {
    ui.statusLine.textContent =
      "Show a number (1–5) with your left hand to start a loop";
  }

  ui.toastLine.textContent = millis() < toastUntil ? toastText : "";
}

// ============================================================
// Hand Logic
// ============================================================
function assignHands() {
  let L = null,
    R = null;
  const hs = hands.filter((h) => h.keypoints && h.keypoints.length === 21);

  if (hs.length >= 2) {
    const s = [...hs].sort((a, b) => a.keypoints[0].x - b.keypoints[0].x);
    L = s[0];
    R = s[1];
  } else if (hs.length === 1) {
    if (hs[0].keypoints[0].x < width / 2) L = hs[0];
    else R = hs[0];
  }
  if (swapHands) [L, R] = [R, L];
  return { L, R };
}

function isExtended(hand, f) {
  const k = hand.keypoints;
  if (f.name === "Thumb") {
    const p = k[17];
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

  if (count === 0 && hand.keypoints[0].y > height * 0.82) {
    st.frames = 0;
    return;
  }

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
  if (ui.setSwitchBtn) {
    ui.setSwitchBtn.textContent = `♫ Set: ${SET_NAMES[activeSet]} (M)`;
  }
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
  rebloomFlowers();
}

function liveStr(side) {
  return num[side].live >= 0 ? num[side].live : "–";
}

function flash(text) {
  toastText = text;
  toastUntil = millis() + 4000;
}

// ============================================================
// Audio Engine (MIDI + Audio Loops + Drums)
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
    src.connect(recDest);
    micOK = true;
  } catch (e) {
    console.warn("No microphone:", e);
    micOK = false;
  }
}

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

function playTrack(i, force = false) {
  const tr = TRACKS[i];
  if (!audioCtx || !tr) return;
  if (!tr.ready) {
    flash(tr.name + ": file not loaded");
    return;
  }
  if (pending && pending.i === i) return;
  if (!force && activeTrack === i && !pending) return;

  if (
    !force &&
    midiPlay &&
    current &&
    tr.midiData &&
    Math.abs(midiPlay.tr.bpm - tr.bpm) < 0.5
  ) {
    if (current.i === i) return cancelPending();
    const spb = 60 / midiPlay.tr.bpm;
    const now = audioCtx.currentTime + 0.2;
    const bars = Math.max(1, Math.ceil((now - midiPlay.t0) / (4 * spb)));
    const at = midiPlay.t0 + bars * 4 * spb;
    pending = { i, at };
    midiPlay.endTime = at;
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
  stopTrack(t0);
  const g = audioCtx.createGain();
  g.connect(master);

  if (tr.midiData) {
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
    g.gain.linearRampToValueAtTime(1, t0 + 0.2);
    src.connect(g);
    src.start(t0, src.loopStart);
    current = { src, g, t0, i };
  }
  activeTrack = i;
  moodTarget = tr.mood === "minor" ? 1 : 0;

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
    gp.linearRampToValueAtTime(0, when + 0.25);
    if (current.src) current.src.stop(when + 0.3);
    current = null;
  }
  midiPlay = null;
  activeTrack = -1;
}

function trackPos() {
  if (!current || !current.src) return null;
  const tr = TRACKS[current.i];
  const start = tr.loopStart || 0;
  const end = tr.loopEnd || tr.buffer.duration;
  const elapsed = Math.max(0, audioCtx.currentTime - current.t0);
  return start + (elapsed % (end - start));
}

function markLoop(which) {
  if (!current || !current.src) return;
  const tr = TRACKS[current.i];
  const p = trackPos();
  if (which === "start") tr.loopStart = +p.toFixed(2);
  else if (p > (tr.loopStart || 0) + 0.5) tr.loopEnd = +p.toFixed(2);
  else return flash("Loop end must come after the start");
  flash(`${tr.name}: loopStart: ${tr.loopStart}, loopEnd: ${tr.loopEnd}`);
  playTrack(current.i, true);
}

const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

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
  u16();
  const ntracks = u16();
  const div = u16();
  p += hlen - 6;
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
      if (st < 0x80) st = run;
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
        if (ch === 9) continue;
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
  notes.sort((x, y) => x.t - y.t);
  const offset = Math.floor(notes[0].t / 4) * 4;
  notes.forEach((n) => (n.t -= offset));
  const last = Math.max(...notes.map((n) => n.t + n.dur));
  return {
    notes,
    beats: Math.max(4, Math.ceil(last / 4 - 0.001) * 4),
    bpm: usPerBeat ? 60e6 / usPerBeat : DEFAULT_BPM,
  };
}

function scheduleMidi() {
  if (!midiPlay) return;
  const m = midiPlay;
  const data = m.tr.midiData;
  const spb = 60 / m.tr.bpm;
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

function pianoNote(midi, t, dur, vel, dest) {
  const f = midiToFreq(midi);
  const peak = 0.12 + 0.3 * vel;
  const hold = Math.max(dur, 0.15);
  const g = audioCtx.createGain();
  const lp = audioCtx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = Math.min(6000, f * 4.5);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.015);
  g.gain.setTargetAtTime(peak * 0.35, t + 0.02, 0.35);
  g.gain.setTargetAtTime(0.0001, t + hold, 0.14);
  [
    ["triangle", 1, 1],
    ["sine", 2, 0.25],
    ["sine", 3, 0.06],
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
  const stepDur = 60 / bpm / 2;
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

function updateMusicVisuals() {
  const playing = activeTrack >= 0 || activeBeat >= 0;
  if (appState === "intro") {
    bloom = 0.72;
  } else if (playing) {
    bloom = min(1, bloom + 0.004);
  } else {
    bloom = max(0.32, bloom - 0.0015);
  }
  moodT += (moodTarget - moodT) * 0.05;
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

function drawFlowerSet(list, isIntro) {
  const cf = isIntro ? 1 : clapFactor();
  list.forEach((fl) => {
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
// Botanical Flowers & Canvas Drawing
// ============================================================
function updateMusicVisuals() {
  level += (measureLevel() - level) * 0.3;
  pulse = max(pulse * 0.9, min(1, level * 2.5));
}

function windowResized() {
  if (appState === "intro") resizeCanvas(windowWidth, windowHeight);
}

function drawHands(L, R) {
  [
    [L, color(80, 255, 120), "Left"],
    [R, color(255, 100, 100), "Right"],
  ].forEach(([h, c, side]) => {
    if (!h) return;
    noStroke();
    fill(red(c), green(c), blue(c), 150);
    h.keypoints.forEach((k) => circle(k.x, k.y, 7));

    const holdProgress = constrain(num[side].frames / STABLE_FRAMES, 0, 1);
    FINGERS.forEach((f, i) => {
      if (extendedNow[side][i] && holdProgress > 0 && holdProgress < 1) {
        const t = h.keypoints[f.tip];
        noFill();
        stroke(255, 230, 100);
        strokeWeight(3);
        arc(t.x, t.y, 32, 32, -HALF_PI, -HALF_PI + TWO_PI * holdProgress);
      }
    });
  });
}

function drawRecordingCaption() {
  noStroke();
  textAlign(CENTER, CENTER);
  fill(0, 115);
  rect(width / 2 - 210, height - 56, 420, 36, 18);
  fill(255);
  textSize(16);
  const line =
    receiverName || senderName
      ? `For ${receiverName || "you"}, with love from ${senderName || "me"}`
      : "A musical message";
  text(line, width / 2, height - 38);
}

// ============================================================
// Recording & Review Transition
// ============================================================
function startRecording() {
  const canvasEl = document.getElementById("garden-canvas");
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
  recorder.onstop = handleRecordingFinished;
  recorder.start();

  recording = true;
  recStart = millis();
  bloom = 0.35;

  ui.primaryLabel.textContent = "Record";
  ui.primaryIcon.textContent = "❚❚";
  ui.primaryBtn.style.borderColor = "#fca5a5";
  ui.primaryBtn.style.background = "#fef2f2";
}

function stopRecording() {
  if (recorder && recorder.state !== "inactive") recorder.stop();
  recording = false;
  ui.primaryBtn.style.borderColor = "#d4d4d8";
  ui.primaryBtn.style.background = "#ffffff";
}

function handleRecordingFinished() {
  const type = recorder.mimeType || "video/webm";
  const blob = new Blob(chunks, { type });
  if (recordedUrl) URL.revokeObjectURL(recordedUrl);
  recordedUrl = URL.createObjectURL(blob);
  recordedExt = type.includes("mp4") ? "mp4" : "webm";

  ui.reviewVideo.src = recordedUrl;
  ui.downloadLink.href = recordedUrl;
  ui.downloadLink.download = `message-for-${receiverName || "you"}.${recordedExt}`;

  setAppState("review");
}

// ============================================================
// Keyboard Shortcuts
// ============================================================
function keyPressed() {
  if (document.activeElement && document.activeElement.tagName === "INPUT")
    return;
  if (appState !== "studio") return;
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
