// ============================================================
// Image flowers: major/ and minor/, 10 bloom frames each
// ============================================================
const FLOWER_TYPES = {
  major: ["o", "pi", "r", "y"],
  minor: ["b", "g", "p", "s"],
};

const BLOOM_MS = 3000; // bud -> fully open
const HOLD_MS = 800; // stays open
const FADE_MS = 2200; // fades away
const LIFE_MS = BLOOM_MS + HOLD_MS + FADE_MS;

const SPAWN_MS = 600; // a new flower this often while a melody plays
const MAX_LIVE = 22; // at most this many flowers in the studio
const SIZE_MIN = 0.1; // flower width as a fraction of canvas height
const SIZE_MAX = 0.15; // (600px canvas -> about 60-90px)
const INTRO_COUNT = 18;

const flowerImgs = { major: [], minor: [] };
let flowersReady = false;
let liveFlowers = [];
let introGarden = [];
let introCount = 0;
let lastSpawn = 0;

// ---------- Loading ----------
function trimBox(img) {
  img.loadPixels();
  const w = img.width,
    h = img.height,
    p = img.pixels;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (p[(y * w + x) * 4 + 3] > 20) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

async function loadFlowerImages() {
  const load = (path) =>
    new Promise((resolve, reject) =>
      loadImage(path, resolve, () =>
        reject(new Error("Missing image: " + path)),
      ),
    );

  for (const mood in FLOWER_TYPES) {
    flowerImgs[mood] = await Promise.all(
      FLOWER_TYPES[mood].map((prefix) =>
        Promise.all(
          Array.from({ length: 10 }, (_, i) =>
            load(`${mood}/${prefix}${i + 1}.png`),
          ),
        ),
      ),
    );
  }
  for (const mood in flowerImgs)
    flowerImgs[mood].forEach((frames) =>
      frames.forEach((img) => (img.box = trimBox(img))),
    );
  flowersReady = true;
}

// ---------- Body detection (so flowers bloom around you, not on you) ----------
let bodyPose = null;
let bodySegs = [];
let bodyHead = null;

function initBodyPose() {
  bodyPose = ml5.bodyPose("MoveNet", { flipped: true });
  return bodyPose;
}

function gotBodies(results) {
  const pose = results && results[0];
  if (!pose) {
    bodySegs = [];
    bodyHead = null;
    return;
  }
  const vw = video?.elt?.videoWidth || width;
  const vh = video?.elt?.videoHeight || height;
  const pt = (name) => {
    const k = pose.keypoints.find((k) => k.name === name);
    return k && k.confidence > 0.25
      ? { x: (k.x / vw) * width, y: (k.y / vh) * height }
      : null;
  };
  const mid = (a, b) =>
    a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;

  const ls = pt("left_shoulder"),
    rs = pt("right_shoulder");
  const lh = pt("left_hip"),
    rh = pt("right_hip");
  const nose = pt("nose");
  const sw = ls && rs ? dist(ls.x, ls.y, rs.x, rs.y) : 160; // shoulder width

  const neck = mid(ls, rs);
  // webcams often cut off the hips: then the torso runs to the bottom edge
  const hip = mid(lh, rh) || (neck ? { x: neck.x, y: height + 100 } : null);

  const segs = [];
  const add = (a, b, r) => a && b && segs.push({ a, b, r });
  add(ls, rs, sw * 0.3);
  add(neck, hip, sw * 0.6);
  add(ls, pt("left_elbow"), sw * 0.25);
  add(pt("left_elbow"), pt("left_wrist"), sw * 0.25);
  add(rs, pt("right_elbow"), sw * 0.25);
  add(pt("right_elbow"), pt("right_wrist"), sw * 0.25);

  bodySegs = segs;
  bodyHead = nose ? { x: nose.x, y: nose.y, r: max(45, sw * 0.55) } : null;
}

function distToSeg(px, py, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? constrain(((px - a.x) * dx + (py - a.y) * dy) / l2, 0, 1) : 0;
  return dist(px, py, a.x + t * dx, a.y + t * dy);
}

function insideBody(x, y, margin) {
  if (bodyHead && dist(x, y, bodyHead.x, bodyHead.y) < bodyHead.r + margin)
    return true;
  return bodySegs.some((s) => distToSeg(x, y, s.a, s.b) < s.r + margin);
}

// ---------- Drawing ----------
// age is in ms since the flower started blooming; sizePx = width when fully open
function drawImageFlower(frames, x, y, sizePx, age) {
  if (age < 0 || age >= LIFE_MS) return;

  const pos = constrain(age / BLOOM_MS, 0, 1) * 9;
  const i = floor(pos);
  const mix = pos - i;
  const alpha = constrain((LIFE_MS - age) / FADE_MS, 0, 1);

  const fb = frames[9].box;
  const s = (sizePx / max(fb.w, fb.h, 1)) * (1 + pulse * 0.08);

  const ctx = drawingContext;
  ctx.save();
  const put = (img, a) => {
    const b = img.box;
    ctx.globalAlpha = a;
    image(
      img,
      x - (b.w * s) / 2,
      y - (b.h * s) / 2,
      b.w * s,
      b.h * s,
      b.x,
      b.y,
      b.w,
      b.h,
    );
  };
  put(frames[i], alpha);
  if (i < 9) put(frames[i + 1], alpha * mix);
  ctx.restore();
}

// Finds a free spot: not on the body, not on the intro card, not on other flowers
function pickSpot(sizePx, others, opts) {
  const half = sizePx / 2;
  for (let t = 0; t < 40; t++) {
    const x = random(half, width - half);
    const y = random(half, height - half);
    if (opts.body && insideBody(x, y, half * 0.8)) continue;
    if (
      opts.card &&
      abs(x - width / 2) < 230 + half &&
      abs(y - height / 2) < 215 + half
    )
      continue;
    if (
      others.some(
        (o) =>
          dist(x, y, o.fx * width, o.fy * height) <
          (sizePx + o.size * height) * 0.5,
      )
    )
      continue;
    return { fx: x / width, fy: y / height };
  }
  return null;
}

// ---------- Studio ----------
function updateStudioFlowers() {
  if (!flowersReady) return;
  const now = millis();
  const mood = current ? TRACKS[current.i].mood : null; // null = no music

  if (mood && now - lastSpawn > SPAWN_MS && liveFlowers.length < MAX_LIVE) {
    lastSpawn = now;
    const size = random(SIZE_MIN, SIZE_MAX);
    const spot = pickSpot(size * height, liveFlowers, { body: true });
    if (spot) {
      liveFlowers.push({
        frames: random(flowerImgs[mood]),
        ...spot,
        size,
        born: now,
      });
    }
  }

  liveFlowers = liveFlowers.filter((f) => now - f.born < LIFE_MS);
  liveFlowers.forEach((f) =>
    drawImageFlower(
      f.frames,
      f.fx * width,
      f.fy * height,
      f.size * height,
      now - f.born,
    ),
  );
}

// Clap: flowers on screen close to buds and bloom again
function rebloomFlowers() {
  liveFlowers.forEach((f) => (f.born = millis()));
}

// ---------- Intro: flowers all over, each blooming at its own time ----------
function newIntroFlower(delayMax, others) {
  const all = [...flowerImgs.major, ...flowerImgs.minor];
  const size = random(SIZE_MIN, SIZE_MAX);
  const spot = pickSpot(size * height, others, { card: true }) || {
    fx: random(0.05, 0.95),
    fy: random(0.05, 0.95),
  };
  return {
    frames: all[introCount++ % all.length], // cycles through all 8 flower types
    ...spot,
    size,
    born: millis() + random(0, delayMax),
  };
}

function drawIntroGarden() {
  if (!flowersReady) return;
  if (!introGarden.length) {
    for (let i = 0; i < INTRO_COUNT; i++)
      introGarden.push(newIntroFlower(7000, introGarden));
  }
  const now = millis();
  for (let i = 0; i < introGarden.length; i++) {
    let f = introGarden[i];
    if (now - f.born >= LIFE_MS) {
      // finished: grows again somewhere else
      f = introGarden[i] = newIntroFlower(
        1500,
        introGarden.filter((o) => o !== f),
      );
    }
    drawImageFlower(
      f.frames,
      f.fx * width,
      f.fy * height,
      f.size * height,
      now - f.born,
    );
  }
}
// // ============================================================
// // Image flowers: major/ and minor/, 10 bloom frames each
// // ============================================================
// const FLOWER_TYPES = {
//   major: ["o", "pi", "r", "y"],
//   minor: ["b", "g", "p", "s"],
// };

// const BLOOM_MS = 3000; // bud -> fully open
// const HOLD_MS = 800; // stays open
// const FADE_MS = 2200; // fades away
// const SPAWN_MS = 450; // new flower while a melody plays
// const LIFE_MS = BLOOM_MS + HOLD_MS + FADE_MS;

// const flowerImgs = { major: [], minor: [] };
// let liveFlowers = [];
// let introGarden = [];
// let introStart = 0;
// let lastSpawn = 0;
// let spawnLeft = true;

// // Finds the visible (non-transparent) area of an image
// function trimBox(img) {
//   img.loadPixels();
//   const w = img.width,
//     h = img.height,
//     p = img.pixels;
//   let x0 = w,
//     y0 = h,
//     x1 = -1,
//     y1 = -1;
//   for (let y = 0; y < h; y++) {
//     for (let x = 0; x < w; x++) {
//       if (p[(y * w + x) * 4 + 3] > 20) {
//         if (x < x0) x0 = x;
//         if (x > x1) x1 = x;
//         if (y < y0) y0 = y;
//         if (y > y1) y1 = y;
//       }
//     }
//   }
//   if (x1 < 0) return { x: 0, y: 0, w, h };
//   return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
// }

// // Await this in setup(). Callbacks work in both p5.js 1.x and 2.x.
// async function loadFlowerImages() {
//   const load = (path) =>
//     new Promise((resolve, reject) =>
//       loadImage(path, resolve, () =>
//         reject(new Error("Missing image: " + path)),
//       ),
//     );

//   for (const mood in FLOWER_TYPES) {
//     flowerImgs[mood] = await Promise.all(
//       FLOWER_TYPES[mood].map((prefix) =>
//         Promise.all(
//           Array.from({ length: 10 }, (_, i) =>
//             load(`${mood}/${prefix}${i + 1}.png`),
//           ),
//         ),
//       ),
//     );
//   }

//   for (const mood in flowerImgs)
//     flowerImgs[mood].forEach((frames) =>
//       frames.forEach((img) => (img.box = trimBox(img))),
//     );

//   flowersReady = true;
// }

// // age is in milliseconds since the flower started blooming
// function drawImageFlower(frames, x, y, size, age) {
//   if (age < 0 || age >= LIFE_MS) return;

//   const pos = constrain(age / BLOOM_MS, 0, 1) * 9;
//   const i = floor(pos);
//   const mix = pos - i;
//   const alpha = constrain((LIFE_MS - age) / FADE_MS, 0, 1);

//   // One scale for all frames; the open flower is `size` px wide
//   const fb = frames[9].box;
//   const s = (size / max(fb.w, fb.h, 1)) * (1 + pulse * 0.08);

//   const ctx = drawingContext;
//   ctx.save();
//   const put = (img, a) => {
//     const b = img.box;
//     ctx.globalAlpha = a;
//     // the visible area of every frame is centred on (x, y)
//     image(
//       img,
//       x - (b.w * s) / 2,
//       y - (b.h * s) / 2,
//       b.w * s,
//       b.h * s,
//       b.x,
//       b.y,
//       b.w,
//       b.h,
//     );
//   };
//   put(frames[i], alpha);
//   if (i < 9) put(frames[i + 1], alpha * mix);
//   ctx.restore();
// }

// // ---------- Studio ----------
// function updateStudioFlowers() {
//   if (!flowersReady) return;
//   const now = millis();
//   // "current" is the melody that is sounding; it is null when stopped
//   const mood = current ? TRACKS[current.i].mood : null;

//   if (mood && now - lastSpawn > SPAWN_MS) {
//     lastSpawn = now;
//     spawnLeft = !spawnLeft;
//     liveFlowers.push({
//       frames: random(flowerImgs[mood]),
//       x: width * (spawnLeft ? random(0.05, 0.24) : random(0.76, 0.95)),
//       y: height * random(0.18, 0.9),
//       size: random(45, 120),
//       born: now,
//     });
//   }

//   liveFlowers = liveFlowers.filter((f) => now - f.born < LIFE_MS);
//   liveFlowers.forEach((f) =>
//     drawImageFlower(f.frames, f.x, f.y, f.size, now - f.born),
//   );
// }

// // Clap: flowers on screen close to buds and bloom again
// function rebloomFlowers() {
//   liveFlowers.forEach((f) => (f.born = millis()));
// }

// // ---------- Intro: all 8 flower types bloom together ----------
// function makeIntroGarden() {
//   const all = [...flowerImgs.major, ...flowerImgs.minor];
//   introGarden = [];
//   for (let i = 0; i < 16; i++) {
//     const left = i % 2 === 0;
//     const slot = floor(i / 2); // 0..7 on each side
//     const col = slot % 2;
//     const row = floor(slot / 2);
//     const fx = 0.06 + col * 0.13 + random(-0.025, 0.025);
//     introGarden.push({
//       frames: all[(slot + (left ? 0 : 4)) % 8],
//       fx: left ? fx : 1 - fx,
//       fy: 0.2 + row * 0.2 + random(-0.03, 0.03),
//       size: random(70, 160),
//     });
//   }
//   introStart = millis();
// }

// function drawIntroGarden() {
//   if (!flowersReady) return;
//   if (!introGarden.length) makeIntroGarden();
//   if (millis() - introStart >= LIFE_MS) introStart = millis();
//   const age = millis() - introStart;
//   introGarden.forEach((f) =>
//     drawImageFlower(f.frames, f.fx * width, f.fy * height, f.size, age),
//   );
// }
