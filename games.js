import { db } from "../firebase.js";
import { collection, query, where, getDocs, writeBatch, doc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { h, kcs, gameDateText, toast } from "../ui.js";
import { TERRITORIES } from "../../data/stations.js";

export async function render(root, ctx) {
  const list = h("div", { class: "list" }, h("p", { class: "empty" }, "Načítání her…"));
  root.replaceChildren(h("main", { class: "page" },
    h("header", { class: "pagebar" }, h("h1", {}, "Moje hry"),
      h("div", { class: "actions" },
        h("button", { class: "btn ghost", onclick: () => ctx.go("newgame") }, "Založit hru"),
        h("button", { class: "btn ghost", onclick: () => ctx.go("menu") }, "Zpět do menu"))),
    list));

  try {
    const snap = await getDocs(query(collection(db, "games"), where("ownerUid", "==", ctx.user.uid)));
    const games = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
    if (!games.length) {
      list.replaceChildren(h("p", { class: "empty" }, "Zatím nemáš žádnou hru. Založ novou správu."));
      return;
    }
    list.replaceChildren(...games.map((g) => card(g)));
  } catch (e) {
    list.replaceChildren(h("p", { class: "empty" }, "Hry se nepodařilo načíst: " + e.message));
  }

  function card(g) {
    return h("article", { class: "gamecard" },
      h("div", {}, h("h3", {}, g.name),
        h("dl", {},
          item("Území", TERRITORIES[g.territory]?.label || g.territory),
          item("Datum", gameDateText(g.gameDate)),
          item("Rozpočet", kcs(g.budget)))),
      h("div", { class: "actions" },
        h("button", { class: "btn", onclick: () => ctx.go("game", { id: g.id }) }, "Otevřít"),
        h("button", { class: "btn ghost", onclick: () => remove(g) }, "Smazat")));
  }
  const item = (t, v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));

  async function remove(g) {
    if (!confirm(`Opravdu smazat hru „${g.name}“? Nelze vrátit.`)) return;
    try {
      const st = await getDocs(collection(db, "games", g.id, "stations"));
      const b = writeBatch(db);
      st.forEach((s) => b.delete(s.ref));
      b.delete(doc(db, "games", g.id));
      await b.commit();
      toast("Hra smazána.");
      render(root, ctx);
    } catch (e) { toast("Smazání se nepovedlo: " + e.message); }
  }
}
