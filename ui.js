// Malé pomocné funkce pro vytváření prvků bez innerHTML
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return el;
}

export function toast(msg) {
  const t = h("div", { class: "toast" }, msg);
  document.getElementById("toasts").append(t);
  setTimeout(() => t.remove(), 3000);
}

export const kcs = (n) => Math.round(n).toLocaleString("cs-CZ") + " Kčs";

export const gameDateText = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("cs-CZ",
    { weekday: "long", day: "numeric", month: "numeric", year: "numeric" });

export function crimeLabel(n) {
  if (n < 25) return "Nízká";
  if (n < 50) return "Zvýšená";
  if (n < 75) return "Vysoká";
  return "Kritická";
}
