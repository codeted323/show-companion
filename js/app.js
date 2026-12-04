// =====================================================================
// app.js: routing, state, and every view. Plain JavaScript, no framework.
//
// Address bar:  site/          -> home page (list of shows)
//               site/#silo     -> that show
// Flow:  openShow() -> state -> render() -> renderNow/People/Map/...
// Every render function READS state and REWRITES its part of the page.
// To change what's on screen: change state, call render(). See DOCS.md.
// =====================================================================
import { toKey, posKey, parts, tagLabel, fmt, parseTime } from "./time.js";
import { esc, initials, store } from "./util.js";
import { loadShow, loadShowList, loadSite } from "./data.js";
import { createMap } from "./map.js";
import * as caseboard from "./views/caseboard.js";
import * as columns from "./views/columns.js";
import * as flow from "./views/flow.js";
import * as arcs from "./views/arcs.js";
import * as matrix from "./views/matrix.js";
import * as storyline from "./views/storyline.js";
// Map views. "ring" and "lateral" use the original focus web in map.js.
const VIEWS = { board: caseboard, columns, flow, arcs, matrix, story: storyline };
import * as hooks from "./hooks.js";

const $ = sel => document.querySelector(sel);
const MAX_T = 75 * 60; // slider range: 70 minutes
const CONCEPT_COLOR = "#9b8cf0";
const KIND_DEFAULTS = { place: { label: "Places", color: "#5aa9e6" }, group: { label: "Groups", color: "#e6c35a" }, idea: { label: "Ideas & events", color: "#9b8cf0" } };
const kinds = () => ({ ...KIND_DEFAULTS, ...(show?.conceptKinds || {}) });
const kindOf = c => c.kind || "idea";
const kindColor = c => kinds()[kindOf(c)]?.color || CONCEPT_COLOR;

// ---------- STATE ----------
const state = {
  showId: null,
  s: 1, e: 1, t: 0,  // position: season, episode, SECONDS into the episode
  spoil: false,      // spoilers unlocked (never saved)
  view: "now",       // open tab
  tl: "all",         // People tab filter
  mtl: "all",        // Map tab timeline ("all" or a timeline id)
  sel: null,         // focused node on the map (person id or concept id)
  trail: [],         // focus history on the map
  pop: null,         // id whose details popup is open on the map (or null)
  mview: "board",    // map view: board, columns, flow, arcs, matrix, story, ring, lateral
  mtypes: ["person", "place", "group", "idea"], // map type filter
  q: "",             // People tab search
};
let show = null, byId = {}, conceptById = {}, shows = [], site = {}, map = null;

// ---------- Visibility: the spoiler rule ----------
// timeOffsets: seconds your player runs ahead of the subtitle times, per episode (e.g. a recap
// the subtitle file doesn't include). Facts are compared and shown on your player's clock.
// Your sync (set with the Sync control, saved in this browser) wins over any offset in show.json.
const offsetOf = at => { const l = parts(at).label, mine = store.get(`sync:${show?.id}:${l}`); return mine != null ? mine : (show?.timeOffsets?.[l] || 0); };
const onScreen = at => {
  const off = offsetOf(at), p = parts(at);
  if (!off || !p.time || p.time === "end") return at;
  const [m, s] = p.time.split(":").map(Number), t = m * 60 + s + off;
  return `${p.label}@${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};
const seen = at => toKey(onScreen(at)) <= posKey(state);
const shown = at => seen(at) || state.spoil;
const answered = q => !!q.answer && shown(q.answer.at);
const known = p => p.facts.some(f => shown(f.at));
const conceptKnown = c => c.facts.some(f => shown(f.at));

// ---------- Routing ----------
async function boot() {
  [shows, site] = await Promise.all([loadShowList(), loadSite()]);
  bindControls();
  window.addEventListener("hashchange", route);
  await route();
}

async function route() {
  const id = location.hash.slice(1);
  const entry = shows.find(s => s.id === id);
  if (!entry) { renderHome(); return; }
  $("#home").hidden = true; $("#app").hidden = false;
  if (state.showId !== id) await openShow(entry);
  else render();
}

function renderHome() {
  $("#app").hidden = true; $("#home").hidden = false; document.title = "Show Companion";
  $("#showCards").innerHTML = shows.map(s => {
    const p = store.get(`pos:${s.id}`);
    const where = p ? `You're at S${p.s}E${p.e} · ${fmt(p.t ?? (p.m || 0) * 60)}` : "Not started";
    return `<a class="card showcard" href="#${esc(s.id)}"><h3>${esc(s.title)}</h3><div class="meta">${esc(where)}</div>${s.blurb ? `<div class="meta">${esc(s.blurb)}</div>` : ""}<div class="go">Open</div></a>`;
  }).join("") || `<p class="empty">No shows yet. Add one below.</p>`;
  const msg = () => (site.addShowMessage || "Set up {show} in Show Companion").replace("{show}", $("#newShow").value.trim() || "…");
  const upd = () => {
    const name = $("#newShow").value.trim();
    $("#issueReq").href = site.repo ? `https://github.com/${site.repo}/issues/new?title=${encodeURIComponent(msg())}&labels=setup` : "#";
    $("#issueReq").hidden = !site.repo || !name;
  };
  $("#newShow").oninput = upd; upd();
  $("#copyReq").onclick = async () => {
    if (!$("#newShow").value.trim()) { $("#reqMsg").textContent = "Type a show name first."; return; }
    try { await navigator.clipboard.writeText(msg()); $("#reqMsg").textContent = `Copied: "${msg()}". Paste it into your Claude chat.`; }
    catch { $("#reqMsg").textContent = `Copy this into your Claude chat: ${msg()}`; }
  };
}

