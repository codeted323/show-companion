// =====================================================================
// Flow (Sankey / alluvial): the same four columns, but each bar's height
// is how connected it is, and ribbon thickness is how strong the link
// is. People connect to the places, groups and ideas they're tied to;
// places, groups and ideas connect to each other through the people they
// share. Tap a bar to light up every path through it, left and right.
// People-to-people links aren't drawn here (see Columns or Arcs).
// =====================================================================
import { esc, trunc, onEmptyTap, KIND_ORDER, kindLabel, nodeColor, viewport, emptyNote } from "./common.js";

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="sank" data-scroll><svg></svg></div>`;
  const box = host.querySelector(".sank"), vp = viewport(box.querySelector("svg")), svg = vp.g;
  onEmptyTap(box, api);

  return {
    reset: () => vp.reset(),
    update({ nodes, edges, selected, kinds, panelOpen }) {
      const W = box.clientWidth || 600, small = W < 600, panel = panelOpen && W > 700 ? 380 : 0;
      const cols = KIND_ORDER.filter(k => nodes.some(n => n.kind === k));
      const colOf = Object.fromEntries(nodes.map(n => [n.id, cols.indexOf(n.kind)]));
      // Links between different columns only; concept-concept weight = shared people.
      const links = new Map();
      const add = (a, b, w, label) => {
        if (colOf[a] === colOf[b]) return;
        const [s, t] = colOf[a] < colOf[b] ? [a, b] : [b, a], k = s + "|" + t;
        const L = links.get(k) || { s, t, w: 0, labels: [] }; L.w += w; if (label) L.labels.push(label); links.set(k, L);
      };
      const people = new Map();
      for (const e of edges) {
        add(e.a, e.b, 1, e.label);
        const pa = nodes.find(n => n.id === e.a), pb = nodes.find(n => n.id === e.b);
        if (pa?.kind === "person" && pb && pb.kind !== "person") (people.get(pa.id) || people.set(pa.id, new Set()).get(pa.id)).add(pb.id);
      }
      for (const set of people.values()) {
        const arr = [...set];
        for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) if (Math.abs(colOf[arr[i]] - colOf[arr[j]]) === 1) add(arr[i], arr[j], 0.5);
      }
      const L = [...links.values()];
      const weight = Object.fromEntries(nodes.map(n => [n.id, 0]));
      for (const l of L) { weight[l.s] += l.w; weight[l.t] += l.w; }
      const shown = nodes.filter(n => weight[n.id] > 0);
      // Vertical scale: fit the busiest column, with a minimum bar size.
      const pad = 4, top = 40, minH = 5;
      const H = Math.max(box.clientHeight, top + Math.max(...cols.map(k => shown.filter(n => n.kind === k).length), 1) * (small ? 14 : 16) + 20);
      const colsTotal = cols.map(k => shown.filter(n => n.kind === k).reduce((s, n) => s + weight[n.id], 0));
      const counts = cols.map(k => shown.filter(n => n.kind === k).length);
      const k = Math.min(...cols.map((c, i) => colsTotal[i] ? (H - top - 20 - counts[i] * pad - counts[i] * minH) / colsTotal[i] : 1e9));
      const barW = small ? 12 : 16, usable = W - panel - (small ? 70 : 150), x0 = small ? 6 : 20;
      const xs = cols.map((c, i) => x0 + (cols.length === 1 ? 0 : (usable * i) / (cols.length - 1)));
      const pos = {};
      cols.forEach((c, ci) => {
        const list = shown.filter(n => n.kind === c).sort((a, b) => weight[b.id] - weight[a.id]);
        let y = top;
        for (const n of list) { const h = minH + weight[n.id] * Math.max(0.1, k); pos[n.id] = { x: xs[ci], y, h, outY: y, inY: y }; y += h + pad; }
      });
      // Stack ribbon ends down each bar, ordered by the other end's height, to avoid crossings.
      L.sort((a, b) => (pos[a.t]?.y || 0) - (pos[b.t]?.y || 0));
      for (const l of L) { const p = pos[l.s]; l.w0 = l.w * Math.max(0.1, k); l.y0 = p.outY; p.outY += l.w0 + (minH * l.w) / (weight[l.s] || 1); }
      L.sort((a, b) => (pos[a.s]?.y || 0) - (pos[b.s]?.y || 0));
      for (const l of L) { const p = pos[l.t]; l.y1 = p.inY; p.inY += l.w0 + (minH * l.w) / (weight[l.t] || 1); }
      vp.size(W - panel, H);
      emptyNote(host, !shown.length, nodes.length && !nodes.some(n => n.kind !== "person") ? "Flow links people to places, groups and ideas. Turn at least one of those on in the Show menu." : undefined);

      // Highlight: every link on a path that runs through the selection, both directions.
      const hot = new Set(), hotN = new Set();
      if (selected && pos[selected]) {
        hotN.add(selected);
        const walk = (id, dir) => { for (const l of L) { const from = dir > 0 ? l.s : l.t, to = dir > 0 ? l.t : l.s; if (from === id && !hot.has(l)) { hot.add(l); hotN.add(to); walk(to, dir); } } };
        walk(selected, 1); walk(selected, -1);
      }
      const band = l => {
        const a = pos[l.s], b = pos[l.t], x1 = a.x + barW, x2 = b.x, mx = (x1 + x2) / 2, w = Math.max(1, l.w0);
        return `M${x1},${l.y0}C${mx},${l.y0} ${mx},${l.y1} ${x2},${l.y1}L${x2},${l.y1 + w}C${mx},${l.y1 + w} ${mx},${l.y0 + w} ${x1},${l.y0 + w}Z`;
      };
      const tcolor = l => nodeColor(nodes.find(n => n.id === l.t));
      svg.selectAll("text.colh").data(cols).join("text").attr("class", "colh").attr("x", (c, i) => xs[i] + barW / 2).attr("y", 22)
        .attr("text-anchor", (c, i) => (i === 0 ? "start" : i === cols.length - 1 ? "end" : "middle")).text(c => kindLabel(c, kinds));
      svg.selectAll("path.band").data(L, l => l.s + "|" + l.t).join("path")
        .attr("class", l => `band${hot.has(l) ? " on" : ""}${selected && !hot.has(l) ? " dim" : ""}`).attr("d", band).attr("fill", tcolor)
        .attr("data-hit", "").on("click", (ev, l) => { ev.stopPropagation(); api.select(l.s === selected ? l.t : l.s); })
        .selectAll("title").data(l => [l]).join("title").text(l => `${nodes.find(n => n.id === l.s).name} → ${nodes.find(n => n.id === l.t).name}${l.labels.length ? ": " + l.labels.slice(0, 3).join("; ") : ""}`);
      const g = svg.selectAll("g.bar").data(shown, n => n.id).join(enter => {
        const t = enter.append("g").attr("class", "bar").attr("data-hit", "").style("cursor", "pointer")
          .on("click", (ev, n) => { ev.stopPropagation(); api.select(n.id); });
        t.append("rect"); t.append("text"); t.append("title"); return t;
      });
      g.classed("sel", n => n.id === selected).classed("dim", n => !!selected && !hotN.has(n.id));
      g.select("rect").attr("x", n => pos[n.id].x).attr("y", n => pos[n.id].y).attr("width", barW).attr("height", n => pos[n.id].h).attr("fill", n => nodeColor(n));
      const last = cols.length - 1;
      g.select("text").attr("x", n => (colOf[n.id] === last && cols.length > 1 ? pos[n.id].x - 5 : pos[n.id].x + barW + 5)).attr("y", n => pos[n.id].y + pos[n.id].h / 2 + 4)
        .attr("text-anchor", n => (colOf[n.id] === last && cols.length > 1 ? "end" : "start")).attr("font-size", small ? 10 : 12)
        .attr("opacity", n => (pos[n.id].h >= 9 || hotN.has(n.id) ? 1 : 0)).text(n => trunc(n.short || n.name, small ? 12 : 22));
      g.select("title").text(n => n.name);
    },
  };
}
