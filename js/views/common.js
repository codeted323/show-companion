// Shared helpers for the map views.
import { esc } from "../util.js";
export { esc };

export const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// Column order and labels used by Columns, Flow, Arcs and Matrix.
export const KIND_ORDER = ["person", "place", "group", "idea"];
export const kindLabel = (k, kinds) => (k === "person" ? "People" : kinds[k]?.label || k);

// Colour for a node: concepts carry their kind colour; people use their timeline.
export const nodeColor = n => n.color || (n.tl === 1 ? "#d49a5c" : "#5fb0a5");

// Map of id -> Set of neighbour ids.
export function adjacency(nodes, edges) {
  const adj = new Map(nodes.map(n => [n.id, new Set()]));
  for (const e of edges) { adj.get(e.a)?.add(e.b); adj.get(e.b)?.add(e.a); }
  return adj;
}

// Wire a tap on empty space to api.back(), ignoring taps on anything marked [data-hit].
export function onEmptyTap(el, api) {
  el.addEventListener("click", ev => {
    if (ev.defaultPrevented || ev.target.closest("[data-hit]")) return;
    api.back();
  });
}

// A small floating note inside a view (tooltips, scene cards).
export function tip(host) {
  const d = document.createElement("div");
  d.className = "vtip"; d.hidden = true; host.appendChild(d);
  return {
    show(html, x, y) {
      d.innerHTML = html; d.hidden = false;
      const hw = host.clientWidth, w = d.offsetWidth;
      d.style.left = Math.max(6, Math.min(x + 12, hw - w - 6)) + "px";
      d.style.top = Math.max(6, y + 12) + "px";
    },
    hide() { d.hidden = true; },
    el: d,
  };
}

// Pan and zoom for an SVG view: drag (or one finger) to move, pinch or Ctrl+wheel to zoom,
// plain wheel / trackpad scroll to pan. Returns { g, size(w, h), reset() }; draw into g.
export function viewport(svgEl) {
  const d3 = window.d3;
  const svg = d3.select(svgEl).attr("width", "100%").attr("height", "100%");
  const g = svg.append("g").attr("class", "vp");
  const zoom = d3.zoom().scaleExtent([0.35, 3])
    .extent(() => [[0, 0], [svgEl.clientWidth || 1, svgEl.clientHeight || 1]])
    .filter(ev => (ev.type === "wheel" ? ev.ctrlKey : !ev.button))
    .on("zoom", e => g.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  svgEl.addEventListener("wheel", ev => {
    if (ev.ctrlKey) return;
    ev.preventDefault();
    const k = d3.zoomTransform(svgEl).k;
    svg.call(zoom.translateBy, -ev.deltaX / k, -ev.deltaY / k);
  }, { passive: false });
  return {
    g,
    size(w, h) {
      const W = svgEl.clientWidth || w, H = svgEl.clientHeight || h;
      zoom.translateExtent([[-30, -30], [Math.max(w, W) + 30, Math.max(h, H) + 30]]);
      svg.call(zoom.translateBy, 0, 0); // re-clamp inside the new bounds
    },
    reset() { svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity); },
  };
}

// A friendly message when a view has nothing to draw yet.
export function emptyNote(host, show, text) {
  let n = host.querySelector(".vempty");
  if (!n) { n = document.createElement("p"); n.className = "vempty"; host.appendChild(n); }
  n.hidden = !show; n.textContent = text || "Nothing to show here yet at this point in the story. Move the time forward, or turn more types on in the Show menu.";
}
