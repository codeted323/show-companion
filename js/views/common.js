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