async function openShow(entry) {
  show = await loadShow(entry);
  show.timelines.forEach((t, i) => t.index = i);
  for (const p of show.people) p.tlIndex = Math.max(0, show.timelines.findIndex(t => t.id === p.timeline));
  show.conceptLinks ||= [];
  byId = Object.fromEntries(show.people.map(p => [p.id, p]));
  conceptById = Object.fromEntries(show.concepts.map(c => [c.id, c]));
  const saved = store.get(`pos:${show.id}`, {});
  if (saved.t == null && saved.m != null) saved.t = saved.m * 60; // older saves stored minutes
  Object.assign(state, { showId: show.id, s: show.seasons[0].n, e: 1, t: 0, spoil: false, sel: null, trail: [], tl: "all", mtl: "all" },
    { s: saved.s ?? show.seasons[0].n, e: saved.e ?? 1, t: saved.t ?? 0, view: saved.view || "now" });
  $("#showTitle").textContent = `${show.title} · who's who`;
  document.title = `${show.title} · who's who`;
  const ch = show.changes?.at(-1);
  $("#showNote").textContent = [show.note, ch ? `Last update ${ch.date}: ${ch.text}` : "", show.overridden ? "Your overrides.json corrections are applied." : ""].filter(Boolean).join(" ");
  $("#se").innerHTML = show.seasons.map(s => `<option value="${s.n}">${s.n}</option>`).join("");
  $("#tl").innerHTML = `<button data-t="all">All</button>` + show.timelines.map(t => `<button data-t="${esc(t.id)}">${esc(t.label)}</button>`).join("");
  $("#mtl").innerHTML = `<button data-t="all">All</button>` + show.timelines.map(t => `<button data-t="${esc(t.id)}">${esc(t.label)}</button>`).join("");
  const mp = store.get("mapPrefs", {});
  if (mp.view) state.mview = mp.view;
  if (Array.isArray(mp.types)) state.mtypes = mp.types;
  $("#ddTypes").innerHTML = [["person", "People"], ...Object.entries(kinds()).map(([k, v]) => [k, v.label])]
    .map(([k, l]) => `<label><input type="checkbox" value="${esc(k)}"> ${esc(l)}</label>`).join("");
  $("#hookBtn").hidden = !hooks.toolbarButton.show; $("#hookBtn").textContent = hooks.toolbarButton.label;
  render();
}

// ---------- Controls ----------
function setTime(t) { state.t = Math.max(0, Math.min(MAX_T, Math.round(t))); render(); }

