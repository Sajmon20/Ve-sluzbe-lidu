import { h } from "../ui.js";
import { login, register, resetPassword, errText } from "../auth.js";

export function render(root) {
  let mode = "login";
  const box = h("div", { class: "card" });
  root.replaceChildren(h("main", { class: "center" },
    h("h1", { class: "title" }, "Ve službě lidu!"),
    h("p", { class: "sub" }, "Velení Sboru národní bezpečnosti, ČSSR"),
    box));
  draw();

  function draw(msg = "") {
    const err = h("div", { class: "error", role: "alert" }, msg);
    const tabs = h("div", { class: "tabs", role: "tablist" },
      tab("login", "Přihlášení"), tab("register", "Nový účet"));
    box.replaceChildren(tabs, mode === "login" ? loginForm(err) : registerForm(err));
  }
  function tab(m, text) {
    return h("button", { type: "button", role: "tab", "aria-selected": String(mode === m),
      onclick: () => { mode = m; draw(); } }, text);
  }

  function loginForm(err) {
    const id = h("input", { type: "text", autocomplete: "username", required: true });
    const pw = h("input", { type: "password", autocomplete: "current-password", required: true });
    const btn = h("button", { class: "btn wide", type: "submit" }, "Přihlásit se");
    const forgot = h("button", { type: "button", class: "link", onclick: async () => {
      if (!id.value.includes("@")) { err.textContent = "Pro obnovu hesla zadej do prvního pole svůj e-mail."; return; }
      try { await resetPassword(id.value.trim()); err.textContent = "Odkaz pro nové heslo je na cestě do e-mailu."; }
      catch (e) { err.textContent = errText(e); }
    } }, "Zapomenuté heslo");
    return h("form", { onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; err.textContent = "";
      try { await login(id.value, pw.value); }
      catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
    } },
      h("label", {}, "Přezdívka nebo e-mail", id),
      h("label", {}, "Heslo", pw),
      err, btn, h("p", {}, forgot));
  }

  function registerForm(err) {
    const nick = h("input", { type: "text", autocomplete: "username", required: true, maxlength: 20 });
    const mail = h("input", { type: "email", autocomplete: "email" });
    const pw = h("input", { type: "password", autocomplete: "new-password", required: true, minlength: 6 });
    const pw2 = h("input", { type: "password", autocomplete: "new-password", required: true });
    const btn = h("button", { class: "btn wide", type: "submit" }, "Vytvořit účet");
    return h("form", { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = "";
      if (pw.value !== pw2.value) { err.textContent = "Hesla se neshodují."; return; }
      btn.disabled = true;
      try { await register({ nickname: nick.value, email: mail.value, password: pw.value }); }
      catch (ex) { err.textContent = errText(ex); btn.disabled = false; }
    } },
      h("label", {}, "Přezdívka", h("small", {}, "3–20 znaků, bez diakritiky"), nick),
      h("label", {}, "E-mail (nepovinný)", h("small", {}, "Bez e-mailu nepůjde obnovit zapomenuté heslo"), mail),
      h("label", {}, "Heslo", pw),
      h("label", {}, "Heslo znovu", pw2),
      err, btn);
  }
}
