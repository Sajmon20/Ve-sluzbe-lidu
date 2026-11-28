import { db } from "../firebase.js";
import { doc, getDoc, getDocs, updateDoc, collection } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { h, kcs, gameDateText, crimeLabel } from "../ui.js";
import { TERRITORIES } from "../../data/stations.js";

export async function render(root, ctx) {
  root.replaceChildren(h("p", { class: "loading" }, "Načítání hry…"));
  const ref = doc(db, "games", ctx.params.id);
  let game, stations;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("Hra neexistuje.");
    game = snap.data();
    stations = (await getDocs(collection(ref, "stations"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    root.replaceChildren(h("main", { class: "page" }, h("p", { class: "empty" }, "Hru se nepodařilo otevřít: " + e.message),
      h("button", { class: "btn ghost", onclick: () => ctx.go("games") }, "Zpět")));
    return;
  }

  const stat = (label, value, bad) => h("div", { class: "stat" + (bad ? " bad" : "") }, h("span", {}, label), h("b", {}, value));
  const topbar = h("header", { class: "topbar" },
    stat("Rozpočet", kcs(game.budget)),
    stat("Kriminalita", crimeLabel(game.crime), game.crime >= 50),
    stat("Spokojenost s KSČ", game.satisfaction + " %", game.satisfaction < 30),
    stat("Datum", gameDateText(game.gameDate)),
    h("div", { class: "spacer" }),
    h("button", { class: "btn ghost", onclick: () => ctx.go("games") }, "Menu"));

  const total = (k, f) => stations.reduce((n, s) => n + s[k][f], 0);
  const rows = stations.map((s) => h("tr", {},
    h("td", {}, s.name), h("td", {}, s.vb.people), h("td", {}, s.vb.cars), h("td", {}, s.stb.people), h("td", {}, s.stb.cars)));

  const body = h("main", { class: "gamebody" },
    h("section", { class: "panel" },
      h("h2", {}, game.name + " – " + (TERRITORIES[game.territory]?.label || "")),
      h("p", {}, `Celkem: VB ${total("vb", "people")} lidí a ${total("vb", "cars")} aut, StB ${total("stb", "people")} lidí a ${total("stb", "cars")} utajených aut.`),
      h("div", { class: "tablewrap" }, h("table", {},
        h("thead", {}, h("tr", {}, ...["Služebna", "VB lidé", "VB auta", "StB lidé", "StB auta"].map((t) => h("th", {}, t)))),
        h("tbody", {}, rows)))),
    h("section", { class: "panel" },
      h("h2", {}, "Mapa a události"),
      h("p", {}, "Mapa se službami, hlídky a události přijdou v Etapě 2.")));

  const bottom = h("nav", { class: "bottombar" },
    ...["Obchod", "Účetnictví", "Vedení VB", "Vedení StB", "Dopisy"].map((t) => h("button", { class: "btn", disabled: true }, t)));

  root.replaceChildren(topbar, body, bottom);
  if (!game.tutorialDone) intro();

  function intro() {
    const close = async () => { modal.remove(); try { await updateDoc(ref, { tutorialDone: true }); } catch (_) {} };
    const modal = h("div", { class: "modalbg", role: "dialog", "aria-modal": "true" },
      h("div", { class: "card modal" },
        h("div", { class: "who" }, "Tajemník OV KSČ"),
        h("blockquote", {}, "Soudruhu veliteli, vítám vás ve funkci. Pod vaši správu spadá Veřejná bezpečnost i Státní bezpečnost. Lidí, aut a peněz je málo, a nahoře se bude chtít všechno najednou. Hospodařte rozumně. Úkoly shora i klid v ulicích budou sledovány."),
        h("div", { class: "actions" },
          h("button", { class: "btn", onclick: close }, "Rozumím"),
          h("button", { class: "btn ghost", onclick: close }, "Přeskočit tutoriál"))));
    document.body.append(modal);
  }
}