function bindControls() {
  $("#se").onchange = e => { state.s = +e.target.value; state.e = 1; state.t = 0; render(); };
  $("#ep").onchange = e => { state.e = +e.target.value; state.t = 0; render(); };
  $("#mn").oninput = e => setTime(+e.target.value);
  document.querySelectorAll(".step").forEach(b => b.onclick = () => setTime(state.t + +b.dataset.step));
  const commit = () => { const v = parseTime($("#tm").value); if (v == null) $("#tm").value = fmt(state.t); else setTime(v); };
  $("#tm").onchange = commit;
  $("#tm").onkeydown = e => {
    if (e.key === "Enter") { commit(); e.target.blur(); }
    if (e.key === "ArrowUp") { e.preventDefault(); setTime(state.t + (e.shiftKey ? 10 : 60)); }
    if (e.key === "ArrowDown") { e.preventDefault(); setTime(state.t - (e.shiftKey ? 10 : 60)); }
  };
  $("#tm").onfocus = e => e.target.select();
  // Sync: line the episode up with your player using the first line of dialogue.
  $("#syncBtn").onclick = () => { $("#syncBox").hidden = !$("#syncBox").hidden; if (!$("#syncBox").hidden) $("#syncIn").focus(); };
  $("#syncSet").onclick = () => {
    const label = `S${state.s}E${state.e}`, first = show.firstLines?.[label], v = parseTime($("#syncIn").value);
    if (first == null) { $("#syncMsg").textContent = "No subtitle timing for this episode yet."; return; }
    if (v == null) { $("#syncMsg").textContent = "Type a time like 3:17."; return; }
    store.set(`sync:${show.id}:${label}`, v - first); render();
  };
  $("#syncClear").onclick = () => { store.set(`sync:${show.id}:S${state.s}E${state.e}`, null); try { localStorage.removeItem(`sync:${show.id}:S${state.s}E${state.e}`); } catch {} render(); };
  $("#syncIn").onkeydown = e => { if (e.key === "Enter") $("#syncSet").click(); };
  document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { state.view = b.dataset.v; render(); });
  $("#tl").onclick = e => { const b = e.target.closest("button"); if (b) { state.tl = b.dataset.t; render(); } };
  $("#mtl").onclick = e => { const b = e.target.closest("button"); if (b) { state.mtl = b.dataset.t; state.sel = null; state.trail = []; render(); } };
  // Reset: clear the selection and trail, close the Case file, and reset pan/zoom.
  $("#mapReset").onclick = () => { state.sel = null; state.trail = []; state.pop = null; renderMap(); viewInst?.reset?.(); };
  $("#mview").onchange = e => { state.mview = e.target.value; state.pop = null; saveMapPrefs(); renderMap(); };
  $("#ddTypes").onchange = () => {
    state.mtypes = [...document.querySelectorAll("#ddTypes input:checked")].map(i => i.value);
    saveMapPrefs(); renderMap();
  };
  document.addEventListener("click", e => { const dd = $("#ddWrap"); if (dd.open && !dd.contains(e.target)) dd.open = false; });
  $("#find").oninput = e => { state.q = e.target.value.toLowerCase(); renderPeople(); };
  $("#lock").onclick = () => {
    if (state.spoil) { state.spoil = false; render(); return; }
    $("#modal").hidden = false; $("#code").value = ""; $("#mErr").textContent = ""; $("#code").focus();
  };
  $("#mNo").onclick = () => $("#modal").hidden = true;
  $("#mOk").onclick = () => {
    if ($("#code").value.trim().toLowerCase() === "spoil") { state.spoil = true; $("#modal").hidden = true; render(); }
    else $("#mErr").textContent = "That's not it. Type the word spoil.";
  };
  $("#code").onkeydown = e => { if (e.key === "Enter") $("#mOk").click(); };
  $("#hookBtn").onclick = () => hooks.onToolbarButton({ show, people: show.people, rerender: render });
  document.addEventListener("click", e => {
    if (e.target.closest("[data-popclose]")) { state.pop = null; renderMap(); return; }
    const o = e.target.closest("[data-open]"); if (o) { openPerson(o.dataset.open); return; }
    const c = e.target.closest("[data-concept]"); if (c) { openConcept(c.dataset.concept); return; }
    const f = e.target.closest("[data-focus]"); if (f) { e.preventDefault(); focusOn(f.dataset.focus); return; }
    const b = e.target.closest(".custom-btn");
    if (b) { e.preventDefault(); const card = b.closest(".pc"); hooks.onCustomButton({ person: byId[b.dataset.person], show, card, avatar: card.querySelector(".av") }); }
  });
  map = createMap($("#map"), { onSelect: mapTap, onBackground: mapBack });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && state.view === "map") mapBack(); });
  new ResizeObserver(() => { if (state.view === "map" && show) { if (state.mview === "ring" || state.mview === "lateral") map.redraw(); else renderMap(); } }).observe($("#fig"));
}

function saveMapPrefs() { store.set("mapPrefs", { view: state.mview, types: state.mtypes }); }

// ---------- View API: what every map view can ask the app to do ----------
const viewApi = {
  select: id => { state.sel = id; state.pop = id; state.trail = [...state.trail.filter(x => x !== id), id].slice(-6); renderMap(); },
  back: () => mapBack(),
  avatar: p => hooks.avatarContent(p, esc(initials(p.name))),
  showId: () => show.id,
};
let viewInst = null, viewKey = null;

// Map taps: first tap focuses, a tap on the focused node opens its details.
function mapTap(id) {
  if (state.sel === id) { state.pop = id; renderPopup(); }
  else focusOn(id);
}
// Empty-space tap (or Esc): close the details popup, or else go back one level.
function mapBack() {
  if (state.pop) { state.pop = null; renderMap(); return; }
  if (!state.sel) return;
  state.trail.pop();
  state.sel = state.trail.at(-1) || null;
  renderMap();
}

function focusOn(id) {
  const web = state.mview === "ring" || state.mview === "lateral";
  state.pop = web ? null : id;
  if (state.sel === id) { renderMap(); return; }
  state.sel = id;
  state.trail = [...state.trail.filter(x => x !== id), id].slice(-6);
  if (state.view !== "map") { state.view = "map"; render(); } else renderMap();
}
function openPerson(id) {
  state.view = "people"; state.tl = "all"; state.q = ""; $("#find").value = ""; render();
  const d = document.getElementById("p-" + id); if (d) { d.open = true; d.scrollIntoView({ block: "start" }); }
}
function openConcept(id) {
  state.view = "ideas"; render();
  document.getElementById("c-" + id)?.scrollIntoView({ block: "start" });
}

