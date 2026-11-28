import { watchAuth, getProfile } from "./auth.js";

const SCREENS = {
  login:   () => import("./login.js"),
  menu:    () => import("./menu.js"),
  games:   () => import("./games.js"),
  newgame: () => import("./newgame.js"),
  game:    () => import("./game.js"),
  account: () => import("./account.js")
};

const root = document.getElementById("app");
const ctx = { user: null, profile: null, go: null };

export async function go(name, params = {}) {
  if (!ctx.user) name = "login";
  const mod = await SCREENS[name]();
  mod.render(root, { ...ctx, params });
  window.scrollTo(0, 0);
}
ctx.go = go;

watchAuth(async (user) => {
  ctx.user = user;
  ctx.profile = user ? await getProfile(user.uid) : null;
  go(user ? "menu" : "login");
});
