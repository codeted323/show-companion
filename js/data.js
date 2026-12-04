// =====================================================================
// data.js: loads a show and applies your corrections on top.
//
//   data/<show>/show.json       written by Claude (the skill). Replaced on updates.
//   data/<show>/overrides.json  OPTIONAL, yours. Never touched by Claude unless you ask.
//                               Wins over show.json. See DOCS.md, "Fixing data yourself".
// =====================================================================

async function getJSON(url, optional = false) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) { if (optional) return null; throw new Error(`${url}: ${r.status}`); }
  return r.json();
}

// Merge arrays of objects by "id": same id = fields replaced, new id = added.
function mergeById(base = [], extra = []) {
  const out = base.map(x => ({ ...x }));
  for (const x of extra) {
    const i = out.findIndex(y => y.id === x.id);
    if (i < 0) out.push({ ...x });
    else {
      const merged = { ...out[i], ...x };
      if (x.facts && out[i].facts) merged.facts = mergeById(out[i].facts, x.facts);
      out[i] = merged;
    }
  }
  return out;
}

export function applyOverrides(show, ov) {
  if (!ov) return show;
  const s = { ...show };
  for (const k of ["people", "concepts", "relationships", "conceptLinks", "questions"])
    if (ov[k]) s[k] = mergeById(s[k], ov[k]);
  for (const k of ["episodeTitles", "relationshipTypes"]) if (ov[k]) s[k] = { ...s[k], ...ov[k] };
  if (ov.hide?.length) {
    const hide = new Set(ov.hide);
    for (const k of ["people", "concepts", "relationships", "conceptLinks", "questions"])
      s[k] = (s[k] || []).filter(x => !hide.has(x.id));
    for (const x of [...s.people, ...s.concepts]) x.facts = x.facts.filter(f => !hide.has(f.id));
  }
  s.overridden = true;
  return s;
}

export async function loadShow(entry) {
  const base = await getJSON(entry.file);
  const ov = await getJSON(entry.file.replace(/show\.json$/, "overrides.json"), true);
  // Optional scene list from the subtitles: { "S3E7": [[startSec, endSec, [ids named]], ...] }. No dialogue.
  const scenes = await getJSON(entry.file.replace(/show\.json$/, "scenes.json"), true);
  return { ...applyOverrides(base, ov), scenes: scenes || {} };
}

export const loadShowList = () => getJSON("data/shows.json");
export const loadSite = () => getJSON("data/site.json", true).then(x => x || {});
