// =====================================================================
// Storyline (narrative chart): time runs left to right, one column per
// season summary or episode you've reached. Each character (and each
// place, group or idea, dashed) is a line. Lines run together when they
// share a moment in that episode and split when they don't. Tap a line
// to trace it and open its Case file; tap a cluster for that moment.
// =====================================================================
import { esc, trunc, onEmptyTap, nodeColor, tip, viewport, emptyNote } from "./common.js";

const LINE_COLORS = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#b07aa1", "#ff9da7", "#9c755f", "#86bcb6", "#d37295", "#a0cbe8", "#8cd17d", "#ffbe7d"];

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="story-wrap"><div class="story" data-scroll><svg></svg></div></div>`;
  const wrap = host.querySelector(".story-wrap"), box = host.querySelector(".story"), vp = viewport(box.querySelector("svg")), svg = vp.g;
  const tt = tip(wrap);
  box.addEventListener("click", ev => { if (!ev.target.closest("[data-hit]") && !tt.el.hidden) { tt.hide(); ev.preventDefault(); } }, true);
  tt.el.addEventListener("click", ev => { const b = ev.target.closest("[data-pick]"); if (b) { ev.stopPropagation(); tt.hide(); api.select(b.dataset.pick); } });
  onEmptyTap(box, api);

  return {
    reset: () => vp.reset(),
    update({ nodes, selected, story, panelOpen }) {
      const W = box.clientWidth || 600, small = W < 600;
      // People only (places/ideas join in only when People is switched off), and only
      // characters seen in at least two columns, unless one is selected.
      const peopleOn = nodes.some(n => n.kind === "person");
      const pool = nodes.filter(n => (peopleOn ? n.kind === "person" : true));
      const appear = {};
      for (const c of story || []) for (const id of c.present) appear[id] = (appear[id] || 0) + 1;
      const keep = pool.filter(n => appear[n.id] >= 2 || n.id === selected);
      const byId = Object.fromEntries(keep.map(n => [n.id, n]));
      const cols = story || [];
      const left = small ? 96 : 150, colW = small ? 84 : Math.max(96, Math.min(150, (W - left - 160) / Math.max(1, cols.length)));
      const lineGap = small ? 13 : 15, groupGap = small ? 20 : 26, top = 54;
      // Per column: connected groups of the characters present, ordered to keep lines straight.
      let prevY = {};
      const layout = cols.map((col, ci) => {
        const present = col.present.filter(id => byId[id]);
        // Tight groups for this moment: label propagation over who is linked to whom here.
        // Weighted: sharing scenes counts more than a passing mention.
        const nbr = Object.fromEntries(present.map(id => [id, []]));
        for (const [a, b, , w = 1] of col.pairs) if (nbr[a] && nbr[b]) { nbr[a].push([b, w]); nbr[b].push([a, w]); }
        const lab = Object.fromEntries(present.map(id => [id, id]));
        const order = [...present].sort((a, b) => nbr[b].length - nbr[a].length || a.localeCompare(b));
        for (let it = 0; it < 8; it++) for (const id of order) {
          const c = {}; for (const [o, w] of nbr[id]) c[lab[o]] = (c[lab[o]] || 0) + w;
          const best = Object.entries(c).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
          if (best) lab[id] = best[0];
        }
        const groups = {};
        for (const id of present) (groups[lab[id]] ||= []).push(id);
        // Keep groups small enough to read: split big ones by storyline (timeline).
        for (const [k, g] of Object.entries(groups)) if (g.length > 7) {
          delete groups[k];
          for (const id of g) (groups[k + ":" + (byId[id].tl || 0)] ||= []).push(id);
        }
        const rank = id => (prevY[id] != null ? prevY[id] : 1e6 + (byId[id].kind === "person" ? 0 : 5e5) + (byId[id].tl || 0) * 1e5);
        const gl = Object.values(groups).map(g => g.sort((a, b) => rank(a) - rank(b)))
          .sort((a, b) => a.reduce((s, x) => s + rank(x), 0) / a.length - b.reduce((s, x) => s + rank(x), 0) / b.length);
        let y = top; const ys = {}, boxes = [];
        for (const g of gl) {
          const y0 = y; for (const id of g) { ys[id] = y; y += lineGap; }
          if (g.length > 1) boxes.push({ ci, y0: y0 - lineGap / 2, y1: y - lineGap / 2, ids: g, col });
          y += groupGap - lineGap;
        }
        prevY = { ...prevY, ...ys };
        return { x: left + ci * colW + colW / 2, ys, boxes, col };
      });
      const H = Math.max(box.clientHeight, ...layout.map(l => Math.max(top, ...Object.values(l.ys)) + 40));
      const Wd = left + cols.length * colW + (small ? 70 : 140);
      vp.size(Math.max(W, Wd), H); emptyNote(host, !keep.length);

      // Column headers.
      svg.selectAll("g.sh").data(layout, l => l.col.label).join(enter => { const g = enter.append("g").attr("class", "sh"); g.append("text").attr("class", "t1"); g.append("text").attr("class", "t2"); g.append("line"); return g; })
        .call(g => { g.select(".t1").attr("x", l => l.x).attr("y", 18).attr("text-anchor", "middle").text(l => l.col.short);
          g.select(".t2").attr("x", l => l.x).attr("y", 34).attr("text-anchor", "middle").text(l => trunc(l.col.title, small ? 11 : 18));
          g.select("line").attr("x1", l => l.x).attr("x2", l => l.x).attr("y1", 42).attr("y2", H - 10); });

      // Moment clusters (tap for a scene card).
      const allBoxes = layout.flatMap(l => l.boxes.map(b => ({ ...b, x: l.x })));
      svg.selectAll("rect.moment").data(allBoxes, b => b.col.label + b.ids.join()).join("rect").attr("class", "moment").attr("data-hit", "")
        .attr("x", b => b.x - 16).attr("y", b => b.y0 - 2).attr("width", 32).attr("height", b => b.y1 - b.y0 + 4).attr("rx", 10)
        .on("click", (ev, b) => {
          ev.stopPropagation();
          const inside = b.col.pairs.filter(([a, c]) => b.ids.includes(a) && b.ids.includes(c));
          const texts = [...new Set(inside.map(p => p[2]).filter(Boolean))].slice(0, 3);
          const times = [...new Set(inside.flatMap(p => p[4] || []))].sort((x, y) => parseInt(x.replace(/\D/g, "")) - parseInt(y.replace(/\D/g, ""))).slice(0, 8);
          const hr = wrap.getBoundingClientRect();
          tt.show(`<div class="sc-h">${esc(b.col.short)}${b.col.title ? " · " + esc(b.col.title) : ""}</div>
            <div class="sc-who">${b.ids.map(id => `<button type="button" data-pick="${esc(id)}">${esc(byId[id].name)}</button>`).join("")}</div>
            ${times.length ? `<div class="sc-t">In scenes together at ${times.map(esc).join(", ")}</div>` : ""}
            <ul>${texts.map(t => `<li>${esc(trunc(t, 140))}</li>`).join("")}</ul>`, ev.clientX - hr.left, ev.clientY - hr.top);
        });

      // One path per line: smooth through each column it appears in; dashed across gaps.
      const ids = keep.filter(n => layout.some(l => l.ys[n.id] != null)).map(n => n.id);
      const color = id => (byId[id].kind === "person" ? LINE_COLORS[ids.indexOf(id) % LINE_COLORS.length] : nodeColor(byId[id]));
      const lines = ids.map(id => {
        const pts = layout.map((l, ci) => (l.ys[id] != null ? { x: l.x, y: l.ys[id], ci } : null)).filter(Boolean);
        let d = "", gaps = "";
        pts.forEach((p, i) => {
          if (!i) { d += `M${p.x - 14},${p.y}L${p.x},${p.y}`; return; }
          const q = pts[i - 1], mx = (q.x + p.x) / 2, seg = `C${mx},${q.y} ${mx},${p.y} ${p.x},${p.y}`;
          if (p.ci === q.ci + 1) d += seg; else { gaps += `M${q.x},${q.y}${seg}`; d += `M${p.x},${p.y}`; }
        });
        const e = pts.at(-1); d += `L${e.x + 14},${e.y}`;
        return { id, d, gaps, first: pts[0], last: e };
      });
      const sel = selected;
      const lg = svg.selectAll("g.sl").data(lines, l => l.id).join(enter => {
        const g = enter.append("g").attr("class", "sl").attr("data-hit", "").style("cursor", "pointer")
          .on("click", (ev, l) => { ev.stopPropagation(); tt.hide(); api.select(l.id); });
        g.append("path").attr("class", "gap"); g.append("path").attr("class", "hitp"); g.append("path").attr("class", "ln");
        g.append("text").attr("class", "lab0"); g.append("text").attr("class", "lab1"); return g;
      });
      lg.classed("sel", l => l.id === sel).classed("dim", l => !!sel && l.id !== sel).classed("concept", l => byId[l.id].kind !== "person");
      lg.select(".ln").attr("d", l => l.d).attr("stroke", l => color(l.id));
      lg.select(".hitp").attr("d", l => l.d);
      lg.select(".gap").attr("d", l => l.gaps).attr("stroke", l => color(l.id));
      const nm = l => trunc(byId[l.id].short || byId[l.id].name, small ? 11 : 16);
      lg.select(".lab0").attr("x", l => l.first.x - 18).attr("y", l => l.first.y + 4).attr("text-anchor", "end").text(nm).attr("fill", l => color(l.id))
        .attr("opacity", l => (l.first.ci === 0 || l.id === sel || !sel ? 1 : 0.15));
      lg.select(".lab1").attr("x", l => l.last.x + 18).attr("y", l => l.last.y + 4).text(nm).attr("fill", l => color(l.id));
      if (sel) lg.filter(l => l.id === sel).raise();
    },
  };
}
