// =====================================================================
// Matrix (co-occurrence / adjacency): everyone down the side and across
// the top; a filled square means those two are connected, coloured by
// the type of connection. "Clusters" order pulls tight groups together
// so they show up as blocks. Tap a square for what links them; tap a
// name for its Case file. Scrolls both ways when the cast is big.
// =====================================================================
import { esc, trunc, adjacency, onEmptyTap, KIND_ORDER, nodeColor, tip, viewport, emptyNote } from "./common.js";
import { store } from "../util.js";

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="mx-wrap"><div class="vbar" data-hit><label>Order <select class="mxsort">
      <option value="cluster">Clusters</option><option value="type">By type</option><option value="name">By name</option></select></label></div>
      <div class="mx" data-scroll><svg></svg></div></div>`;
  const box = host.querySelector(".mx"), vp = viewport(box.querySelector("svg")), svg = vp.g, sortSel = host.querySelector(".mxsort");
  const tt = tip(host.querySelector(".mx-wrap"));
  sortSel.value = store.get("mxSort", "cluster");
  let last = null;
  sortSel.onchange = () => { store.set("mxSort", sortSel.value); tt.hide(); if (last) draw(last); };
  box.addEventListener("click", ev => { if (!ev.target.closest("[data-hit]")) { if (!tt.el.hidden) { tt.hide(); ev.preventDefault(); } } }, true);
  onEmptyTap(box, api);

  function draw(data) {
    last = data;
    const { nodes, edges, selected, panelOpen } = data;
    const W = box.clientWidth || 600, small = W < 600, panel = panelOpen && W > 700 ? 380 : 0;
    const adj = adjacency(nodes, edges), deg = id => adj.get(id).size;
    const by = sortSel.value;
    let list;
    if (by === "cluster") {
      // Cuthill-McKee ordering: walk outward from the most connected entry, so linked
      // entries sit next to each other and groups show up as blocks along the diagonal.
      const seen = new Set(); list = [];
      const rest = [...nodes].sort((a, b) => deg(b.id) - deg(a.id) || a.name.localeCompare(b.name));
      for (const start of rest) {
        if (seen.has(start.id)) continue;
        const q = [start.id]; seen.add(start.id);
        while (q.length) {
          const id = q.shift(); list.push(nodes.find(n => n.id === id));
          for (const o of [...adj.get(id)].sort((a, b) => deg(a) - deg(b) || a.localeCompare(b))) if (!seen.has(o)) { seen.add(o); q.push(o); }
        }
      }
    } else list = [...nodes].sort((a, b) => by === "name" ? a.name.localeCompare(b.name)
      : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || deg(b.id) - deg(a.id));
    const L = small ? 92 : 130, T = small ? 92 : 130;
    const s = Math.max(small ? 11 : 10, Math.min(20, (W - panel - L - 10) / list.length));
    const idx = Object.fromEntries(list.map((n, i) => [n.id, i])), n = list.length;
    vp.size(L + n * s + 10, T + n * s + 10); emptyNote(host, !n);
    const cells = [];
    for (const e of edges) if (idx[e.a] != null && idx[e.b] != null) { cells.push({ e, r: idx[e.a], c: idx[e.b] }); cells.push({ e, r: idx[e.b], c: idx[e.a] }); }
    const sel = selected, nb = sel ? adj.get(sel) || new Set() : null;
    const grid = svg.selectAll("g.grid").data([0]).join("g").attr("class", "grid").attr("transform", `translate(${L},${T})`);
    grid.selectAll("rect.bg").data(list, d => d.id).join("rect").attr("class", "bg").attr("x", 0).attr("y", (d, i) => i * s).attr("width", n * s).attr("height", s)
      .attr("fill", (d, i) => (i % 2 ? "var(--mx-a)" : "var(--mx-b)"));
    grid.selectAll("rect.diag").data(list, d => d.id).join("rect").attr("class", "diag").attr("x", (d, i) => i * s + 1).attr("y", (d, i) => i * s + 1)
      .attr("width", s - 2).attr("height", s - 2).attr("fill", d => nodeColor(d)).attr("opacity", 0.35);
    grid.selectAll("rect.cell").data(cells, d => d.e.id + ":" + d.r).join("rect").attr("class", "cell").attr("data-hit", "")
      .attr("x", d => d.c * s + 1).attr("y", d => d.r * s + 1).attr("width", s - 2).attr("height", s - 2).attr("rx", 2).attr("fill", d => d.e.color)
      .attr("opacity", d => (!sel || d.e.a === sel || d.e.b === sel ? 1 : 0.18))
      .on("click", (ev, d) => {
        ev.stopPropagation();
        const a = nodes.find(x => x.id === d.e.a), b = nodes.find(x => x.id === d.e.b), r = box.getBoundingClientRect(), hr = host.getBoundingClientRect();
        tt.show(`<b>${esc(a.name)}</b> &amp; <b>${esc(b.name)}</b><br>${esc(d.e.label)}`, ev.clientX - hr.left, ev.clientY - hr.top);
        hiRow(d.r, d.c);
      });
    const hiRow = (r, c) => { svg.selectAll("text.rl").classed("hi", (d, i) => i === r); svg.selectAll("text.cl").classed("hi", (d, i) => i === c); };
    const name = d => trunc(d.kind === "person" ? d.name : (d.short || d.name), small ? 13 : 20);
    const click = (ev, d) => { ev.stopPropagation(); tt.hide(); api.select(d.id); };
    svg.selectAll("text.rl").data(list, d => d.id).join("text").attr("class", "rl").attr("data-hit", "")
      .attr("x", L - 5).attr("y", (d, i) => T + i * s + s / 2 + 4).attr("text-anchor", "end").attr("font-size", Math.min(12, s * 0.8 + 2)).text(name)
      .classed("sel", d => d.id === sel).classed("dim", d => !!sel && d.id !== sel && !nb.has(d.id)).on("click", click);
    svg.selectAll("text.cl").data(list, d => d.id).join("text").attr("class", "cl").attr("data-hit", "")
      .attr("transform", (d, i) => `translate(${L + i * s + s / 2 + 4},${T - 5}) rotate(-60)`).attr("font-size", Math.min(12, s * 0.8 + 2)).text(name)
      .classed("sel", d => d.id === sel).classed("dim", d => !!sel && d.id !== sel && !nb.has(d.id)).on("click", click);
  }
  return { update: draw, reset: () => vp.reset() };
}
