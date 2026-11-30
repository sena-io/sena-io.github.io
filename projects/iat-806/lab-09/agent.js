let frames = [];
let bgImg;
let numFrames = 6;
let speed = 10;

document.querySelector("#send").addEventListener("click", async () => {
  // const key = document.querySelector("#key").value.trim();
  const food = document.querySelector("#food").value;
  const output = document.querySelector("#output");

  const prompt = `The person says they ate: "${food}".
Estimate roughly how many total calories they consumed.
Reply with ONLY a JSON object, no other text, like this:
{"calories": 1200}`;

  let chat_output = await chat(prompt, key);

  let calories = NaN;
  const jsonMatch = chat_output.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      calories = Number(JSON.parse(jsonMatch[0]).calories);
    } catch (e) {
      console.error("Could not parse:", chat_output);
    }
  }

  if (!isNaN(calories) && calories > 0) {
    // 0 = light meal (salad), 1 = heavy meal (burger and fries)
    let t = constrain(map(calories, 300, 1500, 0, 1), 0, 1);
    t = Math.pow(t, 0.7); // curve: heavier meals ramp up faster

    // Salad: a leisurely 60 min. Heavy meal: a frantic 8 min sprint.
    const minutes = Math.round(lerp(60, 8, t));

    // Salad: very slow animation. Heavy meal: very fast.
    speed = lerp(30, 1.5, t);

    output.textContent += `\nYou ate about ${calories} calories. You have to run 5km in ${minutes} minutes to burn them!`;
  } else {
    output.textContent += "\nSorry, I couldn't work that out. Try again!";
    console.log("Raw reply:", chat_output);
  }
});

async function setup() {
  createCanvas(610, 400);
  bgImg = await loadImage("background/background.png");

  for (let i = 0; i < numFrames; i++) {
    frames.push(await loadImage(`character/runner_${i}.png`));
  }
}

function draw() {
  background(bgImg);
  let slowFrame = floor(frameCount / speed);
  let index = slowFrame % frames.length;

  if (frames[index]) {
    image(frames[index], 200, 155, 200, 200);
  }
}
