import { watchAuth, getProfile } from "./auth.js";

const SCREENS = {
  login:   () => import("./screens/login.js"),
  menu:    () => import("./screens/menu.js"),
  games:   () => import("./screens/games.js"),
  newgame: () => import("./screens/newgame.js"),
  game:    () => import("./screens/game.js"),
  account: () => import("./screens/account.js")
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
