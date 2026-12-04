// =====================================================================
// map.js: the "case board". Built with D3 (loaded in index.html).
//
// Two SHAPES (Circle / Lateral), each with two MODES:
//   OVERVIEW (nothing selected)
//     circle:  everyone on a ring in groups; ribbons bend toward the centre
//     lateral: groups in columns side by side; ribbons run between columns
//   FOCUS (something selected)
//     circle:  selected in the centre, direct links on an inner ring,
//              second-degree faded on an outer ring
//     lateral: selected in the middle, linked people in a column on the
//              left, linked places/groups/ideas on the right,
//              second-degree faded in outer columns
// Everything animates between layouts. Drag to pan, pinch/scroll to zoom.
//
// update({ nodes, edges, selected, shape })
//   nodes: [{ id, kind: "person"|"place"|"group"|"idea", name, short, initials, group, color }]
//   edges: [{ id, a, b, color, label }]
//   shape: "circle" | "lateral"
// =====================================================================

const DUR = 650;

export function createMap(svgEl, { onSelect, onBackground = () => {} }) {
  const d3 = window.d3;
  const svg = d3.select(svgEl);
  const root = svg.append("g").attr("class", "root");
  const gE = root.append("g").attr("class", "edges");
  const gEL = root.append("g").attr("class", "edge-labels");
  const gN = root.append("g").attr("class", "nodes");
  const zoom = d3.zoom().scaleExtent([0.5, 4]).on("zoom", e => root.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  // A tap on empty space (node taps stop here first; drags don't count as taps).
  svg.on("click", ev => { if (!ev.defaultPrevented) onBackground(); });
  let last = null;

  // A ribbon: a curved band from s to t, ws wide at s and wt wide at t, bent through c.
  // Same path structure everywhere, so D3 can animate between any two layouts.
  function ribbon(s, t, ws, wt, c) {
    const dx = t.x - s.x, dy = t.y - s.y, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len, f = n => n.toFixed(1);
    return `M${f(s.x + nx * ws)},${f(s.y + ny * ws)}Q${f(c.x)},${f(c.y)} ${f(t.x + nx * wt)},${f(t.y + ny * wt)}`
      + `L${f(t.x - nx * wt)},${f(t.y - ny * wt)}Q${f(c.x)},${f(c.y)} ${f(s.x - nx * ws)},${f(s.y - ny * ws)}Z`;
  }

  // Spread n items evenly between -h and +h.
  const spread = (n, h) => Array.from({ length: n }, (_, i) => n === 1 ? 0 : -h + (2 * h * i) / (n - 1));

  function layout({ nodes, edges, selected, shape }, W, H) {
    const small = W < 520, pos = {};
    const adj = new Map(nodes.map(n => [n.id, new Set()]));
    for (const e of edges) { adj.get(e.a)?.add(e.b); adj.get(e.b)?.add(e.a); }
    const deg = id => adj.get(id).size;
    const groups = [...new Set(nodes.map(n => n.group))].sort();
    const kindOrder = { person: 0, place: 1, group: 2, idea: 3 };
    const byGroup = g => nodes.filter(n => n.group === g).sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || deg(b.id) - deg(a.id));
    const focus = selected && adj.has(selected);

    // ---------- OVERVIEW ----------
    if (!focus && shape === "lateral") {
      const xs = spread(groups.length, W / 2 - (small ? 70 : 150));
      groups.forEach((g, gi) => {
        const col = byGroup(g), ys = spread(col.length, Math.min(H / 2 - 44, col.length * 14));
        const side = gi === groups.length - 1 && groups.length > 1 ? "right" : "left";
        col.forEach((n, i) => pos[n.id] = { x: xs[gi], y: ys[i], ring: 1, op: 1, r: small ? 6 : 8, label: side, col: gi });
      });
      return { pos, mode: "overview" };
    }
    if (!focus) {
      const R = Math.min(W, H) / 2 - (small ? 84 : 120);
      const ordered = groups.flatMap(byGroup), gap = 0.6, slots = ordered.length + gap * groups.length;
      let k = 0, prev = null;
      for (const n of ordered) {
        if (n.group !== prev) { k += gap; prev = n.group; }
        const a = (k / slots) * 2 * Math.PI - Math.PI / 2; k++;
        pos[n.id] = { x: R * Math.cos(a), y: R * Math.sin(a), a, ring: 1, op: 1, r: n.kind === "person" ? 10 : 8, label: "radial" };
      }
      return { pos, mode: "overview" };
    }

    // ---------- FOCUS ----------
    const first = [...adj.get(selected)];
    const second = new Set();
    for (const f of first) for (const s of adj.get(f)) if (s !== selected && !first.includes(s)) second.add(s);
    const node = id => nodes.find(n => n.id === id);
    const colorOf = id => edges.find(e => (e.a === selected && e.b === id) || (e.b === selected && e.a === id))?.color || "";
    first.sort((a, b) => kindOrder[node(a).kind] - kindOrder[node(b).kind] || colorOf(a).localeCompare(colorOf(b)) || a.localeCompare(b));

    if (shape === "lateral") {
      pos[selected] = { x: 0, y: 0, ring: 0, op: 1, r: 26, label: "above" };
      const left = first.filter(id => node(id).kind === "person"), right = first.filter(id => node(id).kind !== "person");
      // if everything is on one side, split it so both columns get used
      if (!left.length && right.length > 1) left.push(...right.splice(0, Math.floor(right.length / 2)));
      if (!right.length && left.length > 1) right.push(...left.splice(Math.ceil(left.length / 2)));
      const X1 = W / 2 * (small ? 0.42 : 0.42), X2 = W / 2 - (small ? 22 : 60), hy = n => Math.min(H / 2 - 40, n * (small ? 34 : 40));
      const place = (ids, x, side) => spread(ids.length, hy(ids.length)).forEach((y, i) =>
        pos[ids[i]] = { x, y, ring: 1, op: 1, r: small ? 12 : 14, label: small ? "below" : side });
      place(left, -X1, "left"); place(right, X1, "right");
      const l2 = [], r2 = [];
      for (const id of second) {
        const parents = [...adj.get(id)].filter(p => pos[p]?.ring === 1);
        (parents.reduce((s, p) => s + pos[p].x, 0) < 0 ? l2 : r2).push(id);
      }
      const avgY = id => { const ps = [...adj.get(id)].filter(p => pos[p]?.ring === 1); return ps.reduce((s, p) => s + pos[p].y, 0) / ps.length; };
      for (const [ids, x, side] of [[l2, -X2, "left"], [r2, X2, "right"]]) {
        ids.sort((a, b) => avgY(a) - avgY(b));
        spread(ids.length, Math.min(H / 2 - 24, ids.length * 13)).forEach((y, i) =>
          pos[ids[i]] = { x, y, ring: 2, op: 0.5, r: 6, label: small ? "none" : (side === "left" ? "faintR" : "faintL") });
      }
    } else {
      const k1 = small ? 0.7 : 0.6, R1x = (W / 2 - 50) * k1, R1y = (H / 2 - 50) * k1, R2x = W / 2 - 34, R2y = H / 2 - 46;
      pos[selected] = { x: 0, y: 0, a: 0, ring: 0, op: 1, r: 26, label: "above" };
      first.forEach((id, i) => {
        const a = (i / first.length) * 2 * Math.PI - Math.PI / 2;
        pos[id] = { x: R1x * Math.cos(a), y: R1y * Math.sin(a), a, ring: 1, op: 1, r: 15, label: "below" };
      });
      for (const id of second) {
        const ps = [...adj.get(id)].filter(p => pos[p]?.ring === 1);
        const a = Math.atan2(ps.reduce((s, p) => s + Math.sin(pos[p].a), 0), ps.reduce((s, p) => s + Math.cos(pos[p].a), 0));
        pos[id] = { x: R2x * Math.cos(a), y: R2y * Math.sin(a), a, ring: 2, op: 0.5, r: 7, label: small ? "none" : "faint" };
      }
      const ring2 = [...second].sort((p, q) => pos[p].a - pos[q].a);
      for (let i = 1; i < ring2.length; i++) {
        const p = pos[ring2[i - 1]], q = pos[ring2[i]];
        if (q.a - p.a < 0.16) { q.a = p.a + 0.16; q.x = R2x * Math.cos(q.a); q.y = R2y * Math.sin(q.a); }
      }
    }
    nodes.forEach((n, i) => {
      if (pos[n.id]) return;
      const a = (i / nodes.length) * 2 * Math.PI;
      pos[n.id] = { x: W * Math.cos(a), y: H * Math.sin(a), a, ring: 3, op: 0, r: 4, label: "none" };
    });
    return { pos, mode: "focus" };
  }

  // Where a ribbon bends.
  function bend(s, d, mode, shape, isEgo) {
    const mx = (s.x + d.x) / 2, my = (s.y + d.y) / 2;
    if (mode === "overview" && shape === "circle") return { x: mx * 0.18, y: my * 0.18 };
    if (mode === "overview") {
      if (Math.abs(s.x - d.x) < 1) { // same column: bulge sideways into the gap
        const dir = s.col === 0 ? 1 : s.col === undefined ? 1 : (s.x > 0 ? -1 : 1);
        return { x: s.x + dir * Math.min(140, Math.abs(s.y - d.y) * 0.5 + 20), y: my };
      }
      return { x: mx, y: (s.y + d.y) / 2 + (d.y - s.y) * 0.0 };
    }
    const dx = d.x - s.x, dy = d.y - s.y;
    return { x: mx - dy * (isEgo ? 0.1 : 0.15), y: my + dx * (isEgo ? 0.1 : 0.15) };
  }

  function update(data) {
    last = data;
    const W = svgEl.clientWidth || 600, H = svgEl.clientHeight || 500, small = W < 520;
    const shape = data.shape || "circle";
    const { pos, mode } = layout({ ...data, shape }, W, H);
    const t = svg.transition().duration(DUR);
    svg.attr("viewBox", `${-W / 2} ${-H / 2} ${W} ${H}`);
    svg.transition().duration(DUR).call(zoom.transform, d3.zoomIdentity);
    const sel = data.selected;

    // ---- ribbons ----
    const edgeShape = e => {
      let s = pos[e.a], d = pos[e.b];
      const ego = mode === "focus" && (e.a === sel || e.b === sel);
      if (ego && e.b === sel) [s, d] = [d, s];
      const c = bend(s, d, mode, shape, ego);
      return ego ? ribbon(s, d, 9, 3, c) : ribbon(s, d, mode === "overview" ? 1 : 0.8, mode === "overview" ? 1 : 0.8, c);
    };
    const edgeOp = e => {
      if (mode === "overview") return 0.55;
      if (e.a === sel || e.b === sel) return 0.85;
      const ra = pos[e.a].ring, rb = pos[e.b].ring;
      return ra === 3 || rb === 3 ? 0 : ra === 1 && rb === 1 ? 0.25 : 0.14;
    };
    gE.selectAll("path").data(data.edges, e => e.id).join(
      enter => enter.append("path").attr("d", edgeShape).attr("fill", e => e.color).attr("opacity", 0),
      upd => upd,
      exit => exit.transition(t).attr("opacity", 0).remove()
    ).transition(t).attr("d", edgeShape).attr("fill", e => e.color).attr("opacity", edgeOp);

    // ---- relationship labels on the selected node's ribbons ----
    const egoEdges = mode === "focus" ? data.edges.filter(e => e.a === sel || e.b === sel) : [];
    const underName = small || shape === "lateral";
    gEL.selectAll("text").data(egoEdges, e => e.id).join(
      enter => enter.append("text").attr("opacity", 0).attr("class", "elabel"),
      upd => upd,
      exit => exit.transition(t).attr("opacity", 0).remove()
    ).text(e => { const n = small ? 18 : 26; return e.label.length > n ? e.label.slice(0, n - 1) + "…" : e.label; })
      .transition(t).attr("opacity", 1).attr("font-size", small ? 10 : 12)
      .attr("text-anchor", e => {
        if (!underName || small) return "middle";
        const o = e.a === sel ? pos[e.b] : pos[e.a]; return o.x < 0 ? "end" : "start";
      })
      .attr("x", e => {
        const o = e.a === sel ? pos[e.b] : pos[e.a];
        if (small) return o.x;
        return underName ? o.x + (o.x < 0 ? -(o.r + 8) : o.r + 8) : o.x * 0.55;
      })
      .attr("y", e => {
        const o = e.a === sel ? pos[e.b] : pos[e.a];
        if (small) return o.y + o.r + 28;
        return underName ? o.y + 19 : o.y * 0.55 + 4;
      });

    // ---- nodes ----
    const shapePath = n => {
      const r = pos[n.id].r;
      if (n.kind === "person") return `M${-r},0a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
      if (n.kind === "place") { const q = r * 0.95; return `M${-q},${-q}L${q},${-q}L${q},${q}L${-q},${q}Z`; }
      if (n.kind === "group") return d3.range(6).map(i => { const a = Math.PI / 3 * i; return `${i ? "L" : "M"}${(r * 1.12 * Math.cos(a)).toFixed(1)},${(r * 1.12 * Math.sin(a)).toFixed(1)}`; }).join("") + "Z";
      return `M0,${-r * 1.25}L${r * 1.25},0L0,${r * 1.25}L${-r * 1.25},0Z`;
    };
    const nodeG = gN.selectAll("g.node").data(data.nodes, n => n.id).join(enter => {
      const g = enter.append("g").attr("transform", n => `translate(${pos[n.id].x},${pos[n.id].y})`).attr("opacity", 0)
        .style("cursor", "pointer").on("click", (ev, n) => { ev.stopPropagation(); onSelect(n.id); });
      g.append("path").attr("class", "shape").attr("d", shapePath);
      g.append("text").attr("class", "ini").attr("text-anchor", "middle");
      g.append("text").attr("class", "name");
      g.append("title");
      return g;
    });
    nodeG.attr("class", n => `node ${n.kind} grp-${n.group}${n.id === sel ? " sel" : ""}`);
    nodeG.select("title").text(n => n.name);
    nodeG.select("path.shape").style("fill", n => n.color || null).transition(t).attr("d", shapePath);
    nodeG.select("text.ini").text(n => n.kind === "person" ? n.initials : "")
      .transition(t).attr("y", n => pos[n.id].r > 12 ? 5 : 3.5).attr("font-size", n => pos[n.id].r > 20 ? 16 : pos[n.id].r > 11 ? 11 : 0);
    const anchor = p => p.label === "radial" ? (Math.cos(p.a) < 0 ? "end" : "start")
      : (p.label === "left" || p.label === "faintL") ? "end" : (p.label === "right" || p.label === "faintR") ? "start" : "middle";
    nodeG.select("text.name").text(n => pos[n.id].ring === 0 ? n.name : n.short)
      .transition(t)
      .attr("opacity", n => pos[n.id].label === "none" ? 0 : 1)
      .attr("text-anchor", n => anchor(pos[n.id]))
      .attr("transform", n => {
        const p = pos[n.id];
        if (p.label === "radial") {
          const deg = p.a * 180 / Math.PI, flip = Math.cos(p.a) < 0;
          return `rotate(${flip ? deg + 180 : deg}) translate(${flip ? -(p.r + 6) : p.r + 6},4)`;
        }
        if (p.label === "left" || p.label === "faintL") return `rotate(0) translate(${-(p.r + 6)},4)`;
        if (p.label === "right" || p.label === "faintR") return `rotate(0) translate(${p.r + 6},4)`;
        if (p.label === "above") return `rotate(0) translate(0,${-p.r - 10})`;
        return `rotate(0) translate(0,${p.r + 15})`;
      })
      .attr("font-size", n => { const p = pos[n.id]; return p.ring === 0 ? 18 : /faint/.test(p.label) ? 11 : small && mode === "overview" ? 11 : 12; });
    nodeG.transition(t).attr("transform", n => `translate(${pos[n.id].x},${pos[n.id].y})`).attr("opacity", n => pos[n.id].op)
      .style("pointer-events", n => pos[n.id].op === 0 ? "none" : "auto");

    nodeG.on("mouseenter", (ev, n) => {
      if (mode !== "overview") return;
      gE.selectAll("path").attr("opacity", e => e.a === n.id || e.b === n.id ? 0.95 : 0.08);
    }).on("mouseleave", () => { if (mode === "overview") gE.selectAll("path").attr("opacity", 0.55); });
  }

  return { update, redraw: () => last && update(last) };
}
