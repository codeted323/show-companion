// =====================================================================
// Arc diagram: everyone and everything on one straight line, so every
// label is readable. Arcs show connections (colour = type, thicker =
// stronger). The Sort menu reorders the line by type, by when you first
// met them, or by how connected they are. Horizontal on wide screens,
// vertical on phones. Tap a name for its Case file.
// =====================================================================
import { esc, trunc, adjacency, onEmptyTap, KIND_ORDER, nodeColor, viewport, emptyNote } from "./common.js";
import { store } from "../util.js";

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="arcs-wrap"><div class="vbar" data-hit><label>Sort <select class="arcsort">
      <option value="type">By type</option><option value="first">By first seen</option><option value="deg">Most connected</option></select></label></div>
      <div class="arcs" data-scroll><svg></svg></div></div>`;
  const box = host.querySelector(".arcs"), vp = viewport(box.querySelector("svg")), svg = vp.g, sortSel = host.querySelector(".arcsort");
  sortSel.value = store.get("arcSort", "type");
  let last = null;
  sortSel.onchange = () => { store.set("arcSort", sortSel.value); if (last) draw(last); };
  onEmptyTap(box, api);

  function draw(data) {
    last = data;
    const { nodes, edges, selected, panelOpen } = data;
    const W = box.clientWidth || 600, Hc = box.clientHeight || 500, vertical = W < 700, panel = panelOpen && !vertical ? 380 : 0;
    const adj = adjacency(nodes, edges), deg = id => adj.get(id).size;
    const by = sortSel.value;
    const list = [...nodes].sort((a, b) =>
      by === "first" ? a.first - b.first || a.name.localeCompare(b.name)
      : by === "deg" ? deg(b.id) - deg(a.id) || a.name.localeCompare(b.name)
      : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.tl || 0) - (b.tl || 0) || deg(b.id) - deg(a.id));
    const step = vertical ? 22 : Math.max(16, Math.min(30, (W - panel - 60) / list.length));
    const idx = Object.fromEntries(list.map((n, i) => [n.id, i]));
    const pairW = new Map(); // weight: the same pair linked twice counts double
    for (const e of edges) { const k = [e.a, e.b].sort().join("|"); pairW.set(k, (pairW.get(k) || 0) + 1); }
    const sel = selected, nb = sel ? adj.get(sel) || new Set() : null;
    let w, h, p, arc;
    if (vertical) {
      const x = Math.min(150, W * 0.42); w = W; h = 30 + list.length * step;
      p = i => ({ x, y: 20 + i * step });
      arc = e => { const a = p(idx[e.a]), b = p(idx[e.b]); const r = Math.abs(b.y - a.y) / 2, rx = Math.min(r, W - x - 12);
        return `M${x},${a.y}A${rx},${r} 0 0,${a.y < b.y ? 1 : 0} ${x},${b.y}`; };
    } else {
      const base = Math.max(Hc - 130, 200); w = Math.max(W - panel, 40 + list.length * step); h = base + 130;
      p = i => ({ x: 30 + i * step, y: base });
      arc = e => { const a = p(idx[e.a]), b = p(idx[e.b]); const rx = Math.abs(b.x - a.x) / 2, ry = Math.min(rx, base - 16);
        return `M${a.x},${base}A${rx},${ry} 0 0,${a.x < b.x ? 1 : 0} ${b.x},${base}`; };
    }
    vp.size(w, h); emptyNote(host, !nodes.length);
    const on = e => sel && (e.a === sel || e.b === sel);
    svg.selectAll("path.arc").data(edges, e => e.id).join("path")
      .attr("class", e => `arc${on(e) ? " on" : ""}${sel && !on(e) ? " dim" : ""}`).attr("d", arc).attr("stroke", e => e.color)
      .attr("stroke-width", e => 1.2 + (pairW.get([e.a, e.b].sort().join("|")) - 1) * 1.6 + (on(e) ? 1.5 : 0))
      .selectAll("title").data(e => [e]).join("title").text(e => `${nodes.find(n => n.id === e.a).name} – ${nodes.find(n => n.id === e.b).name}: ${e.label}`);
    const g = svg.selectAll("g.an").data(list, n => n.id).join(enter => {
      const t = enter.append("g").attr("class", "an").attr("data-hit", "").style("cursor", "pointer")
        .on("click", (ev, n) => { ev.stopPropagation(); api.select(n.id); });
      t.append("circle").attr("r", 6); t.append("text"); return t;
    });
    g.attr("transform", n => { const q = p(idx[n.id]); return `translate(${q.x},${q.y})`; })
      .classed("sel", n => n.id === sel).classed("dim", n => !!sel && n.id !== sel && !nb.has(n.id));
    g.select("circle").attr("fill", n => nodeColor(n));
    g.select("text").attr("text-anchor", "end").attr("font-size", 12)
      .attr("transform", vertical ? "translate(-10,4)" : "translate(-4,12) rotate(-55)")
      .text(n => trunc(n.kind === "person" ? n.name : (n.short || n.name), vertical ? 20 : 22));
  }
  return { update: draw, reset: () => vp.reset() };
}
