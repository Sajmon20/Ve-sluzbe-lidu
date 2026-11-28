import { h, toast } from "../ui.js";
import { logout } from "../auth.js";

export function render(root, ctx) {
  const name = ctx.profile?.nickname || ctx.user.displayName || "příslušníku";
  const soon = (title, text) => h("button", { class: "tile", disabled: true },
    h("span", { class: "stamp" }, "Připravujeme"), h("h3", {}, title), h("p", {}, text));
  const tile = (title, text, onclick) => h("button", { class: "tile", onclick },
    h("h3", {}, title), h("p", {}, text));

  root.replaceChildren(h("main", { class: "page" },
    h("header", { class: "pagebar" },
      h("div", {}, h("h1", {}, "Ve službě lidu!"), h("div", { class: "who" }, "Vítejte zpět, " + name + ".")),
      h("button", { class: "btn ghost", onclick: logout }, "Odhlásit se")),
    h("div", { class: "tiles" },
      tile("Moje hry", "Rozehrané správy", () => ctx.go("games")),
      tile("Založit hru", "Nová bezpečnostní správa", () => ctx.go("newgame")),
      soon("Klany", "Skupiny hráčů a žebříčky"),
      soon("Komunikace", "Globální chat a zprávy"),
      tile("Můj účet", "Profil a nastavení", () => ctx.go("account")),
      soon("Statistiky", "Výsledky a historie"))));
}