// ---------- Shared HTML pieces ----------
const av = (p, big) => `<span class="av ${p.tlIndex === 1 ? "tl2" : ""} ${big ? "big" : ""}" aria-hidden="true">${hooks.avatarContent(p, esc(initials(p.name)))}</span>`;
const factLi = f => `<li class="${seen(f.at) ? "" : "spoil"}"><span class="tag">${esc(tagLabel(onScreen(f.at), f.timing))}</span>${esc(f.text)}</li>`;
const types = () => show.relationshipTypes;

function visibleRels() {
  const m = new Map();
  for (const r of [...show.relationships].sort((x, y) => toKey(x.at) - toKey(y.at)))
    if (shown(r.at) && byId[r.a] && byId[r.b] && known(byId[r.a]) && known(byId[r.b])) m.set([r.a, r.b].sort().join("|"), r);
  return [...m.values()];
}
const visibleCL = () => show.conceptLinks.filter(l => shown(l.at) && byId[l.person] && conceptById[l.concept] && known(byId[l.person]));
const peopleLinks = id => visibleRels().filter(r => r.a === id || r.b === id).map(r => ({ other: r.a === id ? r.b : r.a, ...r }));
const chip = (label, name, color, attr, cls = "") => `<li class="${cls}" style="border-color:${color}"><a href="#" ${attr}>${esc(label)}: <b>${esc(name)}</b></a></li>`;
// Connections grouped by type: People, then each concept kind (Places, Groups, Ideas & events).
function linkList(id) {
  const groups = [["People", peopleLinks(id).map(l => chip(l.label, byId[l.other].name, types()[l.type]?.color, `data-focus="${esc(l.other)}"`))]];
  for (const [k, v] of Object.entries(kinds()))
    groups.push([v.label, visibleCL().filter(l => l.person === id && kindOf(conceptById[l.concept]) === k)
      .map(l => chip(l.label, conceptById[l.concept].name, kindColor(conceptById[l.concept]), `data-focus="${esc(l.concept)}"`, "concept"))]);
  const out = groups.filter(g => g[1].length).map(([h, cs]) => `<h4 class="conn-h">${esc(h)}</h4><ul class="links">${cs.join("")}</ul>`).join("");
  return out ? `<div class="conn">${out}</div>` : "";
}

// The newest summary the viewer has reached ({ text, spoil }), or null.
function bioOf(p) {
  const list = (p.summary || []).filter(x => shown(x.at)).sort((a, b) => toKey(a.at) - toKey(b.at));
  const last = list.at(-1);
  return last ? { text: last.text, spoil: !seen(last.at) } : null;
}
const bioHtml = p => { const b = bioOf(p); return b ? `<p class="bio${b.spoil ? " spoil" : ""}">${esc(b.text)}</p>` : ""; };

function epFacts(label) {
  const out = [];
  for (const p of show.people) for (const f of p.facts) if (parts(f.at).label === label) out.push({ ...f, who: p.name });
  for (const c of show.concepts) for (const f of c.facts) if (parts(f.at).label === label) out.push({ ...f, who: c.name });
  const seenText = new Set();
  return out.sort((a, b) => toKey(a.at) - toKey(b.at)).filter(f => !seenText.has(f.text) && seenText.add(f.text));
}

