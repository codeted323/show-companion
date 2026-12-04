// =====================================================================
// Cross-reference columns: one column per type (People, Places, Groups,
// Ideas & events), every entry a labelled tag, and ribbons between the
// columns. Links between two people loop out to the left of the People
// column. Tap an entry: it and its ribbons light up, everything else
// dims, and the Case file opens. Scrolls if a column is long.
// =====================================================================
import { esc, trunc, adjacency, onEmptyTap, KIND_ORDER, kindLabel, nodeColor } from "./common.js";

const TAG_H = 26, GAP = 6, TOP = 46;

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="xref" data-scroll><svg></svg></div>`;
  const box = host.querySelector(".xref"), svg = d3.select(box.querySelector("svg"));
  onEmptyTap(box, api);

  return {
    update({ nodes, edges, selected, kinds, panelOpen }) {
      const W = box.clientWidth || 600, small = W < 600;
      const panel = panelOpen && W > 700 ? 380 : 0;
      const cols = KIND_ORDER.filter(k => nodes.some(n => n.kind === k));
      const adj = adjacency(nodes, edges), deg = id => adj.get(id).size;
      const loopW = cols[0] === "person" && edges.some(e => nodes.find(n => n.id === e.a)?.kind === "person" && nodes.find(n => n.id === e.b)?.kind === "person") ? (small ? 26 : 60) : 8;
      const usable = W - panel - loopW - 10, colW = usable / cols.length, tagW = colW - (small ? 10 : 34);
      const pos = {};
      // People by number of connections; other columns sorted near the people they link to.
      const order = {};
      cols.forEach((k, ci) => {
        let list = nodes.filter(n => n.kind === k);
        if (ci === 0) list.sort((a, b) => deg(b.id) - deg(a.id) || a.name.localeCompare(b.name));
        else {
          const bary = n => { const ys = [...adj.get(n.id)].map(o => order[o]).filter(v => v != null); return ys.length ? ys.reduce((s, v) => s + v, 0) / ys.length : 1e9; };
          list.sort((a, b) => bary(a) - bary(b));
        }
        list.forEach((n, i) => { order[n.id] = i; pos[n.id] = { x: loopW + ci * colW + (colW - tagW) / 2, y: TOP + i * (TAG_H + GAP), col: ci }; });
      });
      const rows = Math.max(...cols.map(k => nodes.filter(n => n.kind === k).length), 1);
      const H = Math.max(box.clientHeight, TOP + rows * (TAG_H + GAP) + 20);
      svg.attr("width", W - panel).attr("height", H);

      const sel = selected, nb = sel ? adj.get(sel) || new Set() : null;
      const ribbon = e => {
        const a = pos[e.a], b = pos[e.b]; if (!a || !b) return "";
        const ya = a.y + TAG_H / 2, yb = b.y + TAG_H / 2;
        if (a.col === b.col) { // same column: loop out to the left
          const x = a.x, dx = Math.min(loopW - 4, 14 + Math.abs(ya - yb) * 0.25);
          return `M${x},${ya}C${x - dx},${ya} ${x - dx},${yb} ${x},${yb}`;
        }
        const [l, r] = a.col < b.col ? [a, b] : [b, a], yl = l === a ? ya : yb, yr = r === a ? ya : yb;
        const x1 = l.x + tagW, x2 = r.x, mx = (x1 + x2) / 2;
        return `M${x1},${yl}C${mx},${yl} ${mx},${yr} ${x2},${yr}`;
      };
      const on = e => sel && (e.a === sel || e.b === sel);
      svg.selectAll("text.colh").data(cols).join("text").attr("class", "colh")
        .attr("x", (k, i) => loopW + i * colW + colW / 2).attr("y", 24).attr("text-anchor", "middle").text(k => kindLabel(k, kinds));
      svg.selectAll("path.rib").data(edges, e => e.id).join("path")
        .attr("class", e => `rib${on(e) ? " on" : ""}${sel && !on(e) ? " dim" : ""}`).attr("d", ribbon).attr("stroke", e => e.color);
      const g = svg.selectAll("g.tag").data(nodes, n => n.id).join(enter => {
        const t = enter.append("g").attr("class", "tag").attr("data-hit", "").style("cursor", "pointer")
          .on("click", (ev, n) => { ev.stopPropagation(); api.select(n.id); });
        t.append("rect").attr("rx", 7).attr("height", TAG_H);
        t.append("rect").attr("class", "bar").attr("width", 6).attr("height", TAG_H).attr("rx", 3);
        t.append("text").attr("x", 12).attr("y", TAG_H / 2 + 4);
        t.append("title");
        return t;
      });
      g.attr("transform", n => `translate(${pos[n.id].x},${pos[n.id].y})`)
        .classed("sel", n => n.id === sel).classed("nb", n => !!nb && nb.has(n.id)).classed("dim", n => !!sel && n.id !== sel && !nb.has(n.id));
      g.select("rect:not(.bar)").attr("width", tagW);
      g.select("rect.bar").attr("fill", n => nodeColor(n));
      g.select("text").attr("font-size", small ? 11 : 13).text(n => trunc(n.kind === "person" ? n.name : (n.short || n.name), Math.max(6, Math.floor((tagW - 16) / (small ? 6 : 7.2)))));
      g.select("title").text(n => n.name);
    },
  };
}
