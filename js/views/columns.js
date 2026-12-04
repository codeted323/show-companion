// =====================================================================
// Cross-reference columns: one column per type (People, Places, Groups,
// Ideas & events), every entry a tag, and ribbons between the columns.
// Links between two people loop out to the left of the People column.
// Tap an entry: everything unrelated disappears and the related entries
// slide together at the top of their columns, with the selection's
// ribbons lit. Tap empty space to go back. Drag to move, pinch to zoom.
// =====================================================================
import { esc, trunc, adjacency, onEmptyTap, KIND_ORDER, kindLabel, nodeColor, viewport, emptyNote } from "./common.js";

const TAG_H = 28, GAP = 6, TOP = 58, DUR = 450;

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="xref" data-scroll><svg></svg></div>`;
  const box = host.querySelector(".xref"), vp = viewport(box.querySelector("svg")), svg = vp.g;
  onEmptyTap(box, api);
  let lastSel;

  return {
    reset: () => vp.reset(),
    update({ nodes, edges, selected, kinds, panelOpen }) {
      const W = box.clientWidth || 600, small = W < 600;
      const panel = panelOpen && W > 700 ? 380 : 0;
      const cols = KIND_ORDER.filter(k => nodes.some(n => n.kind === k));
      const adj = adjacency(nodes, edges), deg = id => adj.get(id).size;
      const sel = selected && adj.has(selected) ? selected : null, nb = sel ? adj.get(sel) : null;
      const visible = sel ? nodes.filter(n => n.id === sel || nb.has(n.id)) : nodes;
      const vEdges = sel ? edges.filter(e => e.a === sel || e.b === sel) : edges;
      const kindOf = Object.fromEntries(nodes.map(n => [n.id, n.kind]));
      const hasLoops = cols[0] === "person" && vEdges.some(e => kindOf[e.a] === "person" && kindOf[e.b] === "person");
      const loopW = hasLoops ? (small ? 26 : 60) : 8;
      const usable = W - panel - loopW - 10, colW = usable / cols.length, tagW = colW - (small ? 8 : 30);
      const pos = {}, order = {};
      cols.forEach((k, ci) => {
        let list = visible.filter(n => n.kind === k);
        if (ci === 0) list.sort((a, b) => (b.id === sel) - (a.id === sel) || deg(b.id) - deg(a.id) || a.name.localeCompare(b.name));
        else {
          const bary = n => { const ys = [...adj.get(n.id)].map(o => order[o]).filter(v => v != null); return ys.length ? ys.reduce((s, v) => s + v, 0) / ys.length : 1e9; };
          list.sort((a, b) => (b.id === sel) - (a.id === sel) || bary(a) - bary(b));
        }
        list.forEach((n, i) => { order[n.id] = i; pos[n.id] = { x: loopW + ci * colW + (colW - tagW) / 2, y: TOP + i * (TAG_H + GAP), col: ci }; });
      });
      const rows = Math.max(...cols.map(k => visible.filter(n => n.kind === k).length), 1);
      const H = Math.max(box.clientHeight, TOP + rows * (TAG_H + GAP) + 20);
      vp.size(W - panel, H);
      if (sel !== lastSel) vp.reset();
      lastSel = sel;
      emptyNote(host, !nodes.length);

      const ribbon = e => {
        const a = pos[e.a], b = pos[e.b]; if (!a || !b) return "";
        const ya = a.y + TAG_H / 2, yb = b.y + TAG_H / 2;
        if (a.col === b.col) {
          const x = a.x, dx = Math.min(loopW - 4, 14 + Math.abs(ya - yb) * 0.25);
          return `M${x},${ya}C${x - dx},${ya} ${x - dx},${yb} ${x},${yb}`;
        }
        const [l, r] = a.col < b.col ? [a, b] : [b, a], yl = l === a ? ya : yb, yr = r === a ? ya : yb;
        const x1 = l.x + tagW, x2 = r.x, mx = (x1 + x2) / 2;
        return `M${x1},${yl}C${mx},${yl} ${mx},${yr} ${x2},${yr}`;
      };
      const t = svg.transition().duration(DUR);

      // Column headers: a solid bar in the column's colour.
      const colColor = k => (k === "person" ? "#e8a13a" : kinds[k]?.color || "#999");
      const hd = svg.selectAll("g.colh").data(cols, k => k).join(enter => { const g = enter.append("g").attr("class", "colh"); g.append("rect").attr("rx", 14).attr("height", 28); g.append("text"); return g; });
      hd.select("rect").attr("x", (k, i) => loopW + i * colW + (colW - tagW) / 2).attr("y", 14).attr("width", tagW).attr("fill", colColor);
      hd.select("text").attr("x", (k, i) => loopW + i * colW + (colW - tagW) / 2 + 12).attr("y", 33).text(k => kindLabel(k, kinds).toUpperCase());

      svg.selectAll("path.rib").data(vEdges, e => e.id).join(
        enter => enter.append("path").attr("class", "rib").attr("opacity", 0).attr("d", ribbon),
        upd => upd,
        exit => exit.transition(t).attr("opacity", 0).remove()
      ).attr("stroke", e => (sel ? "#fff" : e.color)).classed("on", !!sel).transition(t).attr("opacity", sel ? 0.95 : 0.4).attr("d", ribbon);

      const g = svg.selectAll("g.tag").data(visible, n => n.id).join(
        enter => {
          const tg = enter.append("g").attr("class", "tag").attr("data-hit", "").style("cursor", "pointer").attr("opacity", 0)
            .attr("transform", n => `translate(${pos[n.id].x},${pos[n.id].y})`)
            .on("click", (ev, n) => { ev.stopPropagation(); api.select(n.id); });
          tg.append("rect").attr("class", "pill").attr("rx", TAG_H / 2).attr("height", TAG_H);
          tg.append("rect").attr("class", "cap").attr("rx", TAG_H / 2).attr("height", TAG_H);
          tg.append("text").attr("y", TAG_H / 2 + 4);
          tg.append("title");
          return tg;
        },
        upd => upd,
        exit => exit.transition(t).attr("opacity", 0).remove()
      );
      g.classed("sel", n => n.id === sel).transition(t).attr("opacity", 1).attr("transform", n => `translate(${pos[n.id].x},${pos[n.id].y})`);
      const capW = small ? 10 : 16;
      g.select("rect.pill").attr("width", tagW);
      g.select("rect.cap").attr("width", capW + TAG_H / 2).attr("fill", n => nodeColor(n));
      g.select("text").attr("x", capW + TAG_H / 2 + 6).attr("font-size", small ? 11 : 13)
        .text(n => trunc(n.kind === "person" ? n.name : (n.short || n.name), Math.max(6, Math.floor((tagW - capW - TAG_H / 2 - 10) / (small ? 6.2 : 7.4)))));
      g.select("title").text(n => n.name);
    },
  };
}
