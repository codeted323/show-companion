// =====================================================================
// time.js: the spoiler clock.
// Every fact, relationship and question has an "at" string saying when
// the viewer learns it:
//   "S3E7@42:00"   Season 3, Episode 7, 42 minutes 0 seconds in
//   "S3E7@42:13"   same, to the second (after the subtitle pass)
//   "S1E10@end"    end of Season 1 Episode 10 (season-level summaries)
// toKey() turns that into one sortable number so "has the viewer seen
// this yet?" is a single comparison.
// =====================================================================

export function toKey(at) {
  const m = /^S(\d+)E(\d+)(?:@(end|(\d+):(\d+)))?$/.exec(at);
  if (!m) { console.warn("Bad at value:", at); return Infinity; }
  const season = +m[1], episode = +m[2];
  const seconds = m[3] === "end" ? 99999 : m[4] ? (+m[4]) * 60 + (+m[5]) : 0;
  return season * 1e8 + episode * 1e5 + seconds;
}

// The viewer's current position as a key. t = seconds into the episode.
export function posKey({ s, e, t }) {
  return s * 1e8 + e * 1e5 + t;
}

// 754 -> "12:34"
export const fmt = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;

// "12:34" -> 754, "12" -> 720 (plain number = minutes), "12.5" -> 750. Returns null if unreadable.
export function parseTime(text) {
  const v = String(text).trim();
  let m = /^(\d{1,3}):(\d{1,2})$/.exec(v);
  if (m) return +m[1] * 60 + Math.min(59, +m[2]);
  m = /^(\d{1,3}(?:\.\d+)?)$/.exec(v);
  if (m) return Math.round(parseFloat(m[1]) * 60);
  return null;
}

// "S3E7@42:13" -> { s:3, e:7, label:"S3E7", time:"42:13" }
export function parts(at) {
  const m = /^S(\d+)E(\d+)(?:@(.*))?$/.exec(at) || [];
  return { s: +m[1], e: +m[2], label: `S${m[1]}E${m[2]}`, time: m[3] || "" };
}

// Short label shown in the grey tag beside each fact.
// timing: "season" (season summary), "approx" (estimated), "subs" (from subtitles)
export function tagLabel(at, timing) {
  const p = parts(at);
  if (timing === "season") return `Season ${p.s}`;
  const t = p.time && p.time !== "end" ? (timing === "approx" ? ` ~${parseInt(p.time)}m` : ` ${p.time}`) : "";
  return `E${p.e}${t}`;
}
