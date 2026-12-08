// IAT 806 · Lab 10
// ------------------------------------------------------------
// Two new behaviours:
//   1. STATES (Sleeping) → wandering creatures randomly fall asleep,
//      stop moving, and wake up when the target gets very close.
//   2. TARGET (Thunder)  → pressing 't' flashes the screen, scares every
//      creature into fleeing at once, and turns all of them black.
// ------------------------------------------------------------

// Idea 1 (Add a state): Added "sleeping" to STATES so wandering creatures can
// randomly fall asleep, stop moving, turn grey with a closed eye, and wake up
// when the target gets very close.
const STATES = {
  wandering: "wandering",
  chasing: "chasing",
  fleeing: "fleeing",
  sleeping: "sleeping",
};

let creatures = [];
let enemy;
let thunderFlash = 0; // frames left for the lightning flash effect

function setup() {
  let canvas = createCanvas(600, 400);
  canvas.parent("sketch-holder"); // put the canvas inside <div id="sketch-holder">

  enemy = new Ball();
  for (let i = 0; i < 20; i++) {
    creatures.push(
      new Creature(random(width), random(height), randomPersonality()),
    );
  }
}

function draw() {
  // Flash white briefly when thunder strikes, otherwise normal grey background
  if (thunderFlash > 0) {
    background(255, 255, 220);
    thunderFlash--;
  } else {
    background(240);
  }

  let target = { x: mouseX, y: mouseY }; // the mouse

  for (let c of creatures) {
    c.update(target);
    c.show(target);
  }

  noStroke();
  fill(0);
  textSize(12);
  text(
    "move mouse near them · click to scare nearby · press 't' for thunder",
    10,
    20,
  );
}

function mousePressed() {
  for (let c of creatures) {
    if (dist(c.x, c.y, mouseX, mouseY) < 150) {
      c.state = STATES.fleeing;
      c.thunderTimer = 0;
    }
  }
}

// Idea 2 (React to something else): Pressing 't' triggers thunder, flashing
// the sky, forcing every creature to flee, and turning all of them black
// for 60 frames (~1 second).
function keyPressed() {
  if (key === "t" || key === "T") {
    thunderFlash = 8;
    for (let c of creatures) {
      c.state = STATES.fleeing;
      c.thunderTimer = 60;
    }
  }
}

class Creature {
  constructor(x, y, personality) {
    this.x = x;
    this.y = y;
    this.personality = personality; // a Brave, a Timid, ... from personalities.js
    this.state = STATES.wandering;
    this.thunderTimer = 0;
  }

  update(target) {
    let d = dist(this.x, this.y, target.x, target.y);

    if (this.thunderTimer > 0) {
      this.thunderTimer--;
    }

    switch (this.state) {
      case STATES.wandering:
        this.wander();
        if (d < 100) {
          this.state = STATES.chasing;
        } else if (random() < 0.005) {
          this.state = STATES.sleeping;
        }
        break;

      case STATES.chasing:
        this.personality.chase(this, target); // ask the personality
        if (d > 150) {
          this.state = STATES.wandering;
        }
        break;

      case STATES.fleeing:
        this.personality.flee(this, target); // ask the personality
        if (this.thunderTimer === 0 && d > 200) {
          this.state = STATES.wandering;
        }
        break;

      case STATES.sleeping:
        this.sleep();
        if (d < 70) {
          this.state = STATES.wandering;
        }
        break;
    }

    // stay on the canvas
    this.x = constrain(this.x, 15, width - 15);
    this.y = constrain(this.y, 15, height - 15);
  }

  // jitter around
  wander() {
    this.x += random(-2, 2);
    this.y += random(-2, 2);
  }

  // sleep (stays still at current x, y)
  sleep() {
    // no movement while asleep
  }

  show(target) {
    stroke(0);
    strokeWeight(1);
    if (this.thunderTimer > 0) {
      fill(30); // look black/charred during thunder
    } else if (this.state === STATES.fleeing) {
      fill(255, 90, 90);
    } else if (this.state === STATES.sleeping) {
      fill(180);
    } else {
      fill(this.personality.color);
    }
    circle(this.x, this.y, 30);

    if (this.state === STATES.sleeping) {
      stroke(0);
      strokeWeight(2);
      line(this.x - 6, this.y, this.x + 6, this.y);
    } else {
      let angle = atan2(target.y - this.y, target.x - this.x);
      fill(255);
      circle(this.x + cos(angle) * 6, this.y + sin(angle) * 6, 12);
      fill(0);
      circle(this.x + cos(angle) * 8, this.y + sin(angle) * 8, 5);
    }
  }
}

// a red ball that jitters around on its own
class Ball {
  constructor() {
    this.x = width / 2;
    this.y = height / 2;
  }

  move() {
    this.x += random(-5, 5);
    this.y += random(-5, 5);
    this.x = constrain(this.x, 0, width);
    this.y = constrain(this.y, 0, height);
  }

  show() {
    noStroke();
    fill("red");
    circle(this.x, this.y, 25);
  }
}
