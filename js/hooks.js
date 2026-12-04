// =====================================================================
// hooks.js: YOUR file. The app calls these, so you can change behaviour
// here without touching app.js. See DOCS.md, "Hooks".
// =====================================================================

// ---------- One button for the whole show (top of the page) ----------
// Use this for anything that should act on everyone at once.
export const toolbarButton = {
  show: true,
  label: "Custom",
};

// Called when the top button is clicked.
//   show:     the loaded show (show.json + your overrides)
//   people:   show.people, every person (id, name, role, cast, timeline, facts...)
//   rerender: call this after you change something so the page redraws
export async function onToolbarButton({ show, people, rerender }) {
  console.log("Toolbar button clicked:", show.id, people.length, "people");
  // Your code here.
}

// ---------- A button on each person card ----------
export const customButton = {
  show: false,   // set to true to show it on every card
  label: "Custom",
};

export async function onCustomButton({ person, show, card, avatar }) {
  console.log("Card button clicked for", person.id);
}

// ---------- Avatar ----------
// Returns the HTML that goes INSIDE every avatar circle (.av) on cards and lists.
// Runs on every redraw for every person, so look things up from something
// you've already loaded (for example a Map keyed by person.id) rather than
// fetching here. Default: initials. Must return a string.
export function avatarContent(person, initials) {
  return initials;
}

// ---------- After every redraw ----------
export function afterRender({ show, state }) {}
