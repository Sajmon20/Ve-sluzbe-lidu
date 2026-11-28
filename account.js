import { h, toast } from "../ui.js";
import { logout, resetPassword, errText } from "../auth.js";

export function render(root, ctx) {
  const p = ctx.profile || {};
  const row = (t, v) => h("tr", {}, h("th", {}, t), h("td", {}, v));
  const hasMail = p.hasEmail && ctx.user.email;
  const since = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleDateString("cs-CZ") : "–";
  const s = p.stats || {};

  root.replaceChildren(h("main", { class: "page" },
    h("header", { class: "pagebar" }, h("h1", {}, "Můj účet"),
      h("button", { class: "btn ghost", onclick: () => ctx.go("menu") }, "Zpět do menu")),
    h("section", { class: "panel" },
      h("table", {},
        row("Přezdívka", p.nickname || ctx.user.displayName || "–"),
        row("E-mail", hasMail ? ctx.user.email : "nezadán"),
        row("Účet vytvořen", since),
        row("Vyřešené případy", s.solved ?? 0),
        row("Dní ve funkci", s.daysInOffice ?? 0),
        row("Splněné úkoly", s.tasksDone ?? 0))),
    h("div", { class: "actions" },
      hasMail && h("button", { class: "btn ghost", style: "color:var(--paper);border-color:var(--paper)", onclick: async () => {
        try { await resetPassword(ctx.user.email); toast("Odkaz pro změnu hesla odeslán."); }
        catch (e) { toast(errText(e)); }
      } }, "Poslat odkaz na změnu hesla"),
      h("button", { class: "btn danger", onclick: logout }, "Odhlásit se"))));
}
