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
const SPAWN_MS = 450; // new flower while a melody plays
const LIFE_MS = BLOOM_MS + HOLD_MS + FADE_MS;

const flowerImgs = { major: [], minor: [] };
let liveFlowers = [];
let introGarden = [];
let introStart = 0;
let lastSpawn = 0;
let spawnLeft = true;

// Load flower images
async function loadFlowerImages() {
  for (const mood in FLOWER_TYPES) {
    flowerImgs[mood] = await Promise.all(
      FLOWER_TYPES[mood].map((prefix) =>
        Promise.all(
          Array.from({ length: 10 }, (_, i) =>
            loadImage(`${mood}/${prefix}${i + 1}.png`),
          ),
        ),
      ),
    );
  }
}

// age is in milliseconds since the flower started blooming
function drawImageFlower(frames, x, y, size, age) {
  if (age < 0 || age >= LIFE_MS) return;

  const pos = constrain(age / BLOOM_MS, 0, 1) * 9;
  const i = floor(pos);
  const mix = pos - i;
  const alpha = constrain((LIFE_MS - age) / FADE_MS, 0, 1);

  // One scale for all 10 frames, so buds stay smaller than open flowers
  const full = frames[9];
  const s = (size / max(full.width, full.height, 1)) * (1 + pulse * 0.08);

  const ctx = drawingContext;
  ctx.save();
  const put = (img, a) => {
    ctx.globalAlpha = a;
    // anchored at the bottom, so the flower opens upward from its base
    image(
      img,
      x - (img.width * s) / 2,
      y - img.height * s,
      img.width * s,
      img.height * s,
    );
  };
  put(frames[i], alpha);
  if (i < 9) put(frames[i + 1], alpha * mix);
  ctx.restore();
}

// ---------- Studio ----------
function updateStudioFlowers() {
  const now = millis();
  // "current" is the melody that is sounding; it is null when stopped
  const mood = current ? TRACKS[current.i].mood : null;

  if (mood && now - lastSpawn > SPAWN_MS) {
    lastSpawn = now;
    spawnLeft = !spawnLeft;
    liveFlowers.push({
      frames: random(flowerImgs[mood]),
      x: width * (spawnLeft ? random(0.05, 0.24) : random(0.76, 0.95)),
      y: height * random(0.2, 0.98),
      size: random(45, 120),
      born: now,
    });
  }

  liveFlowers = liveFlowers.filter((f) => now - f.born < LIFE_MS);
  liveFlowers.forEach((f) =>
    drawImageFlower(f.frames, f.x, f.y, f.size, now - f.born),
  );
}

// Clap: flowers on screen close to buds and bloom again
function rebloomFlowers() {
  liveFlowers.forEach((f) => (f.born = millis()));
}

// ---------- Intro: all 8 flower types bloom together ----------
function makeIntroGarden() {
  const all = [...flowerImgs.major, ...flowerImgs.minor];
  introGarden = [];
  for (let i = 0; i < 16; i++) {
    const left = i % 2 === 0;
    const slot = floor(i / 2); // 0..7 on each side
    const col = slot % 2;
    const row = floor(slot / 2);
    const fx = 0.06 + col * 0.13 + random(-0.025, 0.025);
    introGarden.push({
      frames: all[(slot + (left ? 0 : 4)) % 8],
      fx: left ? fx : 1 - fx,
      fy: 0.23 + row * 0.235 + random(-0.04, 0.04),
      size: random(70, 160),
    });
  }
  introStart = millis();
}

function drawIntroGarden() {
  if (!introGarden.length) makeIntroGarden();
  if (millis() - introStart >= LIFE_MS) introStart = millis();
  const age = millis() - introStart;
  introGarden.forEach((f) =>
    drawImageFlower(f.frames, f.fx * width, f.fy * height, f.size, age),
  );
}
