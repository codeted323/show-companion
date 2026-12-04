// =====================================================================
// Case board: an investigation wall. People are photo cards, places,
// groups and ideas are pinned index cards, and connections are coloured
// yarn: red between people, blue to places, yellow to groups, green to
// ideas. Tap a card: the board zooms in on it and its connections, and
// the Case file opens. Tap empty space: close the file, then zoom out.
// Drag a card to move it; its yarn follows, and the spot is remembered
// (per show, in this browser). "Tidy" puts every card back.
// =====================================================================
import { esc, trunc, adjacency, onEmptyTap } from "./common.js";
import { store } from "../util.js";

const YARN = { person: "#e0483a", place: "#3d82e6", group: "#e3b23c", idea: "#4caf62" };
const TAPE = { place: "Location", group: "Group", idea: "Theory" };
const PW = 112, PH = 142, CW = 128, CH = 78; // card sizes

export function create(host, api) {
  const d3 = window.d3;
  host.innerHTML = `<div class="cb" data-board>
      <div class="cb-world"><svg class="cb-yarn"></svg><div class="cb-cards"></div></div>
      <div class="cb-zoom" data-hit><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit">Fit</button><button type="button" data-z="tidy" title="Put moved cards back">Tidy</button></div>
    </div>`;
  const wrap = host.querySelector(".cb"), world = host.querySelector(".cb-world");
  const svg = d3.select(host.querySelector(".cb-yarn")), cards = host.querySelector(".cb-cards");
  let pos = {}, off = { x: 0, y: 0 }, sig = "", size = { w: 800, h: 600 }, last = null, lastSel = undefined, lastPanel = false;
  const key = "boardPos:" + api.showId();
  let saved = store.get(key, {}); // card id -> { x, y } in layout space, for cards you've moved

  const zoom = d3.zoom().scaleExtent([0.12, 2.5]).on("zoom", e => {
    world.style.transform = `translate(${e.transform.x}px,${e.transform.y}px) scale(${e.transform.k})`;
  });
  d3.select(wrap).call(zoom).on("dblclick.zoom", null);
  onEmptyTap(wrap, api);
  host.querySelector(".cb-zoom").addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const s = d3.select(wrap).transition().duration(300);
    if (b.dataset.z === "in") s.call(zoom.scaleBy, 1.4);
    else if (b.dataset.z === "out") s.call(zoom.scaleBy, 1 / 1.4);
    else if (b.dataset.z === "tidy") { saved = {}; store.set(key, saved); sig = ""; if (last) this_.update(last); }
    else frame(null, true);
  });

  // Lay the board out once per set of cards (force layout, run to rest).
  function layout(nodes, edges) {
    const sim = nodes.map((n, i) => {
      const a = i * 2.399, r = 60 + 22 * Math.sqrt(i);
      const cx = n.group === 0 ? -380 : n.group === 2 ? 520 : 60;
      const sv = saved[n.id];
      return sv ? { id: n.id, n, x: sv.x, y: sv.y, fx: sv.x, fy: sv.y } : { id: n.id, n, x: cx + r * Math.cos(a), y: r * Math.sin(a) };
    });
    const byId = Object.fromEntries(sim.map(s => [s.id, s]));
    const links = edges.filter(e => byId[e.a] && byId[e.b]).map(e => ({ source: e.a, target: e.b }));
    const s = d3.forceSimulation(sim)
      .force("link", d3.forceLink(links).id(d => d.id).distance(200).strength(0.35))
      .force("charge", d3.forceManyBody().strength(-1100))
      .force("collide", d3.forceCollide(95))
      .force("x", d3.forceX(d => (d.n.group === 0 ? -380 : d.n.group === 2 ? 520 : 60)).strength(0.06))
      .force("y", d3.forceY(0).strength(0.05))
      .stop();
    for (let i = 0; i < 360; i++) s.tick();
    const xs = sim.map(d => d.x), ys = sim.map(d => d.y), pad = 160;
    const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
    size = { w: Math.max(...xs) - minX + pad, h: Math.max(...ys) - minY + pad };
    off = { x: minX, y: minY };
    pos = Object.fromEntries(sim.map(d => [d.id, { x: d.x - minX, y: d.y - minY }]));
  }

  function build(nodes) {
    world.style.width = size.w + "px"; world.style.height = size.h + "px";
    svg.attr("width", size.w).attr("height", size.h);
    cards.innerHTML = nodes.map(n => {
      const p = pos[n.id], pin = `<i class="pin" style="background:${YARN[n.kind]}"></i>`;
      if (n.kind === "person") {
        return `<button type="button" class="pcard tl${n.tl || 0}" data-hit data-id="${esc(n.id)}" style="left:${p.x - PW / 2}px;top:${p.y - PH / 2}px">${pin}
          <span class="ph">${api.avatar(n.person)}</span><span class="cap">${esc(trunc(n.name, 22))}</span><span class="st">${esc(trunc(n.role || "", 30))}</span></button>`;
      }
      return `<button type="button" class="icard k-${n.kind}" data-hit data-id="${esc(n.id)}" style="left:${p.x - CW / 2}px;top:${p.y - CH / 2}px">${pin}
        <span class="tape" style="background:${YARN[n.kind]}">${esc(TAPE[n.kind] || n.kind)}</span><span class="cap">${esc(n.name)}</span></button>`;
    }).join("");
    cards.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); api.select(b.dataset.id); }));
    // Drag a card: it moves, its yarn follows, and the new spot is saved.
    d3.selectAll(cards.querySelectorAll("[data-id]")).call(d3.drag()
      .clickDistance(5)
      .on("start", function () { this.classList.add("dragging"); })
      .on("drag", function (ev) {
        const id = this.dataset.id, k = d3.zoomTransform(wrap).k, p = pos[id];
        p.x += ev.dx / k; p.y += ev.dy / k;
        const w = this.offsetWidth, h = this.offsetHeight;
        this.style.left = p.x - w / 2 + "px"; this.style.top = p.y - h / 2 + "px";
        drawYarn();
      })
      .on("end", function () {
        this.classList.remove("dragging");
        const id = this.dataset.id;
        saved[id] = { x: pos[id].x + off.x, y: pos[id].y + off.y }; store.set(key, saved);
      }));
  }

  // Zoom the camera to a card and its connections (or to the whole board).
  function frame(sel, animate) {
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const panel = last?.panelOpen ? (W > 700 ? 380 : 0) : 0, panelH = last?.panelOpen && W <= 700 ? H * 0.55 : 0;
    let ids = Object.keys(pos);
    if (sel && pos[sel]) ids = [sel, ...last.edges.filter(e => e.a === sel || e.b === sel).map(e => (e.a === sel ? e.b : e.a))];
    const xs = ids.map(i => pos[i].x), ys = ids.map(i => pos[i].y), m = 110;
    const x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m;
    const vw = W - panel, vh = H - panelH;
    const k = Math.min(1.6, vw / (x1 - x0), vh / (y1 - y0));
    const t = d3.zoomIdentity.translate(vw / 2 - k * (x0 + x1) / 2, vh / 2 - k * (y0 + y1) / 2).scale(k);
    (animate ? d3.select(wrap).transition().duration(650) : d3.select(wrap)).call(zoom.transform, t);
  }

  function yarn(e, sel) {
    const a = pos[e.a], b = pos[e.b];
    const sag = Math.min(80, Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
    const kind = last.kindOf[e.a] === "person" && last.kindOf[e.b] === "person" ? "person" : (last.kindOf[e.a] !== "person" ? last.kindOf[e.a] : last.kindOf[e.b]);
    const on = sel && (e.a === sel || e.b === sel);
    return { d: `M${a.x},${a.y - 60}Q${(a.x + b.x) / 2},${(a.y + b.y) / 2 - 60 + sag} ${b.x},${b.y - 60}`, color: YARN[kind] || YARN.person, on, dim: sel && !on };
  }

  function drawYarn() {
    if (!last) return;
    const sel = last.selected;
    const ys = last.edges.filter(e => pos[e.a] && pos[e.b]).map(e => ({ e, ...yarn(e, sel) }));
    svg.selectAll("path.yarn").data(ys, d => d.e.id).join("path").attr("class", d => `yarn${d.on ? " on" : ""}${d.dim ? " dim" : ""}`)
      .attr("d", d => d.d).attr("stroke", d => d.color);
    svg.selectAll("text.ylab").data(ys.filter(d => d.on), d => d.e.id).join("text").attr("class", "ylab")
      .attr("x", d => (pos[d.e.a].x + pos[d.e.b].x) / 2).attr("y", d => (pos[d.e.a].y + pos[d.e.b].y) / 2 - 52)
      .attr("text-anchor", "middle").text(d => trunc(d.e.label, 28));
  }

  const this_ = {
    reset: () => frame(null, true),
    update(data) {
      last = { ...data, kindOf: Object.fromEntries(data.nodes.map(n => [n.id, n.kind])) };
      const s = data.nodes.map(n => n.id).join(",") + "|" + data.edges.length;
      const fresh = s !== sig;
      if (fresh) { sig = s; layout(data.nodes, data.edges); build(data.nodes); }
      const sel = data.selected, adj = adjacency(data.nodes, data.edges), nb = sel ? adj.get(sel) || new Set() : null;
      drawYarn();
      cards.querySelectorAll("[data-id]").forEach(c => {
        const id = c.dataset.id;
        c.classList.toggle("sel", id === sel);
        c.classList.toggle("dim", !!sel && id !== sel && !nb.has(id));
      });
      if (fresh || sel !== lastSel || data.panelOpen !== lastPanel) frame(sel, !fresh);
      lastSel = sel; lastPanel = data.panelOpen;
    },
  };
  return this_;
}
