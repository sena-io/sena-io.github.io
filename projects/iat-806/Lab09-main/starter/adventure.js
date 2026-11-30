// adventure.js
// Example 3: the model remembers.
// A model forgets everything between calls. So we keep the whole story in a variable,
// and send all of it every time.

//Creating an opening sentence
let story =
  "You wake up in a small boat. It's night. Music is coming from under the water.";
// Finds the box on the webpage named "output" and puts it in the opening sentence on the screen
// querySelector helps finds "id" in the html and brings something attached to it.
document.querySelector("#output").textContent = story;

// If a user "click"s "send" button, do below
document.querySelector("#send").addEventListener("click", async () => {
  // get what users typed into the "action" text box
  const action = document.querySelector("#action").value;
  const output = document.querySelector("#output");

  // telling AI what to do
  const prompt = `
  You are the narrator of a strange text adventure.
  Here is the story so far:
  ${story}
  The player does this:
  ${action}
  Write what happens next in two or three sentences. Only write the story.
  `;

  // Ask AI to wait, and until the prompt is ready show "Thinking..."
  output.textContent = story + "\n\nThinking...";
  // Ai's response = "next"
  let next = await chat(prompt);

  // Add the player's move and the answer to the story, so the model gets them next time.
  story = story + "\n\n> " + action + "\n\n" + next;
  output.textContent = story;
  document.querySelector("#action").value = "";
});
