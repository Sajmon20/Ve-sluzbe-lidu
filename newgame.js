import { db } from "../firebase.js";
import { collection, doc, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { h } from "../ui.js";
import { TERRITORIES, START, startStations } from "../../data/stations.js";

export function render(root, ctx) {
  const name = h("input", { type: "text", maxlength: 40, required: true, value: "Okresní správa SNB" });
  const err = h("div", { class: "error", role: "alert" });
  const btn = h("button", { class: "btn", type: "submit" }, "Založit hru");

  const options = Object.entries(TERRITORIES).map(([key, t]) =>
    h("label", { class: "territory" + (t.locked ? " locked" : "") },
      h("input", { type: "radio", name: "territory", value: key, disabled: !!t.locked, checked: key === "okres" }),
      h("strong", {}, t.label + (t.locked ? " (Již brzy)" : "")), t.desc));

  const form = h("form", { class: "card formcard", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ""; btn.disabled = true;
    const territory = form.querySelector("input[name=territory]:checked").value;
    try {
      const gameRef = doc(collection(db, "games"));
      const b = writeBatch(db);
      b.set(gameRef, {
        ownerUid: ctx.user.uid, name: name.value.trim(), territory,
        gameDate: START.gameDate, paused: true, speed: 1,
        budget: START.budget, crime: START.crime, satisfaction: START.satisfaction,
        tutorialDone: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      for (const s of startStations(territory)) b.set(doc(collection(gameRef, "stations")), s);
      await b.commit();
      ctx.go("game", { id: gameRef.id });
    } catch (ex) { err.textContent = "Hru se nepodařilo založit: " + ex.message; btn.disabled = false; }
  } },
    h("h2", {}, "Nová bezpečnostní správa"),
    h("label", {}, "Název správy", name),
    h("div", { class: "territories" }, options),
    err,
    h("div", { class: "actions" }, btn,
      h("button", { type: "button", class: "btn ghost", onclick: () => ctx.go("menu") }, "Zpět")));

  root.replaceChildren(h("main", { class: "page" },
    h("header", { class: "pagebar" }, h("h1", {}, "Založit hru")), form));
}