// ---------- RENDER ----------
function render() {
  if (!show) return;
  const season = show.seasons.find(x => x.n === state.s) || show.seasons[0];
  state.s = season.n; state.e = Math.min(state.e, season.episodes);
  $("#se").value = state.s;
  $("#ep").innerHTML = Array.from({ length: season.episodes }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("");
  $("#ep").value = state.e;
  $("#mn").value = state.t;
  if (document.activeElement !== $("#tm")) $("#tm").value = fmt(state.t);
  const label = `S${state.s}E${state.e}`;
  {
    const first = show.firstLines?.[label], off = offsetOf(label + "@00:00");
    $("#syncBtn").hidden = first == null;
    $("#syncMsg").textContent = first == null ? "" : off ? `Synced: your player is ${off > 0 ? "ahead" : "behind"} by ${fmt(Math.abs(off))}.` : "Not synced (using subtitle times).";
    $("#syncBtn").textContent = off ? `Synced ${off > 0 ? "+" : "−"}${fmt(Math.abs(off))}` : "Sync";
  }
  $("#where").textContent = `Season ${state.s} · Episode ${state.e} · ${fmt(state.t)}`;
  const loaded = toKey(label) <= toKey(show.loadedThrough);
  $("#epTitle").textContent = show.episodeTitles?.[label] ? `"${show.episodeTitles[label]}"${loaded ? "" : " · not loaded yet"}` : "Not loaded yet";
  $("#lock").textContent = state.spoil ? "Spoilers showing · lock" : "Spoilers locked";
  $("#lock").classList.toggle("on", state.spoil);
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.v === state.view));
  document.querySelectorAll("#app .view").forEach(v => v.classList.toggle("on", v.id === "v-" + state.view));
  document.querySelectorAll("#tl button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === state.tl));
  document.querySelectorAll("#mtl button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === state.mtl));
  renderNow(); renderPeople(); renderStory(); renderIdeas(); renderNotes();
  if (state.view === "map") renderMap();
  store.set(`pos:${show.id}`, { s: state.s, e: state.e, t: state.t, view: state.view });
  hooks.afterRender({ show, state });
}

function renderNow() {
  const label = `S${state.s}E${state.e}`;
  const cur = epFacts(label).filter(f => shown(f.at));
  $("#nowEv").innerHTML = cur.map(f => factLi({ ...f, text: `${f.who}: ${f.text}` })).join("")
    || `<li class="empty">Nothing yet at this point. Move the time forward.</li>`;
  const prev = state.e > 1 ? epFacts(`S${state.s}E${state.e - 1}`) : [];
  $("#prevEv").innerHTML = prev.length ? prev.map(f => factLi({ ...f, text: `${f.who}: ${f.text}` })).join("")
    : `<li class="empty">See "Story so far" for earlier episodes.</li>`;
  const who = show.people.filter(p => p.facts.some(f => parts(f.at).label === label && shown(f.at)));
  $("#nowWho").innerHTML = who.map(p => `<button type="button" data-open="${esc(p.id)}">${av(p)}<span>${esc(p.name)}</span></button>`).join("")
    || `<span class="empty">No one yet.</span>`;
}

function renderPeople() {
  const list = show.people.filter(p => known(p) && (state.tl === "all" || p.timeline === state.tl)
    && (!state.q || [p.name, p.role, p.cast].join(" ").toLowerCase().includes(state.q)));
  $("#plist").innerHTML = list.map(p => {
    const facts = p.facts.filter(f => shown(f.at)).sort((a, b) => toKey(a.at) - toKey(b.at));
    const qs = show.questions.filter(q => (q.about || []).includes(p.id) && shown(q.at) && !answered(q));
    const tl = show.timelines[p.tlIndex]?.label || "";
    return `<details class="card pc" id="p-${esc(p.id)}" data-person="${esc(p.id)}">
      <summary>${av(p, true)}<div><h3>${esc(p.name)}</h3><div class="role">${esc(p.role)} · ${esc(tl)}${p.cast ? `<br>Played by ${esc(p.cast)}` : ""}</div></div>
        ${hooks.customButton.show ? `<button type="button" class="btn small ghost custom-btn" data-person="${esc(p.id)}">${esc(hooks.customButton.label)}</button>` : ""}
      </summary>
      ${bioHtml(p)}
      <h4 class="conn-h">What you've seen</h4>
      <ul class="facts">${facts.map(factLi).join("")}</ul>
      ${linkList(p.id)}
      <button type="button" class="btn small ghost" data-focus="${esc(p.id)}" style="margin-top:10px">Show on map</button>
      ${qs.map(q => `<details class="spec"><summary>Fan speculation: ${esc(q.question)}</summary><p>${esc(q.speculation)}</p></details>`).join("")}
    </details>`;
  }).join("") || `<p class="empty">No one matches yet.</p>`;
}

const firstSeen = x => Math.min(...x.facts.filter(f => shown(f.at)).map(f => toKey(f.at)), Infinity);

// Storyline data: one column per season summary / episode reached, who appears in it,
// and which pairs are linked in that column (a fact naming the other, or a connection made then).
function storyData(nodes) {
  const ids = new Set(nodes.map(n => n.id));
  const stop = new Set(["the", "and", "dr", "dr.", "senator", "deputy", "silo", "kids", "other", "of"]);
  const lastCount = {};
  for (const p of show.people) { const w = p.name.replace(/\(.*?\)|'.*?'/g, "").trim().split(/\s+/); if (w.length > 1) lastCount[w.at(-1)] = (lastCount[w.at(-1)] || 0) + 1; }
  const tokens = new Map();
  for (const n of nodes) {
    const src = n.kind === "person" ? n.name : (conceptById[n.id].short || n.name);
    let w = src.replace(/[()'"]/g, " ").split(/\s+/).filter(t => t.length >= 3 && !stop.has(t.toLowerCase()));
    if (n.kind === "person") w = w.filter((t, i, a) => i === 0 || !(i === a.length - 1 && lastCount[t] > 1));
    tokens.set(n.id, w.length ? new RegExp("\\b(" + w.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\b") : null);
  }
  const owners = [...show.people, ...show.concepts].filter(o => ids.has(o.id));
  const labels = [...new Set(owners.flatMap(o => o.facts.filter(f => shown(f.at)).map(f => parts(f.at).label)))].sort((a, b) => toKey(a) - toKey(b));
  const fmtT = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  return labels.map(label => {
    const present = new Set(), pairs = new Map();
    const why = (a, b, t, w = 1, when = null) => {
      if (a === b) return;
      const k = [a, b].sort().join("|"), p = pairs.get(k) || { w: 0, text: null, times: [] };
      p.w += w; if (t && !p.text) p.text = t; if (when) p.times.push(when); pairs.set(k, p);
    };
    for (const o of owners) for (const f of o.facts) {
      if (parts(f.at).label !== label || !shown(f.at)) continue;
      present.add(o.id);
      for (const [id, re] of tokens) if (re && id !== o.id && re.test(f.text)) { present.add(id); why(o.id, id, f.text); }
    }
    for (const r of show.relationships) if (parts(r.at).label === label && shown(r.at) && ids.has(r.a) && ids.has(r.b)) { present.add(r.a); present.add(r.b); why(r.a, r.b, r.label); }
    for (const l of show.conceptLinks) if (parts(l.at).label === label && shown(l.at) && ids.has(l.person) && ids.has(l.concept)) { present.add(l.person); present.add(l.concept); why(l.person, l.concept, l.label); }
    const pp = parts(label), seasonOnly = owners.every(o => o.facts.every(f => parts(f.at).label !== label || f.timing === "season"));
    // Scenes from the subtitles: who is named in the same scene. A season-summary column
    // uses every episode of that season; an episode column only scenes up to where you are.
    const eps = seasonOnly ? Object.keys(show.scenes || {}).filter(k => parts(k).s === pp.s) : [label];
    let sceneCount = 0;
    for (const ep of eps) for (const [t0, t1, who] of (show.scenes?.[ep] || [])) {
      if (!shown(`${ep}@${fmtT(t0)}`)) continue;
      // Only people already introduced by then: stops a shared first name (another "Sam" in
      // Season 1) from pulling a later character into an earlier column.
      const limit = toKey(seasonOnly ? label + "@end" : `${ep}@end`);
      const here = who.filter(id => ids.has(id) && byId[id] && firstSeen(byId[id]) <= limit);
      if (!here.length) continue;
      sceneCount++;
      here.forEach(id => present.add(id));
      for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++)
        why(here[i], here[j], null, 2, seasonOnly ? `${parts(ep).label.replace(/^S\d+/, "")} ${fmtT(t0)}` : fmtT(t0));
    }
    return { label, short: seasonOnly ? `S${pp.s}` : `S${pp.s} E${pp.e}`, title: seasonOnly ? `Season ${pp.s}` : (show.episodeTitles?.[label] || ""),
      present: [...present], scenes: sceneCount,
      pairs: [...pairs].map(([k, p]) => [...k.split("|"), p.text, p.w, p.times]) };
  });
}

function mapData() {
  const want = new Set(state.mtypes);
  const inTl = show.people.filter(p => known(p) && (state.mtl === "all" || p.timeline === state.mtl));
  const tlIds = new Set(inTl.map(p => p.id));
  const cls = visibleCL().filter(l => tlIds.has(l.person));
  const concepts = show.concepts.filter(c => want.has(kindOf(c)) && cls.some(l => l.concept === c.id));
  const cSet = new Set(concepts.map(c => c.id));
  const people = want.has("person") ? inTl : [];
  const pSet = new Set(people.map(p => p.id));
  const nodes = [
    ...people.map(p => ({ id: p.id, kind: "person", name: p.name, short: p.name.replace(/^(The|Deputy|Senator|Dr\.?)\s+/, "").split(/[\s(]/)[0], initials: initials(p.name), group: p.tlIndex === 1 ? 2 : 0, tl: p.tlIndex, role: p.role, first: firstSeen(p), person: p })),
    ...concepts.map(c => ({ id: c.id, kind: kindOf(c), name: c.name, short: c.short || c.name.replace(/^The\s+/, "").split(/\s+/).slice(0, 2).join(" ").slice(0, 14), initials: "", group: 1, color: kindColor(c), role: kinds()[kindOf(c)]?.label || "", first: firstSeen(c) })),
  ];
  const edges = [
    ...visibleRels().filter(r => pSet.has(r.a) && pSet.has(r.b)).map(r => ({ id: r.id || `${r.a}|${r.b}`, a: r.a, b: r.b, color: types()[r.type]?.color || "#888", label: r.label })),
    ...cls.filter(l => pSet.has(l.person) && cSet.has(l.concept)).map(l => ({ id: l.id, a: l.person, b: l.concept, color: kindColor(conceptById[l.concept]), label: l.label })),
  ];
  // People hidden: connect places/ideas that share people, labelled with who links them.
  if (!want.has("person")) {
    const who = new Map(concepts.map(c => [c.id, new Set(cls.filter(l => l.concept === c.id).map(l => l.person))]));
    for (let i = 0; i < concepts.length; i++) for (let j = i + 1; j < concepts.length; j++) {
      const shared = [...who.get(concepts[i].id)].filter(p => who.get(concepts[j].id).has(p));
      if (shared.length) edges.push({ id: `via-${concepts[i].id}-${concepts[j].id}`, a: concepts[i].id, b: concepts[j].id, color: "#8fa9a0",
        label: "via " + shared.slice(0, 2).map(p => byId[p].name.split(" ")[0]).join(", ") + (shared.length > 2 ? ` +${shared.length - 2}` : "") });
    }
  }
  return { nodes, edges };
}

const HINTS = {
  board: "Tap a card to zoom in and open its case file. Tap empty space to close the file, then zoom back out. Drag to move, pinch or scroll to zoom.",
  columns: "Tap any entry to light up its connections and open its file. Tap empty space to go back.",
  flow: "Bar height = number of connections. Tap a bar to trace every path through it. Tap empty space to go back.",
  arcs: "Arcs show connections; thicker = stronger. Change the order with the Sort menu. Tap a name for its file.",
  matrix: "A filled square means the row and column are connected. Tap a square for details, or a name for its file.",
  story: "Time runs left to right. Lines run together when characters share a moment. Tap a line to trace it, or a cluster for that moment.",
  ring: "Tap to focus, tap again for details, tap empty space to go back. Drag to move, pinch or scroll to zoom.",
  lateral: "Tap to focus, tap again for details, tap empty space to go back. Drag to move, pinch or scroll to zoom.",
};

function renderMap() {
  const { nodes, edges } = mapData();
  if (state.sel && !nodes.some(n => n.id === state.sel)) { state.sel = null; state.pop = null; }
  const web = state.mview === "ring" || state.mview === "lateral";
  $("#mview").value = state.mview;
  $("#map").style.display = web ? "" : "none";
  $("#viewHost").style.display = web ? "none" : "";
  $("#fig").dataset.view = state.mview;
  $("#maphint").textContent = HINTS[state.mview] || "";
  if (web) {
    if (viewInst) { viewInst.destroy?.(); viewInst = null; viewKey = null; $("#viewHost").innerHTML = ""; }
    map.update({ nodes, edges, selected: state.sel, shape: state.mview === "lateral" ? "lateral" : "circle" });
  } else {
    if (viewKey !== state.mview) { viewInst?.destroy?.(); $("#viewHost").innerHTML = ""; viewInst = VIEWS[state.mview].create($("#viewHost"), viewApi); viewKey = state.mview; }
    viewInst.update({ nodes, edges, selected: state.sel, panelOpen: !!state.pop, kinds: kinds(), types: types(), story: state.mview === "story" ? storyData(nodes) : null });
  }
  document.querySelectorAll("#ddTypes input").forEach(i => i.checked = state.mtypes.includes(i.value));
  const all = $("#ddTypes").querySelectorAll("input").length;
  $("#ddLabel").textContent = state.mtypes.length === all ? "Show: everything" : state.mtypes.length ? "Show: " + [...document.querySelectorAll("#ddTypes input:checked")].map(i => i.parentElement.textContent.trim()).join(", ") : "Show: nothing";
  const shapes = { person: "●", place: "■", group: "⬢", idea: "◆" };
  $("#legend").innerHTML = `<span class="lg-h">Shapes</span><span><b class="sh" style="color:#4f9d93">●</b>People</span>`
    + Object.entries(kinds()).map(([k, v]) => `<span><b class="sh" style="color:${v.color}">${shapes[k] || "◆"}</b>${esc(v.label)}</span>`).join("")
    + `<span class="lg-h">Lines</span>` + Object.values(types()).map(t => `<span><i style="background:${t.color}"></i>${esc(t.label)}</span>`).join("");
  if (!nodes.length) $("#mapSel").innerHTML = `<p class="empty">Nothing to show. Turn on at least one type in the "Show" menu.</p>`;
  const nameOf = id => byId[id]?.name || conceptById[id]?.name || id;
  $("#trail").innerHTML = state.trail.length ? `<span>Trail:</span>` + state.trail.map((id, i) => (i ? `<span>›</span>` : "") + `<button type="button" data-focus="${esc(id)}">${esc(nameOf(id))}</button>`).join("") : "";
  $("#mapSel").innerHTML = !nodes.length ? `<p class="empty">Nothing to show. Turn on at least one type in the "Show" menu.</p>`
    : state.sel ? ((state.mview === "ring" || state.mview === "lateral") && !state.pop ? `<p class="note">Tap <b>${esc(nameOf(state.sel))}</b> again for details. Tap empty space to go back.</p>` : `<p class="note">Showing <b>${esc(nameOf(state.sel))}</b>. Tap empty space to go back.</p>`)
    : `<p class="note">Tap a person, place, group or idea to focus on it.</p>`;
  renderPopup();
}

// The Case file: slides in from the right (bottom sheet on phones). Shared by every map view.
function renderPopup() {
  const box = $("#mapPop"), id = state.pop, p = byId[id], c = conceptById[id];
  $("#fig").classList.toggle("panel-open", !!(id && (p || c)));
  if (!id || (!p && !c)) { box.classList.remove("open"); return; }
  const close = `<button class="popx" type="button" aria-label="Close case file" data-popclose>×</button>`;
  const log = fs => fs.length ? `<h4 class="conn-h">Timeline</h4><ul class="facts">${fs.map(factLi).join("")}</ul>` : "";
  if (p) {
    const fs = p.facts.filter(f => shown(f.at)).sort((a, b) => toKey(a.at) - toKey(b.at));
    box.innerHTML = `${close}<div class="cf-tag">Case file · Subject</div><div class="pophead">${av(p, true)}<div><h3>${esc(p.name)}</h3><div class="note">${esc(p.role)}${p.cast ? ` · Played by ${esc(p.cast)}` : ""}</div></div></div>
      ${bioHtml(p)}${linkList(p.id).replace('<div class="conn">', '<div class="conn"><h4 class="conn-h cf-sec">Known associates</h4>')}${log(fs)}
      <button class="btn" type="button" data-open="${esc(p.id)}">Open full file</button>`;
  } else {
    const fs = c.facts.filter(f => shown(f.at)).sort((a, b) => toKey(a.at) - toKey(b.at));
    const who = visibleCL().filter(l => l.concept === c.id);
    box.innerHTML = `${close}<div class="cf-tag">Case file · ${esc(kinds()[kindOf(c)]?.label || "")}</div><h3>${esc(c.name)}</h3><p class="bio">${esc(c.desc)}</p>
      ${who.length ? `<h4 class="conn-h">People</h4><ul class="links">${who.map(l => chip(l.label, byId[l.person].name, kindColor(c), `data-focus="${esc(l.person)}"`, "concept")).join("")}</ul>` : ""}
      ${log(fs)}<button class="btn" type="button" data-concept="${esc(c.id)}">Open in Places &amp; ideas</button>`;
  }
  box.classList.add("open");
  box.scrollTop = 0;
}

function renderStory() {
  const labels = [...new Set([...show.people, ...show.concepts].flatMap(x => x.facts.map(f => parts(f.at).label)))].sort((a, b) => toKey(a) - toKey(b));
  $("#story").innerHTML = labels.map(label => {
    const fs = epFacts(label).filter(f => shown(f.at)); if (!fs.length) return "";
    const p = parts(label), seasonOnly = fs.every(f => f.timing === "season");
    const title = seasonOnly ? `Season ${p.s}` : `Season ${p.s} · Episode ${p.e}${show.episodeTitles?.[label] ? ` "${show.episodeTitles[label]}"` : ""}`;
    return `<details class="card" id="story-${label}" ${label === `S${state.s}E${state.e}` ? "open" : ""}><summary><h3 style="display:inline">${esc(title)}</h3></summary><ul class="facts">${fs.map(f => factLi({ ...f, text: `${f.who}: ${f.text}` })).join("")}</ul></details>`;
  }).join("");
}

function renderIdeas() {
  $("#ideas").innerHTML = show.concepts.filter(conceptKnown).map(c => {
    const fs = c.facts.filter(f => shown(f.at)).sort((a, b) => toKey(a.at) - toKey(b.at));
    const who = visibleCL().filter(l => l.concept === c.id);
    return `<div class="card" id="c-${esc(c.id)}"><div class="note">${esc(kinds()[kindOf(c)]?.label || "")}</div><h3>${esc(c.name)}</h3><p style="margin:4px 0 0">${esc(c.desc)}</p><ul class="facts">${fs.map(factLi).join("")}</ul>
      ${who.length ? `<ul class="links">${who.map(l => chip(l.label, byId[l.person].name, kindColor(c), `data-focus="${esc(l.person)}"`, "concept")).join("")}</ul>` : ""}
      <button type="button" class="btn small ghost" data-focus="${esc(c.id)}" style="margin-top:10px">Show on map</button></div>`;
  }).join("") + `<h2 class="h2">Open questions</h2>` + show.questions.filter(q => shown(q.at) && !answered(q)).map(q =>
    `<div class="card" id="q-${esc(q.id)}"><h3>${esc(q.question)}</h3><details class="spec"><summary>Show fan speculation</summary><p>${esc(q.speculation)}</p></details></div>`).join("")
    + (show.questions.some(answered) ? `<h2 class="h2">Answered</h2>` + show.questions.filter(answered).map(q =>
    `<div class="card" id="q-${esc(q.id)}"><h3>${esc(q.question)}</h3><p style="margin:4px 0 0">${esc(q.answer.text)} <span class="tag">${esc(tagLabel(onScreen(q.answer.at), "subs"))}</span></p></div>`).join("") : "");
}

function renderNotes() {
  const k = `note:${show.id}:S${state.s}E${state.e}`;
  $("#ntWhere").textContent = `Season ${state.s}, Episode ${state.e}`;
  $("#nt").value = store.get(k, "");
  $("#nt").oninput = () => { $("#ntSaved").textContent = store.set(k, $("#nt").value) ? "Saved in this browser." : "Couldn't save here. Copy your notes somewhere safe."; };
}

boot().catch(err => {
  console.error(err);
  document.body.insertAdjacentHTML("afterbegin", `<p class="card" style="margin:16px">Couldn't load the show data (${esc(err.message)}). If you opened index.html straight from your computer, run a local server instead (see DOCS.md).</p>`);
});
