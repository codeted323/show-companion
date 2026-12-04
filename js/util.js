// Small shared helpers.

// Escape text before putting it into HTML. Use on ANY value from data.
export const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// "Charlotte 'Char' Keene" -> "CK", "Solo (Jimmy)" -> "S"
export const initials = name => name.replace(/\(.*?\)|'.*?'/g, "")
  .split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("");

// localStorage that never throws (private browsing, storage full, etc).
export const store = {
  get(k, fallback = null) { try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
