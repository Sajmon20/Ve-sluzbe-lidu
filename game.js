import { db } from "./firebase.js";
import { doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { h, icon, kcs, toast, crimeLabel } from "./ui.js";
import { TERRITORIES } from "./stations.js";

// Sem můžeš později dát cesty k obrázkům nahraným do repozitáře, např. vbCar: "img/vb-auto.png"
const ASSETS = { vbCar: "", vbMember: "", stbMember: "" };

const SPEEDS = [0, 1, 3, 10]; // herní minuty za 1 reálnou sekundu
const EV_TYPES = [
  { k: "vloupani", t: "Vloupání do prodejny", sev: 3, work: 90, ttl: 480, w: 3, night: 2, lead: 0.3 },
  { k: "rvacka", t: "Rvačka v hostinci", sev: 2, work: 45, ttl: 150, w: 3, night: 2, lead: 0 },
  { k: "cerny", t: "Černý obchod", sev: 1, work: 60, ttl: 720, w: 2, night: 1, lead: 0.2 },
  { k: "nehoda", t: "Dopravní nehoda", sev: 2, work: 60, ttl: 150, w: 3, night: 0.7, lead: 0 },
  { k: "kradez", t: "Krádež jízdního kola", sev: 1, work: 40, ttl: 600, w: 3, night: 1, lead: 0 },
  { k: "vytrznost", t: "Výtržnictví", sev: 1, work: 30, ttl: 240, w: 2, night: 1.5, lead: 0 },
  { k: "loupez", t: "Loupežné přepadení", sev: 4, work: 120, ttl: 120, w: 1, night: 1.5, lead: 0.35 }
];
const MODELS = {
  "Škoda 105 L": { kmh: 46, price: 62000, kind: "vb" },
  "Škoda 120 L": { kmh: 50, price: 74000, kind: "vb" },
  "Lada 2105": { kmh: 48, price: 83000, kind: "vb" },
  "Lada Niva": { kmh: 44, price: 98000, kind: "vb" },
  "Volha GAZ-24": { kmh: 52, price: 120000, kind: "vb" },
  "Škoda 120 L (civilní)": { kmh: 50, price: 80000, kind: "stb" },
  "Wartburg 353 (civilní)": { kmh: 48, price: 90000, kind: "stb" }
};
const LETTERS = [
  { kind: "stopa", ev: "cerny", text: "V okolí nádraží se pravidelně pohybují podezřelé osoby a něco prodávají." },
  { kind: "stopa", ev: "kradez", text: "V našem podniku dochází ke krádežím materiálu. Podezírám noční směnu." },
  { kind: "stopa", ev: "vloupani", text: "Do prodejny v naší ulici se v noci někdo pokoušel vloupat." },
  { kind: "stiznost", text: "Žádám o prošetření nočního hluku z hostince v naší ulici." },
  { kind: "stiznost", text: "Chci podat stížnost na postup příslušníka VB při zákroku." },
  { kind: "anonym", text: "Soused ze třetího patra poslouchá cizí rozhlas a schází se s lidmi, které neznám." },
  { kind: "anonym", text: "Můj spolupracovník má doma cizí tiskoviny a rozmnožuje je." }
];
const TASKS_T = [
  ["Sledování osoby podezřelé ze šíření samizdatu", 2, 3],
  ["Prověření podezřelých kontaktů se zahraničím", 2, 2],
  ["Zpráva o náladě v podnicích okresu", 1, 2],
  ["Rozkrývání skupiny rozmnožující letáky", 3, 3]
];
const STATE_TXT = { parked: "Na parkovišti", patrol: "Hlídkuje", dispatched: "Na majáky na místo", onscene: "Na místě, čeká na pokyn", working: "Zasahuje", returning: "Vrací se na služebnu", moving: "Jede nebo jde na zvolené místo", standing: "Stojí na místě" };
const PERSON_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="#111"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7z"/></svg>';
const CAR_SVG = '<svg viewBox="0 0 20 34" width="18" height="30"><rect x="2" y="2" width="16" height="30" rx="5" fill="#f5b800" stroke="#1a1a1a" stroke-width="1.5"/><rect x="4" y="10" width="12" height="9" rx="1.5" fill="#fff"/><rect x="5" y="3.5" width="10" height="4" rx="1" fill="#2a3b55"/><circle cx="10" cy="14.5" r="2.6" fill="#2c6bff"/></svg>';

const clamp = (v) => Math.max(0, Math.min(100, v));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clean = (o) => JSON.parse(JSON.stringify(o));
const hav = (a, b) => { const r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
const headingOf = (a, b) => Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI;
const mbtn = (text, onclick, cls = "") => h("button", { class: "btn mini " + cls, onclick }, text);

// ---- cesty po ulicích (OSRM veřejný server, při výpadku přímá čára) ----
const routeCache = new Map();
async function getRoute(points) {
  const key = points.map((p) => p[0].toFixed(5) + "," + p[1].toFixed(5)).join(";");
  if (routeCache.has(key)) return routeCache.get(key);
  let line = null;
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
    const q = points.map((p) => p[1] + "," + p[0]).join(";");
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${q}?overview=full&geometries=geojson`, { signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json();
    if (j.code === "Ok") line = j.routes[0].geometry.coordinates.map((c) => [c[1], c[0]]);
  } catch (_) {}
  if (!line || line.length < 2) line = points.slice();
  routeCache.set(key, line);
  return line;
}
async function snapToRoad(p) {
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(`https://router.project-osrm.org/nearest/v1/driving/${p[1]},${p[0]}`, { signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json();
    if (j.code === "Ok") { const w = j.waypoints[0]; return { pos: [w.location[1], w.location[0]], name: w.name || "" }; }
  } catch (_) {}
  return { pos: p, name: "" };
}
function mkPath(line) {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + hav(line[i - 1], line[i]));
  return { line, cum, total: cum[cum.length - 1] || 1 };
}
function posAt(p, d) {
  const { line, cum } = p;
  if (d >= p.total) return [line[line.length - 1][0], line[line.length - 1][1], null];
  let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
  const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), a = line[i - 1], b = line[i];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, headingOf(a, b)];
}

const CAR_SVG_STB = CAR_SVG.replace("#f5b800", "#5b6470").replace('fill="#fff"', 'fill="#aab2bd"').replace("#2c6bff", "#222");
const WALK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="#f5b800" stroke="#111" stroke-width="1.5"><circle cx="12" cy="6" r="3.6"/><path d="M5 21c0-5 3-8 7-8s7 3 7 8z"/></svg>';
const HOUSE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#111" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-8 9 8v10H3z"/><path d="M10 21v-6h4v6"/></svg>';
// ---- data (verze 2: auta a příslušníci jsou samostatně) ----
const ARR = { vloupani: 0.6, rvacka: 0.7, cerny: 0.5, nehoda: 0, kradez: 0.35, vytrznost: 0.6, loupez: 0.7 };
const JOBS = ["student", "technik v závodě", "učitel", "řidič ČSAD", "knihovnice", "pracovník podniku", "výtvarník", "vedoucí skladu"];
const FEM = ["Marie", "Jana", "Eva", "Hana", "Anna", "Věra", "Alena", "Jitka"];
const IMPACT = { stopa: "Když ji ignoruješ: kriminalita poroste.", stiznost: "Když ji ignoruješ: klesne spokojenost.", anonym: "Pozor, může to být kleveta a zbytečně zaměstná StB." };
const SEATS = 4;
const capOf = (s) => ({ people: (s.type === "SNB" ? 12 : 5) + 4 * s.cap, park: (s.type === "SNB" ? 4 : 2) + s.cap, cpz: s.type === "SNB" ? 4 + 2 * s.cap : 0 });
function mkCar(g, kind, model, stationId, foot) {
  let num;
  if (!foot) do { num = String(10 + Math.floor(Math.random() * 90)); } while (g.cars.some((c) => c.num === num));
  return { id: (foot ? "w" : "c") + g.seq++, kind, model, stationId, num: foot ? "" : num, foot: !!foot, fuel: 100 };
}
function normalize(g) {
  g.clock ??= 8 * 60; g.solved ??= 0; g.failed ??= 0; g.seq ??= 1; g.cpz ??= 0; g.km ??= 0;
  g.autoPause ??= true; g.autoOut ??= false; g.autoDispatch ??= false;
  g.speed = g.paused ? 0 : (g.speed ?? 1);
  for (const k of ["events", "letters", "cases", "reports", "ledger", "log", "register"]) g[k] ??= [];
  g.stations.forEach((s, i) => { s.id ??= "s" + i; s.cond ??= 80; s.fasada ??= 0; s.cap ??= 0; });
  if (!g.personnel) {
    g.personnel = [];
    for (const s of g.stations) for (const kind of ["vb", "stb"])
      for (let i = 0; i < (s[kind].people || 0); i++) g.personnel.push(mkMember(g, kind, s.id, { chief: kind === "vb" && i === 0 }));
  }
  g.personnel.forEach((m) => { m.unitId = null; m.fat ??= 0; });
  for (const k of ["spisyVB", "spisyStB", "fallen"]) g[k] ??= [];
  g.over ??= false; g.w20 ??= false; g.w10 ??= false;
  g.events.forEach((e) => { e.people ??= genPeople(EV_TYPES.find((t) => t.k === e.type) || EV_TYPES[0]); });
  g.register.forEach((r) => { r.reason ??= pickA(REASONS); });
  if (g.v !== 2) {
    const oldU = g.units || [];
    g.cars = [];
    if (oldU.length) oldU.forEach((u) => g.cars.push(mkCar(g, u.kind, u.model, u.stationId)));
    else for (const s of g.stations) {
      for (let i = 0; i < (s.vb.cars || 0); i++) g.cars.push(mkCar(g, "vb", s.type === "SNB" ? ["Škoda 105 L", "Škoda 120 L", "Lada 2105"][i % 3] : "Škoda 105 L", s.id));
      for (let i = 0; i < (s.stb.cars || 0); i++) g.cars.push(mkCar(g, "stb", ["Škoda 120 L (civilní)", "Wartburg 353 (civilní)"][i % 2], s.id));
    }
    delete g.units; delete g.tasks; g.v = 2;
  }
  g.stations.forEach((s) => { delete s.vb.cars; delete s.stb.cars; });
  g.cars.forEach((c) => { c.fuel ??= 100; });
  syncCounts(g);
  return g;
}
// ---- příslušníci a kreslené obličeje ----
const FIRST = ["Jan", "Petr", "Josef", "Pavel", "Jaroslav", "Miroslav", "Zdeněk", "František", "Václav", "Karel", "Milan", "Jiří", "Ladislav", "Stanislav", "Roman", "Vladimír", "Antonín", "Ivan", "Libor", "Lubomír", "Oldřich", "Rudolf", "Marcel", "Aleš"];
const LAST = ["Novák", "Svoboda", "Dvořák", "Černý", "Procházka", "Kučera", "Veselý", "Horák", "Němec", "Marek", "Pospíšil", "Pokorný", "Hájek", "Král", "Jelínek", "Růžička", "Beneš", "Fiala", "Sedláček", "Doležal", "Zeman", "Kolář", "Navrátil", "Čermák", "Urban", "Vaněk", "Blažek", "Kříž", "Kopecký", "Konečný", "Šimek", "Mach", "Holub", "Bartoš", "Vojtek", "Kubíček", "Sládek", "Lasák", "Hrubý", "Kania"];
const CODENAMES = ["Sokol", "Orel", "Vlk", "Jestřáb", "Lipka", "Dub", "Havran", "Rys", "Borovice", "Kameník", "Ptáček", "Bystrý", "Mlynář", "Tulák", "Jasan", "Skřivan", "Jelen", "Sova"];
const RANKS_VB = ["Strážmistr", "Nadstrážmistr", "Podpraporčík", "Praporčík", "Nadpraporčík", "Podporučík", "Poručík", "Nadporučík"];
const RANKS_STB = ["Podporučík", "Poručík", "Nadporučík", "Kapitán", "Major"];
const SKIN = ["#f3cfae", "#ebbd95", "#dba982", "#f6d9bf", "#e6b78f", "#d5a07a"];
const HAIRC = ["#1d1510", "#3a271a", "#5b3d24", "#7b5a34", "#a38a5a", "#4a4a4a", "#bdb6a8", "#111111"];
const pickA = (a) => a[Math.floor(Math.random() * a.length)];
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Z čísla (seed) vždy vznikne stejný obličej, takže každý příslušník má svůj.
function faceSVG(seed, kind) {
  const r = rng(seed), P = (a) => a[Math.floor(r() * a.length)], I = (n) => Math.floor(r() * n);
  const skin = P(SKIN), hair = P(HAIRC), hs = I(6), eyeT = I(3), browT = I(3), noseT = I(3), mouthT = I(4);
  const must = r() < 0.45 ? 1 + I(2) : 0, glasses = kind === "kscs" ? true : r() < 0.25, hat = kind === "vb" ? r() < 0.75 : kind === "kscs" ? false : r() < 0.2;
  const rw = 29 + I(7), ex = 12 + I(3), ey = 62, L = 60 - rw, R = 60 + rw;
  const cloth = kind === "civ" ? P(["#7a6a52", "#5a7a8a", "#8a5a5a", "#6a7a5a", "#9a8a6a"]) : kind === "kscs" ? "#2b2f38" : kind === "vb" ? P(["#6b7a62", "#617159", "#76836c"]) : P(["#2f3640", "#3b3f4a", "#4a4038", "#2d3a45"]);
  const tie = kind === "kscs" ? "#a1322b" : kind === "vb" ? "#44513c" : P(["#7a2230", "#27407a", "#3a5a3a", "#6a4a20", "#5a2a5a"]);
  const sh = "rgba(120,70,40,.6)", dk = "#5a2b2b";
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140" aria-hidden="true"><rect width="120" height="140" fill="#39424f"/>';
  s += `<path d="M6 140C6 112 30 102 60 102s54 10 54 38z" fill="${cloth}"/><path d="M44 102l16 20 16-20z" fill="#e9e6da"/>`;
  if (kind === "vb") s += '<rect x="14" y="110" width="22" height="7" rx="2" fill="#8f2d2d" transform="rotate(-20 25 113)"/><rect x="84" y="110" width="22" height="7" rx="2" fill="#8f2d2d" transform="rotate(20 95 113)"/>';
  else s += '<path d="M44 102L56 140M76 102L64 140" stroke="rgba(0,0,0,.35)" stroke-width="2"/>';
  s += `<path d="M56.5 112h7l2 24-5.5 5-5.5-5z" fill="${tie}"/><rect x="50" y="86" width="20" height="20" rx="7" fill="${skin}"/>`;
  s += `<ellipse cx="${L - 1}" cy="64" rx="5.5" ry="8" fill="${skin}"/><ellipse cx="${R + 1}" cy="64" rx="5.5" ry="8" fill="${skin}"/><ellipse cx="60" cy="62" rx="${rw}" ry="35" fill="${skin}"/>`;
  const top = [
    `<path d="M${L - 1} 60C${L - 1} 22 ${R + 1} 22 ${R + 1} 60C${R - 4} 45 ${L + 4} 45 ${L - 1} 60z" fill="${hair}"/>`,
    `<path d="M${L - 1} 62C${L - 3} 18 ${R + 3} 18 ${R + 1} 62L${R - 3} 48C${R - 16} 34 ${L + 20} 38 ${L + 3} 50z" fill="${hair}"/>`,
    `<path d="M${L - 1} 64C${L - 1} 46 ${L + 4} 38 ${L + 10} 42L${L + 7} 64z" fill="${hair}"/><path d="M${R + 1} 64C${R + 1} 46 ${R - 4} 38 ${R - 10} 42L${R - 7} 64z" fill="${hair}"/>`,
    `<path d="M${L} 56C${L} 20 ${R} 20 ${R} 56C${R - 3} 40 ${L + 3} 40 ${L} 56z" fill="${hair}"/>`,
    [-24, -16, -8, 0, 8, 16, 24].map((dx) => `<circle cx="${60 + dx * rw / 30}" cy="${34 + Math.abs(dx) / 4}" r="9" fill="${hair}"/>`).join(""),
    `<path d="M${L - 1} 60C${L - 1} 22 ${R + 1} 22 ${R + 1} 60C${R - 4} 45 ${L + 4} 45 ${L - 1} 60z" fill="${hair}"/><rect x="${L - 4}" y="48" width="8" height="26" rx="3" fill="${hair}"/><rect x="${R - 4}" y="48" width="8" height="26" rx="3" fill="${hair}"/>`
  ];
  s += hat ? `<rect x="${L}" y="54" width="5" height="14" fill="${hair}"/><rect x="${R - 5}" y="54" width="5" height="14" fill="${hair}"/>` : top[hs];
  const eye = (cx) => eyeT === 0 ? `<ellipse cx="${cx}" cy="${ey}" rx="5" ry="4" fill="#fff"/><circle cx="${cx}" cy="${ey}" r="2.3" fill="#222"/>`
    : eyeT === 1 ? `<ellipse cx="${cx}" cy="${ey}" rx="5.3" ry="2.6" fill="#fff"/><circle cx="${cx}" cy="${ey}" r="2" fill="#2a2a2a"/>`
    : `<circle cx="${cx}" cy="${ey}" r="2.6" fill="#222"/>`;
  const bw = browT === 1 ? 11 : 13, bh = browT === 1 ? 1.8 : 3.4;
  const brow = (cx, sg) => `<rect x="${cx - bw / 2}" y="52" width="${bw}" height="${bh}" rx="1.4" fill="${hair}" transform="rotate(${browT === 2 ? sg * 9 : 0} ${cx} 54)"/>`;
  s += eye(60 - ex) + eye(60 + ex) + brow(60 - ex, -1) + brow(60 + ex, 1);
  s += [`<path d="M60 63L56.5 77h7" fill="none" stroke="${sh}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<ellipse cx="60" cy="75" rx="4.8" ry="3.6" fill="${sh}" opacity=".55"/>`,
    `<path d="M60 60L58 79q2 3 6 0" fill="none" stroke="${sh}" stroke-width="2" stroke-linecap="round"/>`][noseT];
  s += [`<path d="M50 88q10 8 20 0" fill="none" stroke="${dk}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M51 90h18" stroke="${dk}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M51 92q9-7 18 0" fill="none" stroke="${dk}" stroke-width="2.2" stroke-linecap="round"/>`,
    `<path d="M52 88q8 10 16 0z" fill="#8b3a3a" stroke="${dk}" stroke-width="1.6" stroke-linejoin="round"/>`][mouthT];
  if (must === 1) s += `<path d="M48 85q12-6 24 0q-12-2-24 0z" fill="${hair}"/>`;
  if (must === 2) s += `<path d="M44 86q8-9 16-4q8-5 16 4q-8 3-16 0q-8 3-16 0z" fill="${hair}"/>`;
  if (glasses) s += `<g fill="rgba(255,255,255,.14)" stroke="#1b1b1b" stroke-width="2"><circle cx="${60 - ex}" cy="${ey}" r="8.5"/><circle cx="${60 + ex}" cy="${ey}" r="8.5"/><path d="M${60 - ex + 8.5} ${ey}h${2 * ex - 17}" fill="none"/></g>`;
  if (hat) s += kind === "vb"
    ? `<g transform="translate(0,-6)"><path d="M${L - 6} 44C${L - 6} 12 ${R + 6} 12 ${R + 6} 44z" fill="#566253"/><rect x="${L - 6}" y="37" width="${2 * rw + 12}" height="9" fill="#9b2c2c"/><path d="M${L - 2} 46Q60 54 ${R + 2} 46l-2 3Q60 58 ${L} 49z" fill="#1f2420"/><circle cx="60" cy="41" r="3.6" fill="#e0b64a"/></g>`
    : `<g transform="translate(0,-4)"><path d="M${L - 4} 42Q60 14 ${R + 4} 42Q60 48 ${L - 4} 42z" fill="#3a3a3a"/><path d="M${L - 2} 43Q60 52 ${R + 2} 43" fill="none" stroke="#222" stroke-width="3"/></g>`;
  return s + "</svg>";
}
function syncCounts(g) {
  g.stations.forEach((s) => {
    s.vb.people = g.personnel.filter((m) => m.kind === "vb" && m.stationId === s.id).length;
    s.stb.people = g.personnel.filter((m) => m.kind === "stb" && m.stationId === s.id).length;
  });
}
function mkMember(g, kind, stationId, o = {}) {
  const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), ranks = kind === "vb" ? RANKS_VB : RANKS_STB, rec = !!o.recruit;
  let rk = rec ? 0 : Math.min(ranks.length - 1, Math.floor(Math.pow(Math.random(), 1.7) * ranks.length));
  if (o.chief) rk = Math.max(rk, kind === "vb" ? 3 : 1);
  let code = null;
  if (kind === "stb") { const free = CODENAMES.filter((c) => !g.personnel.some((m) => m.code === c)); code = free.length ? pickA(free) : "Agent " + R(10, 99); }
  return { id: "m" + g.seq++, kind, stationId, first: pickA(FIRST), last: pickA(LAST), code, rk, chief: !!o.chief,
    seed: Math.floor(Math.random() * 2147483647),
    exp: rec ? R(10, 30) : Math.min(95, 25 + rk * 9 + R(0, 25)), disc: R(45, 95), skill: rec ? R(30, 60) : R(40, 85), morale: R(55, 95), rel: R(45, 95),
    fat: 0, unitId: null, shifts: rec ? 0 : rk * 45 + R(10, 160), solved: rec ? 0 : rk * 4 + R(0, 12), inf: Math.random() < 0.3 ? 1 : 0 };
}
const MOVE_CAR = 4, MOVE_FOOT = 8, MOVE_MULT = [0, 1, 2.5, 5];
const REASONS = ["styky se zahraničím", "šíření nepovolených tiskovin", "nepřátelské výroky v podniku", "schůzky s nezjištěnými osobami"];
const ESC_TXT = { utek: "pachatel se dal na útěk pěšky", ujizdeni: "pachatel nasedl do auta a ujíždí", strelba: "pachatel zahájil střelbu" };
const EV_DESC = {
  vloupani: "Někdo násilím vnikl do prodejny. Poškozené dveře, chybí zboží i hotovost.",
  rvacka: "V hostinci se strhla rvačka, hosté si lámou židle.",
  cerny: "Podezřelý obchod s nedostatkovým zbožím přímo na ulici.",
  nehoda: "Střet dvou vozidel. Je třeba zajistit místo a sepsat nehodu.",
  kradez: "Majitel nahlásil krádež jízdního kola.",
  vytrznost: "Skupinka ruší noční klid a ničí zábradlí.",
  loupez: "Ozbrojené loupežné přepadení. Pachatel je nebezpečný."
};
const SUBJ_WALK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="#8f6cff" stroke="#fff" stroke-width="1.6"><circle cx="12" cy="6" r="3.6"/><path d="M5 21c0-5 3-8 7-8s7 3 7 8z"/></svg>';
const SUBJ_CAR = '<svg viewBox="0 0 24 24" width="20" height="20" fill="#8f6cff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"><path d="M3 15v-4l2-4h14l2 4v4z"/><circle cx="7.5" cy="16.5" r="2" fill="#222"/><circle cx="16.5" cy="16.5" r="2" fill="#222"/></svg>';
function genPeople(t) {
  const roles = ["pachatel"];
  if (t.k !== "nehoda" || Math.random() < 0.5) roles.push("poškozený");
  roles.push("svědek"); if (Math.random() < 0.4) roles.push("svědek");
  if (t.k === "rvacka" || t.k === "vytrznost") roles.push("pachatel");
  return roles.map((role) => {
    const f = Math.random() < 0.25, last = pickA(LAST);
    return { first: f ? pickA(FEM) : pickA(FIRST), last: f ? (last.endsWith("ý") ? last.slice(0, -1) + "á" : last + "ová") : last, role, seed: Math.floor(Math.random() * 2147483647) };
  });
}
const D0 = Date.UTC(1988, 0, 4);
const dateOf = (c) => new Date(D0 + c * 60000);
const timeStr = (c) => { const d = dateOf(c); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
const dayStr = (c) => dateOf(c).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" });

export async function render(root, ctx) {
  root.replaceChildren(h("p", { class: "loading" }, "Načítání hry…"));
  const ref = doc(db, "games", ctx.params.id);
  let G;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("Hra neexistuje.");
    G = normalize(snap.data());
  } catch (e) {
    root.replaceChildren(h("main", { class: "page" }, h("p", { class: "empty" }, "Hru se nepodařilo otevřít: " + e.message),
      h("button", { class: "btn ghost", onclick: () => ctx.go("games") }, "Zpět")));
    return;
  }
  if (typeof L === "undefined") {
    root.replaceChildren(h("main", { class: "page" }, h("p", { class: "empty" }, "Mapa se nenačetla (knihovna Leaflet). Zkontroluj připojení a obnov stránku."),
      h("button", { class: "btn ghost", onclick: () => ctx.go("games") }, "Zpět")));
    return;
  }

  // ---- pomocné ----
  const stById = (id) => G.stations.find((s) => s.id === id);
  const sPos = (s) => [s.lat, s.lng];
  const short = (s) => s.name.replace("Obvodní oddělení VB ", "OO ").replace("Služebna SNB ", "SNB ");
  const carById = (id) => G.cars.find((c) => c.id === id);
  const crew = (u) => G.personnel.filter((m) => m.unitId === u.id);
  const freeAt = (s) => G.personnel.filter((m) => m.stationId === s.id && !m.unitId);
  const carsAt = (s) => G.cars.filter((c) => c.stationId === s.id && !c.foot);
  const label = (u) => (u.foot ? (crew(u)[0] ? `${crew(u)[0].last} (pěšky)` : "Pěšák") : `${u.model} č. ${u.num}`);
  const kmhOf = (u) => (u.foot ? 4.8 : MODELS[u.model].kmh);
  const rankOf = (m) => (m.kind === "vb" ? RANKS_VB : RANKS_STB)[m.rk];
  const membersOf = (s, kind) => G.personnel.filter((m) => m.stationId === s.id && m.kind === kind);
  const adj = (k, d) => { G[k] = clamp(G[k] + d); };
  const say = (msg, tone = "info", pop = false) => {
    G.log.unshift({ t: G.clock, msg, tone }); if (G.log.length > 60) G.log.length = 60;
    if (pop) toast(msg);
  };
  const ledger = (cat, amt, note) => { G.ledger.unshift({ t: G.clock, cat, amt, note }); if (G.ledger.length > 150) G.ledger.length = 150; };
  const cpzCap = () => G.stations.reduce((n, s) => n + capOf(s).cpz, 0);
  const pause = (why) => { if (G.autoPause && G.speed > 0) { G.speed = 0; toast("Čas zastaven: " + why); } };
  const dailyNet = () => Math.round((6500 + (G.satisfaction >= 60 ? 1500 : 0)) * (G.satisfaction < 10 ? 0.4 : G.satisfaction < 20 ? 0.7 : 1)) - G.personnel.length * 130 - G.cars.filter((c) => !c.foot).length * 60 - G.stations.length * 200;
  const avgSkill = (cm) => cm.length ? cm.reduce((n, m) => n + m.skill - m.fat * 0.3 + (m.morale - 70) * 0.2, 0) / cm.length : 50;
  const item = (...kids) => h("div", { class: "item" }, ...kids);
  const rowEl = (...kids) => h("div", { class: "row" }, ...kids);
  const meterEl = (v, tone) => h("div", { class: "meter" }, h("i", { class: tone || (v < 35 ? "bad" : v < 60 ? "warn" : "ok"), style: `width:${Math.max(3, Math.min(100, v))}%` }));
  const note = (t) => h("p", { class: "note" }, t);

  function stIcon(m) {
    const u = m.unitId && carById(m.unitId);
    if (u && u.state !== "parked") return u.state === "working" || u.state === "onscene" ? ["🚨", "v akci"] : u.foot ? ["🚶", "pěšky v terénu"] : ["🚓", "v terénu"];
    const hr = Math.floor(G.clock % 1440 / 60);
    if (!u && (hr < 6 || hr >= 22) && m.fat > 15) return ["🛌", "spí"];
    if (m.fat > 75) return ["😴", "odpočívá, je vyčerpaný"];
    if (m.fat > 50) return ["😓", "unavený"];
    return ["🙂", "připraven"];
  }
  function memberStatus(m) {
    const u = m.unitId && carById(m.unitId), [ico, word] = stIcon(m);
    if (!u) return { txt: `Na služebně · ${word}`, tone: m.fat > 75 ? "busy" : "ok", ico };
    if (u.state === "parked") return { txt: `V autě ${label(u)} na parkovišti · ${word}`, tone: "ok", ico };
    return { txt: `${STATE_TXT[u.state]} (${label(u)})`, tone: "busy", ico };
  }
  const faceEl = (m, px) => h("span", { class: "face", style: `width:${px}px;height:${Math.round(px * 7 / 6)}px`, html: faceSVG(m.seed, m.kind) });

  // ---- rozhraní ----
  const hud = {};
  const resItem = (key, ic, lab) => {
    const val = h("b", { class: "rv" }, "–"), sub = h("span", { class: "rs" }, lab);
    hud[key] = { val, sub };
    return h("div", { class: "res" }, h("span", { class: "ri" }, icon(ic, 18)), h("div", {}, val, sub));
  };
  const speedBtns = ["Pauza", "1×", "3×", "10×"].map((t, i) => h("button", { class: "spd", onclick: () => { G.speed = i; updateHud(); } }, t));
  hud.clock = h("div", { class: "clock" });
  const hudEl = h("header", { class: "hud" },
    h("div", { class: "hudrow" },
      h("div", { class: "hud-left" }, h("span", { class: "emblem" }, icon("shield", 24)),
        h("div", { class: "hud-name" }, h("b", {}, G.name), h("span", {}, TERRITORIES[G.territory]?.label || ""))),
      h("div", { class: "hud-center" }, hud.clock, ...speedBtns),
      h("div", { class: "hud-right" },
        mbtn("Nastavení", () => openView("settings"), "ghost"), mbtn("Uložit", () => save(true), "ghost"),
        mbtn("Menu", async () => { await save(); cleanup(); ctx.go("games"); }, "ghost"))),
    h("div", { class: "resrow" }, resItem("budget", "coins", "Rozpočet"), resItem("crime", "alert", "Kriminalita"), resItem("sat", "user", "Spokojenost KSČ")));

  const NAV = [["vb", "shield", "Vedení VB"], ["stb", "eye", "Vedení StB"], ["cases", "alert", "Hovory, zprávy a případy"], ["fin", "coins", "Obchod a finance"]];
  const navBtns = {};
  const sidebar = h("nav", { class: "sidebar" }, NAV.map(([k, ic, lab]) => {
    const nb = h("span", { class: "nb" });
    const b = h("button", { class: "rbtn", title: lab, "aria-label": lab, onclick: () => openView(view?.name === k ? null : k) }, icon(ic, 22), nb);
    navBtns[k] = { b, nb }; return b;
  }));
  const panelTitle = h("h3", {}), panelBody = h("div", { class: "pbody" });
  const sidepanel = h("aside", { class: "sidepanel", style: "display:none" },
    h("div", { class: "phead" }, panelTitle, h("button", { class: "dx", "aria-label": "Zavřít", onclick: () => openView(null) }, "×")), panelBody);
  const callsEl = h("div", { class: "calls" });
  const planText = h("span", {});
  const planBanner = h("div", { class: "planbanner", style: "display:none" }, planText,
    mbtn("Menší", () => radius(-200), "ghost"), mbtn("Větší", () => radius(200), "ghost"),
    mbtn("Začít hlídkování", () => confirmPlan()), mbtn("Zrušit", () => cancelPlan(), "ghost"));
  const sendText = h("span", {});
  const sendBanner = h("div", { class: "planbanner", style: "display:none" }, sendText, mbtn("Zrušit", () => stopSend(), "ghost"));
  const mapEl = h("div", { id: "map" });
  const wrap = h("div", { class: "gamewrap" }, mapEl, hudEl, sidebar, sidepanel, callsEl, planBanner, sendBanner);
  root.replaceChildren(wrap);

  // ---- mapa (OpenStreetMap, bez API klíče) ----
  const BOUNDS = G.territory === "opava" ? [[49.905, 17.84], [49.975, 17.97]] : [[49.70, 17.65], [50.06, 18.32]];
  const map = L.map(mapEl, { zoomControl: false, maxZoom: 19, minZoom: G.territory === "opava" ? 13 : 10, maxBounds: BOUNDS, maxBoundsViscosity: 1 })
    .setView(G.territory === "opava" ? [49.9387, 17.9026] : [49.89, 17.95], G.territory === "opava" ? 14 : 11);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, bounds: BOUNDS, attribution: "© přispěvatelé OpenStreetMap" }).addTo(map);
  L.rectangle(BOUNDS, { color: "#7a6a52", weight: 2, fill: false, dashArray: "8 6", interactive: false }).addTo(map);
  const stationLayer = L.layerGroup().addTo(map), areaLayer = L.layerGroup().addTo(map), eventLayer = L.layerGroup().addTo(map),
    caseLayer = L.layerGroup().addTo(map), unitLayer = L.layerGroup().addTo(map), planLayer = L.layerGroup().addTo(map);
  const stnMarkers = new Map(), evMarkers = new Map(), caseMarkers = new Map(), areaCircles = new Map(), subjects = new Map();
  const mkIcon = (html) => L.divIcon({ className: "mk", iconSize: [0, 0], html });

  G.stations.forEach((s) => {
    const m = L.marker(sPos(s), { icon: mkIcon(`<div class="stn"><div class="house">${HOUSE_SVG}</div><span class="stnlbl">${esc(short(s))}</span></div>`), zIndexOffset: 300 }).addTo(stationLayer);
    m.on("click", () => openView("station", s.id)); stnMarkers.set(s.id, m);
  });
  const evIcon = (e) => mkIcon(`<div class="evp sev${e.sev} ${e.status}"><b>!</b></div>`);
  function addEventMarker(e) {
    const m = L.marker([e.lat, e.lng], { icon: evIcon(e), zIndexOffset: 400 }).addTo(eventLayer);
    m.on("click", () => openView("event", e.id)); evMarkers.set(e.id, m);
  }
  const refreshEventMarker = (e) => evMarkers.get(e.id)?.setIcon(evIcon(e));
  function removeEvent(e) {
    evMarkers.get(e.id)?.remove(); evMarkers.delete(e.id);
    G.events = G.events.filter((x) => x !== e);
    if (view?.name === "event" && view.id === e.id) openView(null);
  }
  function addCaseMarker(c) {
    const m = L.marker([c.lat, c.lng], { icon: mkIcon('<div class="cpin">?</div>'), zIndexOffset: 350 }).addTo(caseLayer);
    m.on("click", () => { caseTab = "cases"; openView("cases"); }); caseMarkers.set(c.id, m);
  }
  function closeCase(c, status) {
    spisNote(c, "případ uzavřen", status || "uzavřený");
    caseMarkers.get(c.id)?.remove(); caseMarkers.delete(c.id);
    const sj = subjects.get(c.id); if (sj) { sj.marker.remove(); subjects.delete(c.id); }
    G.cases = G.cases.filter((x) => x !== c);
  }

  // ---- jednotky (auta a pěší hlídky) ----
  const carHtml = (u) => u.foot ? `<div class="walker ${u.kind}">${WALK_SVG}</div>`
    : `<div class="car" style="transform:rotate(${Math.round(u.hd || 0)}deg)">${u.kind === "vb" && ASSETS.vbCar ? `<img src="${esc(ASSETS.vbCar)}" alt="">` : (u.kind === "vb" ? CAR_SVG : CAR_SVG_STB)}</div>`;
  function initCar(u) {
    const s = stById(u.stationId);
    u.fuel ??= 100;
    Object.assign(u, { pos: sPos(s).slice(), state: "parked", path: null, d: 0, tok: 0, hd: 0, vh: 0, eventId: null, caseId: null, mission: null, boardCar: null, detainees: 0, dest: null, workLeft: 0, area: null, legPending: false, figs: [] });
    u.marker = L.marker(u.pos, { icon: mkIcon(carHtml(u)), zIndexOffset: 600 });
    u.marker.on("click", () => openView("car", u.id));
  }
  function removeUnit(u) {
    crew(u).forEach((m) => { m.unitId = null; });
    u.marker?.remove(); clearArea(u); hideFigures(u); u.tok++;
    G.cars = G.cars.filter((c) => c !== u);
    if (view?.name === "car" && view.id === u.id) openView(null);
  }
  function drawArea(u) {
    clearArea(u);
    if (u.area) areaCircles.set(u.id, L.circle([u.area.lat, u.area.lng], { radius: u.area.r, color: "#f5b800", weight: 2, fillOpacity: 0.07, dashArray: "6 6", interactive: false }).addTo(areaLayer));
  }
  function clearArea(u) { areaCircles.get(u.id)?.remove(); areaCircles.delete(u.id); }
  function setPath(u, pts, state) {
    u.state = state; u.path = null; u.d = 0; const tok = ++u.tok;
    getRoute(pts).then((line) => { if (u.tok === tok) { u.path = mkPath(line); u.d = 0; } });
  }
  function patrolLeg(u) {
    if (u.legPending || !u.area) return;
    u.legPending = true; const tok = u.tok, a = u.area, pts = [u.pos];
    for (let i = 0; i < (u.foot ? 2 : 3); i++) {
      const ang = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * a.r;
      pts.push([a.lat + rr * Math.cos(ang) / 111320, a.lng + rr * Math.sin(ang) / (111320 * Math.cos(a.lat * Math.PI / 180))]);
    }
    getRoute(pts).then((line) => { u.legPending = false; if (u.tok === tok && u.state === "patrol") { u.path = mkPath(line); u.d = 0; } });
  }
  function moveUnit(u, mv) {
    if (!u.path) return false;
    const base = u.foot ? 4.8 / 3.6 * MOVE_FOOT : kmhOf(u) / 3.6 * MOVE_CAR;
    const f = u.state === "patrol" ? 0.55 : u.state === "dispatched" ? (u.kind === "vb" && !u.foot ? 1.4 : 1) : u.state === "moving" ? 0.85 : 0.9;
    const m = base * f * mv;
    u.d += m; if (!u.foot) u.fuel = Math.max(0, u.fuel - m / 1000 * 1.5);
    let arrived = false;
    if (u.d >= u.path.total) { u.d = u.path.total; arrived = true; }
    const p = posAt(u.path, u.d); u.pos = [p[0], p[1]]; if (p[2] != null) u.hd = p[2];
    return arrived;
  }
  function syncMarker(u) {
    const show = u.state !== "parked";
    if (show && !unitLayer.hasLayer(u.marker)) unitLayer.addLayer(u.marker);
    if (!show && unitLayer.hasLayer(u.marker)) unitLayer.removeLayer(u.marker);
    if (!show) return;
    u.marker.setLatLng(u.pos);
    const el = u.marker.getElement()?.firstChild; if (!el) return;
    if (!u.foot) {
      const diff = ((u.hd - u.vh + 540) % 360) - 180; u.vh += diff * 0.12;
      if (Math.abs((u.shownHd ?? 999) - u.vh) > 0.5) { el.style.transform = `rotate(${u.vh.toFixed(1)}deg)`; u.shownHd = u.vh; }
      el.classList.toggle("siren", u.state === "dispatched" && u.kind === "vb");
    }
    el.classList.toggle("busy", u.state === "working" || u.state === "onscene");
  }
  function returnToStation(u) {
    const ev = G.events.find((x) => x.id === u.eventId);
    if (ev && ev.status === "responding") { ev.status = "open"; refreshEventMarker(ev); }
    const c = G.cases.find((x) => x.id === u.caseId); if (c) c.busy = false;
    u.eventId = null; u.caseId = null; u.mission = null; u.boardCar = null; clearArea(u); hideFigures(u);
    let dest = stById(u.stationId);
    if (u.detainees) dest = G.stations.find((s) => s.type === "SNB" && capOf(s).cpz > 0) || dest;
    u.dest = dest.id;
    setPath(u, [u.pos, sPos(dest)], "returning");
  }
  function deliver(u, at) {
    const n = u.detainees, room = Math.max(0, capOf(at).cpz ? cpzCap() - G.cpz : 0), kept = Math.min(n, room);
    u.detainees = 0; G.cpz += kept;
    if (kept < n) { adj("satisfaction", -0.5); say("CPZ je plná, část zadržených musela být propuštěna.", "bad", true); }
    if (kept) say(`${label(u)} předal ${kept} zadržených do CPZ (${short(at)}).`, "ok", true);
  }
  function arriveHome(u) {
    const at = stById(u.dest || u.stationId);
    u.pos = sPos(at).slice();
    if (u.detainees) deliver(u, at);
    if (u.dest && u.dest !== u.stationId) { u.dest = null; setPath(u, [u.pos, sPos(stById(u.stationId))], "returning"); return; }
    u.dest = null;
    crew(u).forEach((m) => { m.unitId = null; });
    if (!u.foot && u.fuel < 50) { G.budget -= 100; ledger("Pohonné hmoty", -100, `${label(u)} natankováno`); say(`${label(u)} natankováno (−100 Kčs).`, "info"); u.fuel = 100; }
    if (u.foot) { removeUnit(u); return; }
    u.state = "parked"; u.path = null; u.legPending = false; hideFigures(u);
    if (G.autoDispatch) autoAssign();
  }

  // ---- nastupování, hlídkování ----
  function board(m, u) {
    const s = stById(u.stationId);
    if (u.state !== "parked") { toast("Do jedoucího auta nastoupit nejde."); return false; }
    if (m.kind !== u.kind) { toast(u.kind === "vb" ? "Do vozu VB patří jen příslušníci VB." : "Do utajeného vozu patří jen příslušníci StB."); return false; }
    if (crew(u).length >= (u.foot ? 1 : SEATS)) { toast("Auto je plné."); return false; }
    if (m.fat > 90) { toast(`${m.last} je vyčerpaný a musí odpočívat.`); return false; }
    if (m.kind === "vb" && freeAt(s).filter((x) => x.kind === "vb" && x !== m).length < 1) { toast("Na služebně musí zůstat aspoň jeden příslušník VB."); return false; }
    m.unitId = u.id; renderPanel(true); return true;
  }
  function startFoot(m) {
    const s = stById(m.stationId);
    if (freeAt(s).filter((x) => x.kind === "vb" && x !== m).length < 1) { toast("Na služebně musí zůstat aspoň jeden příslušník VB."); return; }
    if (m.fat > 90) { toast(`${m.last} je vyčerpaný a musí odpočívat.`); return; }
    const u = mkCar(G, "vb", "Pěšky", s.id, true); G.cars.push(u); initCar(u); m.unitId = u.id; startPlan(u);
  }
  let plan = null;
  function startPlan(u) {
    if (plan) cancelPlan();
    plan = { u, r: u.foot ? 400 : 800, c: null, circle: null };
    openView(null); planBanner.style.display = ""; updatePlanText(); map.getContainer().style.cursor = "crosshair";
    if (u.pos) map.flyTo(u.pos, Math.max(map.getZoom(), 14));
  }
  const updatePlanText = () => { planText.textContent = plan.c ? `Oblast hlídkování: ${plan.r} m. Potvrď, nebo klikni jinam.` : `Klikni na mapu: střed oblasti, kde bude hlídkovat ${label(plan.u)}.`; };
  function drawPlan() {
    plan.circle?.remove();
    if (plan.c) plan.circle = L.circle(plan.c, { radius: plan.r, color: "#f5b800", weight: 2, fillOpacity: 0.12, dashArray: "6 6", interactive: false }).addTo(planLayer);
    updatePlanText();
  }
  const radius = (d) => { if (plan) { plan.r = Math.max(200, Math.min(2000, plan.r + d)); drawPlan(); } };
  function confirmPlan() {
    if (!plan || !plan.c) { toast("Nejdřív klikni na mapu."); return; }
    const u = plan.u; u.area = { lat: plan.c[0], lng: plan.c[1], r: plan.r };
    u.tok++; u.path = null; u.state = "patrol"; stopPlan(); drawArea(u);
    say(`${label(u)} začíná hlídkovat.`, "info", true); renderPanel(true);
  }
  function stopPlan() { planLayer.clearLayers(); plan = null; planBanner.style.display = "none"; map.getContainer().style.cursor = ""; }
  function cancelPlan() { const u = plan?.u; stopPlan(); if (u && u.foot && u.state === "parked") removeUnit(u); }
  let pick = null;
  function startSend(u) {
    if (!crew(u).length) { toast("V autě nikdo není."); return; }
    pick = { u }; openView(null); sendText.textContent = `Klikni na mapu: kam poslat ${label(u)}.`; sendBanner.style.display = ""; map.getContainer().style.cursor = "crosshair";
  }
  function stopSend() { pick = null; sendBanner.style.display = "none"; map.getContainer().style.cursor = ""; }
  function sendTo(u, ll) {
    if (!["parked", "patrol", "standing", "moving"].includes(u.state)) { toast("Teď to nejde."); return; }
    clearArea(u); hideFigures(u); u.dest = null; u.eventId = null; u.caseId = null; u.boardCar = null;
    setPath(u, [u.pos, ll], "moving"); say(`${label(u)} míří na zvolené místo.`, "info");
  }
  map.on("click", (e) => {
    if (pick) { const u = pick.u; stopSend(); sendTo(u, [e.latlng.lat, e.latlng.lng]); return; }
    if (plan) { plan.c = [e.latlng.lat, e.latlng.lng]; drawPlan(); }
  });

  // ---- události a hovory ----
  function pickStation() {
    const pool = G.stations.map((s) => ({ s, w: s.type === "SNB" ? 3 : 1 }));
    let r = Math.random() * pool.reduce((n, x) => n + x.w, 0);
    for (const x of pool) { r -= x.w; if (r <= 0) return x.s; }
    return pool[0].s;
  }
  async function spawnEvent(force) {
    if (G.events.length >= 10) return;
    const s = pickStation(), rad = G.territory === "opava" ? 2300 : (s.type === "SNB" ? 3200 : 2200);
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * rad;
    const sn = await snapToRoad([s.lat + (r * Math.cos(a)) / 111320, s.lng + (r * Math.sin(a)) / (111320 * Math.cos(s.lat * Math.PI / 180))]);
    let t = force;
    if (!t) {
      const hour = Math.floor(G.clock % 1440 / 60), night = hour < 5 || hour >= 22;
      const pool = EV_TYPES.map((x) => ({ x, w: x.w * (night ? x.night : 1) }));
      let q = Math.random() * pool.reduce((n, p) => n + p.w, 0);
      t = pool[pool.length - 1].x;
      for (const p of pool) { q -= p.w; if (q <= 0) { t = p.x; break; } }
    }
    const e = { id: "e" + G.seq++, type: t.k, title: t.t, sev: t.sev, lat: sn.pos[0], lng: sn.pos[1], street: sn.name, created: G.clock, ttl: t.ttl, work: t.work, status: "open", people: genPeople(t) };
    G.events.push(e); addEventMarker(e);
    say(`Nový hovor: ${e.title}${e.street ? ", " + e.street : ""}`, "new", true);
    if (e.sev >= 3) pause("závažný hovor");
    if (G.autoDispatch) autoAssign();
  }
  const dist = (u, e) => hav(u.pos, [e.lat, e.lng]);
  function availableFor(e) {
    return G.cars.filter((u) => u.kind === "vb" && ["parked", "patrol", "standing"].includes(u.state) && crew(u).length > 0 && (u.foot || u.fuel > 12)).sort((a, b) => dist(a, e) - dist(b, e));
  }
  function dispatch(u, e) {
    if (u.state === "parked" && !crew(u).length) { toast("V autě nikdo není."); return false; }
    clearArea(u); hideFigures(u); u.dest = null; u.boardCar = null; u.eventId = e.id; e.status = "responding"; e.unitId = u.id; refreshEventMarker(e);
    setPath(u, [u.pos, [e.lat, e.lng]], "dispatched");
    say(`${label(u)} vyjíždí na majáky: ${e.title}.`, "info", true); renderPanel(true); return true;
  }
  function autoAssign() { for (const e of G.events.filter((x) => x.status === "open")) { const u = availableFor(e)[0]; if (!u) break; dispatch(u, e); } }
  function arrive(u) {
    if (u.kind === "stb") {
      const c = G.cases.find((x) => x.id === u.caseId); if (!c) { returnToStation(u); return; }
      const sj = subjects.get(c.id);
      if (sj && hav(u.pos, sj.pos) > 120) { setPath(u, [u.pos, sj.pos], "dispatched"); return; }
      u.state = "working"; u.workLeft = u.mission === "raid" ? 45 : 360;
      if (u.mission === "raid") showFigures(u, [c.lat, c.lng]);
      return;
    }
    const e = G.events.find((x) => x.id === u.eventId);
    if (!e) { returnToStation(u); return; }
    e.status = "onscene"; e.arrived = G.clock; refreshEventMarker(e); u.state = "onscene";
    if (G.autoOut) exitCar(u); else toast(`${label(u)} je na místě. Klikni na auto a dej Vystoupit.`);
  }
  function exitCar(u) {
    const e = G.events.find((x) => x.id === u.eventId); if (!e || u.state !== "onscene") return;
    u.state = "working"; u.workLeft = e.work * (crew(u).length >= 2 ? 0.8 : 1); e.status = "working"; refreshEventMarker(e);
    showFigures(u, [e.lat, e.lng]);
    const base = e.sev >= 3 ? 0.28 : e.sev === 2 ? 0.14 : 0.07;
    if (Math.random() < base) {
      const w = e.sev >= 3 ? [["strelba", 0.4], ["ujizdeni", 0.3], ["utek", 0.3]] : [["utek", 0.5], ["ujizdeni", 0.3], ["strelba", 0.2]];
      let q = Math.random(); e.esc = w[w.length - 1][0];
      for (const [k, p] of w) { q -= p; if (q <= 0) { e.esc = k; break; } }
      e.escAt = u.workLeft * 0.5;
    }
    renderPanel(true);
  }
  function addReport(title, text, caseId) {
    G.reports.unshift({ id: "z" + G.seq++, t: G.clock, title, text, caseId: caseId || null }); if (G.reports.length > 30) G.reports.length = 30;
    say(title, "info");
  }
  function finish(u) {
    const e = G.events.find((x) => x.id === u.eventId), cm = crew(u);
    hideFigures(u);
    if (e) {
      const t = EV_TYPES.find((x) => x.k === e.type), resp = (e.arrived ?? G.clock) - e.created;
      const p = Math.min(0.92, Math.max(0.1, 0.5 + 0.12 * cm.length - 0.06 * t.sev + (resp <= 30 ? 0.12 : resp <= 90 ? 0.04 : -0.05) + (avgSkill(cm) - 60) / 400 - (e.penalty || 0)));
      removeEvent(e);
      const names = cm.map((m) => m.last).join(", ") || "nikdo (posádka padla)", where = e.street ? ` (${e.street})` : "";
      const ppl = (e.people || []).map((x) => ({ name: `${x.first} ${x.last}`, role: x.role }));
      let result, txt;
      if (Math.random() < p) {
        G.solved++; adj("crime", -0.6); adj("satisfaction", 0.4);
        cm.forEach((m) => { m.solved++; m.exp = Math.min(100, m.exp + 0.4); });
        result = "vyřešeno"; txt = `Zasahovali: ${names}. Událost sepsána a vyřešena.`;
        if (Math.random() < (ARR[e.type] || 0) && cm.length) { u.detainees = (u.detainees || 0) + 1; result = "pachatel zadržen"; txt += " Pachatel zadržen, posádka ho odveze na služebnu do CPZ."; }
        if (Math.random() < t.lead) {
          newCase(`Organizovaná skupina (${e.title})`, { lat: e.lat, lng: e.lng, street: e.street, src: "vb", reason: `napojení z události: ${e.title}` });
          txt += " Z výpovědí vyplývá napojení na organizovanou skupinu. Případ je k dispozici pro StB."; pause("zpráva o organizované skupině");
        }
      } else {
        G.failed++; adj("crime", 1.2); cm.forEach((m) => { m.morale = Math.max(0, m.morale - 2); });
        result = "pachatel unikl"; txt = `Zasahovali: ${names}. Pachatel unikl.`;
      }
      if (e.escDone) txt += ` Zvrat: ${ESC_TXT[e.esc]}.`;
      G.spisyVB.unshift({ id: "sv" + G.seq++, t: G.clock, title: e.title + where, crew: names, people: ppl, text: txt, result });
      if (G.spisyVB.length > 100) G.spisyVB.length = 100;
      say(`Spis VB: ${e.title}${where}, ${result}.`, "info");
    }
    returnToStation(u);
  }
  function expire(e) {
    G.failed++; adj("crime", 1.5); adj("satisfaction", -1);
    say(`Bez reakce: ${e.title}. Lidé si stěžují.`, "bad", true); removeEvent(e);
  }

  // ---- případy (VB → StB) a operativní sledování ----
  function newCase(title, o) {
    const c = { id: "k" + G.seq++, title, lat: o.lat, lng: o.lng, street: o.street || "", intel: 0, created: G.clock, src: o.src || "vb", regId: o.regId || null, confirmed: o.src !== "reg", busy: false };
    G.cases.push(c);
    G.spisyStB.unshift({ id: "ss" + G.seq++, caseId: c.id, t: G.clock, title, reason: o.reason || "podezření z protistátní činnosti", notes: [], status: "otevřený" });
    if (c.regId) ensureSubject(c); else addCaseMarker(c);
    say(`Nový případ: ${title}`, "new", true); return c;
  }
  const spisOf = (c) => G.spisyStB.find((s) => s.caseId === c.id);
  function spisNote(c, text, status) {
    const s = spisOf(c); if (!s) return;
    s.notes.push(`${timeStr(G.clock)} · ${text}`); if (s.notes.length > 12) s.notes.shift(); if (status) s.status = status;
  }
  function sendStb(c, u, mission = "watch") {
    if (u.kind !== "stb" || u.state !== "parked" || !crew(u).length) { toast("Posaď do utajeného auta aspoň jednoho příslušníka StB."); return; }
    if (u.fuel < 15) { toast("Auto nemá dost paliva."); return; }
    c.busy = true; u.caseId = c.id; u.mission = mission; u.dest = null;
    setPath(u, [u.pos, [c.lat, c.lng]], "dispatched");
    spisNote(c, mission === "raid" ? `vyslán zásah (${label(u)})` : `vysláno sledování (${label(u)})`);
    say(`${label(u)} (StB) jede na místo případu.`, "info", true); renderPanel(true);
  }
  function resolveRaid(c, u, cm) {
    const ok = Math.random() < Math.min(0.9, 0.4 + 0.22 * c.intel);
    if (Math.random() < 0.2) { say("Při zásahu zazněly výstřely!", "bad", true); cm.forEach((m) => { if (Math.random() < 0.1) killMember(m, { title: c.title }); }); }
    if (ok) {
      G.solved++; const n = 1 + Math.floor(Math.random() * 3); u.detainees = (u.detainees || 0) + n;
      adj("crime", -4); adj("satisfaction", c.confirmed ? -1 : -3);
      spisNote(c, c.confirmed ? `zásah uspěl, zadrženo ${n} osob` : `zadrženo ${n} osob bez důkazů`);
      say(c.confirmed ? `Zásah uspěl, zadrženo ${n}. Převoz na služebnu.` : "Zadržení bez důkazů. Lidé jsou rozhořčeni.", c.confirmed ? "ok" : "bad", true);
    } else { G.failed++; adj("crime", 1); adj("satisfaction", -2); spisNote(c, "zásah selhal, část lidí byla varována"); say("Zásah selhal.", "bad", true); }
    const r = c.regId && G.register.find((x) => x.id === c.regId); if (r) r.status = "prověřen";
    closeCase(c, ok ? "uzavřeno zásahem" : "zásah selhal");
  }
  function finishWatch(u) {
    const c = G.cases.find((x) => x.id === u.caseId), cm = crew(u);
    hideFigures(u);
    if (c) {
      c.busy = false;
      if (u.mission === "raid") resolveRaid(c, u, cm);
      else {
        const r = c.regId ? G.register.find((x) => x.id === c.regId) : null;
        if (Math.random() < 0.28 - (avgSkill(cm) - 50) / 500) { adj("satisfaction", -0.5); spisNote(c, "sledovaný si sledování všiml, nutno se stáhnout"); say(`Sledování prozrazeno: ${c.title}.`, "bad", true); }
        else {
          c.intel = Math.min(2, c.intel + 1);
          if (!c.confirmed) {
            if (Math.random() < (r ? r.susp : 0.3)) { c.confirmed = true; if (r) r.status = "sledován"; spisNote(c, "potvrzeny podezřelé kontakty a tiskoviny"); say(`Sledování potvrdilo podezření: ${c.title}.`, "ok", true); pause("výsledek sledování"); }
            else { if (r) r.status = "prověřen"; spisNote(c, "bez nálezu, osoba je čistá"); closeCase(c, "bez nálezu"); adj("satisfaction", -0.3); say("Sledování skončilo bez nálezu.", "info", true); }
          } else { spisNote(c, c.intel >= 2 ? "síť rozkryta, zásah má vysokou šanci" : "první stopy, další sledování zvýší šanci zásahu"); say(`Sledování: ${c.title}, nové poznatky ve spisu StB.`, "info", true); }
        }
      }
    }
    u.mission = null; returnToStation(u);
  }
  // (zásah dělá auto StB, viz sendStb a resolveRaid)
  function ensureRegister() {
    if (!G.register.length) for (let i = 0; i < 6; i++) {
      const f = Math.random() < 0.3, last = pickA(LAST);
      G.register.push({ id: "r" + G.seq++, first: f ? pickA(FEM) : pickA(FIRST), last: f ? (last.endsWith("ý") ? last.slice(0, -1) + "á" : last + "ová") : last,
        job: pickA(JOBS), susp: 0.15 + Math.random() * 0.55, status: "evidován", lat: null, lng: null, addr: "", reason: pickA(REASONS) });
    }
    G.register.filter((r) => r.lat == null).forEach(async (r) => {
      const s = G.stations[0], a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * 2500;
      const sn = await snapToRoad([s.lat + rr * Math.cos(a) / 111320, s.lng + rr * Math.sin(a) / (111320 * Math.cos(s.lat * Math.PI / 180))]);
      r.lat = sn.pos[0]; r.lng = sn.pos[1]; r.addr = sn.name || "ulice bez názvu";
    });
  }
  function watchPerson(r) {
    if (r.lat == null) { toast("Adresa se ještě zjišťuje."); return; }
    if (!G.cases.some((c) => c.regId === r.id)) { newCase(`Operativní sledování: ${r.first} ${r.last}`, { lat: r.lat, lng: r.lng, street: r.addr, src: "reg", regId: r.id, reason: r.reason }); r.status = "prověřuje se"; }
    caseTab = "cases"; openView("cases");
  }

  // ---- dopisy a občané ----
  function newLetter(viaDesk) {
    if (G.letters.length >= 20) return;
    const t = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    const truth = t.kind === "stopa" ? Math.random() < 0.85 : t.kind === "anonym" ? Math.random() < 0.5 : true;
    G.letters.push({ id: "l" + G.seq++, kind: t.kind, text: t.text, ev: t.ev || null, truth, created: G.clock, desk: !!viaDesk });
    say(viaDesk ? "Občan na služebně podal oznámení (viz Dopisy)." : "Přišel nový dopis.", "new", true);
  }
  function citizenVisit() {
    const s = G.stations[Math.floor(Math.random() * G.stations.length)];
    if (freeAt(s).some((m) => m.kind === "vb")) newLetter(true);
    else { adj("satisfaction", -1); say(`Občan našel zavřenou služebnu ${short(s)}.`, "bad", true); }
  }
  function letterAct(l, act) {
    G.letters = G.letters.filter((x) => x !== l);
    if (act === "vb") {
      if (l.kind === "stopa") {
        if (l.truth) { spawnEvent(EV_TYPES.find((x) => x.k === l.ev)); say("Hlášení od občana ověřuje VB.", "info", true); }
        else { adj("satisfaction", -0.5); say("Udání se nepotvrdilo.", "info", true); }
      } else if (l.kind === "stiznost") { adj("satisfaction", 1); say("Stížnost prošetřena, občan je spokojen.", "ok", true); }
      else say("Anonymní udání nepatří Veřejné bezpečnosti.", "info", true);
    } else if (act === "stb") {
      if (l.kind === "stiznost") { adj("satisfaction", -0.5); say("StB se stížnostmi nezabývá.", "info", true); }
      else {
        const f = Math.random() < 0.3, last = pickA(LAST);
        G.register.push({ id: "r" + G.seq++, first: f ? pickA(FEM) : pickA(FIRST), last: f ? (last.endsWith("ý") ? last.slice(0, -1) + "á" : last + "ová") : last,
          job: pickA(JOBS), susp: l.truth ? 0.6 : 0.1, status: "evidován", lat: null, lng: null, addr: "", reason: pickA(REASONS) });
        ensureRegister(); say("Osoba z udání zapsána do registru StB.", "info", true);
      }
    } else {
      if (l.kind === "stiznost") adj("satisfaction", -1);
      if (l.kind === "stopa" && l.truth) adj("crime", 0.5);
      say("Dopis založen bez dalšího řízení.", "info", true);
    }
    renderPanel(true);
  }


  // ---- sledovaný občan se pohybuje po městě ----
  const subjIcon = (sj) => mkIcon(`<div class="subj">${sj.mode === "car" ? SUBJ_CAR : SUBJ_WALK}</div>`);
  function ensureSubject(c) {
    if (!c.regId || subjects.has(c.id)) return;
    const r = G.register.find((x) => x.id === c.regId); if (!r || r.lat == null) return;
    const sj = { c, r, home: [r.lat, r.lng], pos: [r.lat, r.lng], path: null, d: 0, mode: "walk", pending: false, wait: 0 };
    sj.marker = L.marker(sj.pos, { icon: subjIcon(sj), zIndexOffset: 550 }).addTo(unitLayer);
    sj.marker.on("click", () => { caseTab = "cases"; openView("cases"); });
    subjects.set(c.id, sj);
  }
  function subjLeg(sj) {
    if (sj.pending) return; sj.pending = true;
    const mode = Math.random() < 0.4 ? "car" : "walk", rad = mode === "car" ? 1800 : 600, a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * rad, h0 = sj.home;
    const p = [h0[0] + rr * Math.cos(a) / 111320, h0[1] + rr * Math.sin(a) / (111320 * Math.cos(h0[0] * Math.PI / 180))];
    getRoute([sj.pos, p]).then((line) => {
      sj.pending = false; if (!subjects.has(sj.c.id)) return;
      sj.path = mkPath(line); sj.d = 0;
      if (sj.mode !== mode) { sj.mode = mode; sj.marker.setIcon(subjIcon(sj)); }
    });
  }
  function moveSubject(sj, mv) {
    if (sj.wait > 0) { sj.wait -= mv; return; }
    if (!sj.path) { subjLeg(sj); return; }
    sj.d += (sj.mode === "car" ? 30 / 3.6 * MOVE_CAR * 0.6 : 4.8 / 3.6 * MOVE_FOOT) * mv;
    let done = false; if (sj.d >= sj.path.total) { sj.d = sj.path.total; done = true; }
    const p = posAt(sj.path, sj.d); sj.pos = [p[0], p[1]];
    sj.marker.setLatLng(sj.pos); sj.c.lat = sj.pos[0]; sj.c.lng = sj.pos[1]; sj.r.lat = sj.pos[0]; sj.r.lng = sj.pos[1];
    if (done) { sj.path = null; sj.wait = 4 + Math.random() * 8; }
  }
  function followSubject(u) {
    if (u.mission === "raid") return;
    const sj = subjects.get(u.caseId); if (!sj) return;
    const p = sj.path ? posAt(sj.path, Math.max(0, sj.d - 45)) : sj.pos;
    u.pos = [p[0], p[1]]; if (p[2] != null) u.hd = p[2];
  }
  // ---- panáčci na místě zásahu ----
  function showFigures(u, center) {
    hideFigures(u);
    u.figs = crew(u).map((m, i) => {
      const ang = i * 1.6 + 0.4, off = 9;
      const pos = [center[0] + off * Math.cos(ang) / 111320, center[1] + off * Math.sin(ang) / (111320 * Math.cos(center[0] * Math.PI / 180))];
      const mk = L.marker(pos, { icon: mkIcon(`<div class="walker ${m.kind}">${WALK_SVG}</div>`), zIndexOffset: 620 }).addTo(unitLayer);
      mk.on("click", () => openCard(m)); return mk;
    });
  }
  function hideFigures(u) { (u.figs || []).forEach((f) => f.remove()); u.figs = []; }
  // ---- vystoupení, nastoupení, zvrat, úmrtí ----
  function exitToFoot(u) {
    const cm = crew(u); if (!cm.length) return;
    cm.forEach((m, i) => {
      const w = mkCar(G, u.kind, "Pěšky", u.stationId, true); G.cars.push(w); initCar(w);
      w.pos = [u.pos[0] + (i + 1) * 0.00005, u.pos[1] + 0.00004]; w.state = "standing"; w.marker.setLatLng(w.pos); m.unitId = w.id;
    });
    renderPanel(true);
  }
  function boardNearby(w) {
    const m = crew(w)[0]; if (!m) return;
    const cars = G.cars.filter((c) => !c.foot && c.kind === w.kind && c.state === "standing" && crew(c).length < SEATS).sort((a, b) => hav(w.pos, a.pos) - hav(w.pos, b.pos));
    if (!cars.length || hav(w.pos, cars[0].pos) > 800) { toast("V okolí (800 m) nestojí žádné volné auto."); return; }
    w.boardCar = cars[0].id; setPath(w, [w.pos, cars[0].pos], "moving"); renderPanel(true);
  }
  function arriveMoving(u) {
    if (u.boardCar) {
      const car = carById(u.boardCar), m = crew(u)[0]; u.boardCar = null;
      if (car && m && crew(car).length < SEATS && car.state === "standing") { m.unitId = car.id; toast(`${m.last} nastoupil do auta ${label(car)}.`); removeUnit(u); return; }
    }
    u.state = "standing"; u.path = null;
  }
  function killMember(m, e) {
    const nm = `${rankOf(m)} ${m.first} ${m.last}`;
    G.fallen.push({ name: nm, kind: m.kind, t: G.clock, where: e?.title || "" });
    G.personnel = G.personnel.filter((x) => x !== m); syncCounts(G);
    adj("satisfaction", -3); G.personnel.filter((x) => x.stationId === m.stationId).forEach((x) => { x.morale = clamp(x.morale - 6); });
    say(`PADL: ${nm} zahynul při zásahu (${e?.title || "služba"}).`, "bad", true);
  }
  function escalate(u, e) {
    toast(`Zvrtlo se to: ${ESC_TXT[e.esc]}!`); pause("událost se zvrtla");
    const cm = crew(u);
    if (e.esc === "utek") { u.workLeft += 25; e.penalty = 0.2; }
    if (e.esc === "ujizdeni") { u.workLeft += 30; e.penalty = 0.25; u.fuel = Math.max(0, u.fuel - 12); }
    if (e.esc === "strelba") {
      u.workLeft += 20; e.penalty = 0.15;
      cm.forEach((m) => { if (Math.random() < 0.1) killMember(m, e); else if (Math.random() < 0.25) { m.morale = Math.max(0, m.morale - 15); m.fat = Math.min(100, m.fat + 15); } });
      if (crew(u).length) showFigures(u, [e.lat, e.lng]); else hideFigures(u);
    }
    say(`Zvrat u události ${e.title}: ${ESC_TXT[e.esc]}.`, "bad");
  }
  // ---- tajemník KSČ: varování a konec hry ----
  function tajemnikModal(title, text, btnText, onOk) {
    const modal = h("div", { class: "modalbg", role: "dialog", "aria-modal": "true" },
      h("div", { class: "card modal tajemnik" },
        h("div", { class: "phd" }, h("span", { class: "face", style: "width:84px;height:98px", html: faceSVG(777, "kscs") }), h("div", {}, h("small", { class: "who" }, "Tajemník OV KSČ"), h("h3", {}, title))),
        h("p", {}, text), h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => { modal.remove(); if (onOk) onOk(); } }, btnText))));
    document.body.append(modal);
  }
  function checkParty() {
    if (G.over) return;
    const s = G.satisfaction;
    if (s > 30) { G.w20 = false; G.w10 = false; }
    if (s <= 0) { gameOver(); return; }
    if (s <= 10 && !G.w10) {
      G.w10 = true; G.w20 = true; G.speed = 0; G.budget -= 40000; ledger("Postih KSČ", -40000, "Citelné krácení financí");
      tajemnikModal("Tohle je skandál, soudruhu!", "Kriminalita roste, lidé jsou nespokojení a vám se zjevně nic nedaří. Strana ztrácí trpělivost! Škrtáme vám 40 000 Kčs a dotace klesá na minimum. Ještě jedno selhání a končíte, rozumíte?", "Rozumím");
    } else if (s <= 20 && !G.w20) {
      G.w20 = true; G.speed = 0; G.budget -= 15000; ledger("Postih KSČ", -15000, "Krácení financí za nedůvěru");
      tajemnikModal("Strana vám přestává důvěřovat", "Soudruhu veliteli, výsledky nejsou takové, jaké jsme očekávali. Krátíme vám finance o 15 000 Kčs a dotaci snižujeme. Napravte to, než bude pozdě.", "Rozumím");
    }
  }
  function gameOver(loaded) {
    G.over = true; G.speed = 0; if (!loaded) save();
    tajemnikModal("Konec hry: byl jste odvolán", `Soudruhu, KSČ vás odvolala z funkce. Už nejste náčelníkem SNB. Ve funkci jste vydržel ${Math.floor(G.clock / 1440)} dní.`, "Zpět do menu", () => { cleanup(); ctx.go("games"); });
  }

  // ---- budova, nábor, nákup ----
  function build(s, kind) {
    const price = { repair: 12000, fasada: 45000, cap: 60000 }[kind];
    if (G.budget < price) { toast("Nedostatek peněz v rozpočtu."); return; }
    G.budget -= price; ledger("Budova", -price, `${{ repair: "Oprava budovy", fasada: "Nová fasáda", cap: "Rozšíření kapacity" }[kind]} (${short(s)})`);
    if (kind === "repair") s.cond = Math.min(100, s.cond + 30);
    if (kind === "fasada") { s.fasada = 1; s.cond = Math.min(100, s.cond + 15); adj("satisfaction", 2); G.personnel.filter((m) => m.stationId === s.id).forEach((m) => { m.morale = clamp(m.morale + 5); }); }
    if (kind === "cap") s.cap++;
    say(`Hotovo: ${{ repair: "oprava budovy", fasada: "nová fasáda", cap: "rozšíření kapacity" }[kind]} (${short(s)}).`, "ok", true); renderPanel(true);
  }
  function hire(kind, s) {
    const price = kind === "vb" ? 9000 : 14000;
    if (G.personnel.filter((m) => m.stationId === s.id).length >= capOf(s).people) { toast("Služebna je plná. Rozšiř kapacitu budovy."); return; }
    if (kind === "stb" && s.type !== "SNB") { toast("StB sídlí jen v okresní správě."); return; }
    if (G.budget < price) { toast("Nedostatek peněz v rozpočtu."); return; }
    G.budget -= price; const nm = mkMember(G, kind, s.id, { recruit: true }); G.personnel.push(nm); syncCounts(G);
    ledger("Nákup", -price, `Přijetí příslušníka ${kind === "vb" ? "VB" : "StB"} (${short(s)})`);
    say(`Přijat nový příslušník: ${nm.first} ${nm.last}${nm.code ? " („" + nm.code + "“)" : ""} (${short(s)}).`, "ok", true); renderPanel(true);
  }
  function buyCar(name, s) {
    const m = MODELS[name];
    if (m.kind === "stb" && s.type !== "SNB") { toast("Utajená auta patří jen okresní správě."); return; }
    if (carsAt(s).length >= capOf(s).park) { toast("Parkoviště je plné. Rozšiř kapacitu budovy."); return; }
    if (G.budget < m.price) { toast("Nedostatek peněz v rozpočtu."); return; }
    G.budget -= m.price; const u = mkCar(G, m.kind, name, s.id); G.cars.push(u); initCar(u);
    ledger("Nákup", -m.price, `${name} č. ${u.num} (${short(s)})`); say(`Zakoupeno: ${name} č. ${u.num} pro ${short(s)}.`, "ok", true); renderPanel(true);
  }

  // ---- hospodaření a čas ----
  function daily() {
    G.personnel.forEach((m) => { m.shifts++; });
    const cars = G.cars.filter((c) => !c.foot).length, mult = G.satisfaction < 10 ? 0.4 : G.satisfaction < 20 ? 0.7 : 1;
    const dotace = Math.round((6500 + (G.satisfaction >= 60 ? 1500 : 0)) * mult), platy = G.personnel.length * 130, provoz = cars * 60 + G.stations.length * 200;
    G.budget += dotace - platy - provoz;
    ledger("Dotace", dotace, mult < 1 ? "Krácená dotace (nedůvěra KSČ)" : "Denní rozpočtová dotace");
    ledger("Platy", -platy, `Platy (${G.personnel.length} příslušníků)`); ledger("Provoz", -provoz, "Provoz služeben a aut");
    G.stations.forEach((s) => {
      s.cond = Math.max(0, s.cond - 0.6);
      const mm = s.cond < 40 ? -1 : s.fasada ? 0.5 : 0;
      if (mm) G.personnel.filter((m) => m.stationId === s.id).forEach((m) => { m.morale = clamp(m.morale + mm); });
      if (s.cond < 25) { adj("satisfaction", -0.5); say(`Budova ${short(s)} chátrá. Zaslouží opravu.`, "bad"); }
    });
    G.cpz = Math.max(0, G.cpz - 2);
    adj("crime", 0.25 + G.events.length * 0.4 - 0.3);
    adj("satisfaction", G.crime > 50 ? -(G.crime - 50) / 10 : G.crime < 25 ? 0.4 : 0);
    for (const c of [...G.cases]) if (!c.busy && G.clock - c.created > 4320) {
      if (c.confirmed) { adj("crime", 3); adj("satisfaction", -2); spisNote(c, "případ jste nechal běžet, skupina se rozrostla"); say(`Eskalace: ${c.title}. Skupina se rozrostla.`, "bad", true); closeCase(c, "eskalovalo"); }
      else closeCase(c, "opuštěno");
    }
    if (G.budget < 0) { adj("satisfaction", -2); say("Správa je v mínusu. Nadřízení jsou nespokojení.", "bad", true); }
    say(`Denní uzávěrka: bilance ${dailyNet() >= 0 ? "+" : ""}${Math.round(dailyNet())} Kčs.`, "info");
  }
  let lastDay = Math.floor(G.clock / 1440);
  function step(dt, mv) {
    G.clock += dt;
    const hr = Math.floor(G.clock % 1440 / 60), night = hr < 6 || hr >= 22;
    for (const u of [...G.cars]) {
      const cm = crew(u);
      if (["patrol", "dispatched", "onscene", "working", "returning", "moving", "standing"].includes(u.state)) cm.forEach((m) => { m.fat = Math.min(100, m.fat + dt * (u.state === "standing" ? 0.05 : 0.1)); });
      if (!u.foot && u.fuel <= 8 && ["patrol", "moving", "standing", "dispatched"].includes(u.state)) { toast(`${label(u)}: dochází palivo, vrací se na služebnu.`); returnToStation(u); continue; }
      if (u.state === "patrol") {
        if (cm.length && cm.reduce((n, m) => n + m.fat, 0) / cm.length > 85) { toast(`${label(u)}: posádka je vyčerpaná, vrací se.`); returnToStation(u); continue; }
        if (!u.path) patrolLeg(u); else if (moveUnit(u, mv)) u.path = null;
      } else if (u.state === "dispatched" || u.state === "returning" || u.state === "moving") {
        if (moveUnit(u, mv)) { if (u.state === "dispatched") arrive(u); else if (u.state === "returning") arriveHome(u); else arriveMoving(u); }
      } else if (u.state === "working") {
        if (u.kind === "stb") followSubject(u);
        else { const e = G.events.find((x) => x.id === u.eventId); if (e && e.esc && !e.escDone && u.workLeft <= e.escAt) { e.escDone = true; escalate(u, e); } }
        u.workLeft -= dt; if (u.workLeft <= 0) (u.kind === "stb" ? finishWatch(u) : finish(u));
      }
    }
    for (const sj of subjects.values()) moveSubject(sj, mv);
    G.personnel.forEach((m) => { if (!m.unitId) m.fat = Math.max(0, m.fat - dt * (night ? 0.3 : 0.15)); });
    if (G.events.length < 10 && Math.random() < (0.3 + G.crime / 150) / 60 * dt) spawnEvent();
    if (Math.random() < dt / 180) citizenVisit();
    if (Math.random() < dt / 1440) newLetter(false);
    for (const e of [...G.events]) if (e.status === "open" && G.clock - e.created > e.ttl) expire(e);
    const day = Math.floor(G.clock / 1440); if (day !== lastDay) { lastDay = day; daily(); }
  }
  let last = performance.now(), lastHud = 0, uiTimer = null, saveTimer = null, saving = false, dead = false, raf = 0;
  function tick() {
    if (dead) return;
    if (!document.body.contains(wrap)) { cleanup(); return; }
    const now = performance.now(), real = Math.min((now - last) / 1000, 0.5); last = now;
    if (!G.over) {
      const dt = SPEEDS[G.speed] * real;
      if (dt > 0) step(dt, real * MOVE_MULT[G.speed]);
      checkParty();
    }
    for (const u of G.cars) syncMarker(u);
    if (now - lastHud > 250) { lastHud = now; updateHud(); }
  }
  const frame = () => { if (dead) return; tick(); raf = requestAnimationFrame(frame); };
  raf = requestAnimationFrame(frame);
  uiTimer = setInterval(() => { renderPanel(); renderCalls(); }, 2000);
  saveTimer = setInterval(() => save(), 20000);
  const onHide = () => { save(); };
  window.addEventListener("pagehide", onHide);
  function cleanup() {
    dead = true; cancelAnimationFrame(raf); clearInterval(uiTimer); clearInterval(saveTimer);
    window.removeEventListener("pagehide", onHide);
    try { map.remove(); } catch (_) {}
  }
  async function save(manual) {
    if (saving) return; saving = true;
    try {
      await updateDoc(ref, { ...clean({
        v: 2, budget: G.budget, crime: G.crime, satisfaction: G.satisfaction, clock: G.clock, solved: G.solved, failed: G.failed, seq: G.seq,
        speed: G.speed, paused: G.speed === 0, autoPause: G.autoPause, autoOut: G.autoOut, autoDispatch: G.autoDispatch, cpz: G.cpz,
        over: !!G.over, w20: !!G.w20, w10: !!G.w10, fallen: G.fallen, spisyVB: G.spisyVB, spisyStB: G.spisyStB,
        stations: G.stations, gameDate: dateOf(G.clock).toISOString().slice(0, 10), tutorialDone: !!G.tutorialDone,
        cars: G.cars.filter((c) => !c.foot).map((c) => ({ id: c.id, kind: c.kind, model: c.model, stationId: c.stationId, num: c.num, foot: false, fuel: c.fuel })),
        personnel: G.personnel.map((m) => ({ ...m, unitId: null })),
        events: G.events.map((e) => ({ id: e.id, type: e.type, title: e.title, sev: e.sev, lat: e.lat, lng: e.lng, street: e.street, created: e.created, ttl: e.ttl, work: e.work, status: "open", people: e.people })),
        letters: G.letters, cases: G.cases.map((c) => ({ ...c, busy: false })), register: G.register, ledger: G.ledger, log: G.log
      }), updatedAt: serverTimestamp() });
      if (manual) toast("Hra uložena.");
    } catch (e) { toast("Uložení se nepovedlo: " + e.message); }
    saving = false;
  }

  // ---- start ----
  G.cars.forEach(initCar);
  G.events.forEach((e) => { e.status = "open"; addEventMarker(e); });
  G.cases.forEach((c) => { c.busy = false; if (c.regId) ensureSubject(c); else addCaseMarker(c); });
  ensureRegister();

  // ---- HUD ----
  function updateHud() {
    hud.clock.replaceChildren(h("div", {}, timeStr(G.clock)), h("small", {}, dayStr(G.clock)));
    speedBtns.forEach((b, i) => b.classList.toggle("on", i === G.speed));
    const net = dailyNet();
    hud.budget.val.textContent = kcs(G.budget); hud.budget.sub.textContent = `Rozpočet · ${net >= 0 ? "+" : ""}${Math.round(net)}/den`;
    hud.crime.val.textContent = crimeLabel(G.crime); hud.crime.val.className = "rv " + (G.crime < 25 ? "ok" : G.crime < 50 ? "" : G.crime < 75 ? "warn" : "bad");
    hud.sat.val.textContent = Math.round(G.satisfaction) + " %"; hud.sat.val.className = "rv " + (G.satisfaction >= 60 ? "ok" : G.satisfaction >= 40 ? "" : G.satisfaction >= 25 ? "warn" : "bad");
    const n = G.events.filter((e) => e.status === "open").length + G.letters.length + G.cases.length;
    navBtns.cases.nb.textContent = n || ""; navBtns.cases.nb.style.display = n ? "" : "none";
    for (const k of ["vb", "stb", "fin"]) navBtns[k].nb.style.display = "none";
  }
  function swap(box, node, force) {
    const old = box.firstChild;
    if (!force && old && old.textContent === node.textContent) return;
    box.replaceChildren(node);
  }
  function renderCalls() {
    const open = G.events.filter((e) => e.status === "open");
    swap(callsEl, h("div", {}, open.slice(0, 4).map((e) => h("button", { class: "call sev" + e.sev, onclick: () => openView("event", e.id) },
      h("span", { class: "callic" }, icon("alert", 16)), h("span", {}, h("b", {}, e.title), h("small", {}, e.street || "ulice neznámá")))),
      open.length > 4 ? h("small", { class: "more" }, `+${open.length - 4} dalších hovorů`) : null));
  }

  // ---- karta příslušníka ----
  function openCard(m) {
    const st = memberStatus(m), s = stById(m.stationId), isB = m.kind === "stb", ranks = isB ? RANKS_STB : RANKS_VB, u = m.unitId && carById(m.unitId);
    const close = () => modal.remove(), reopen = () => { close(); openCard(m); renderPanel(true); };
    const attrs = [["Zkušenosti", m.exp], ["Disciplína", m.disc], ["Schopnosti", m.skill], ["Morálka", m.morale], ["Spolehlivost", m.rel], ["Únava", m.fat]];
    const acts = [];
    if (!u) {
      for (const c of carsAt(s).filter((x) => x.state === "parked" && x.kind === m.kind))
        acts.push(mbtn(`Nastoupit do auta ${label(c)} (${crew(c).length}/${SEATS})`, () => { if (board(m, c)) reopen(); }));
      if (!isB) acts.push(mbtn("Vyjít na pěší hlídku", () => { close(); startFoot(m); }, "ghost"));
    } else if (u.state === "parked") {
      acts.push(mbtn("Vystoupit z auta", () => { m.unitId = null; reopen(); }));
      acts.push(mbtn("Otevřít auto", () => { close(); openView("car", u.id); }, "ghost"));
    } else acts.push(mbtn("Otevřít jednotku", () => { close(); openView("car", u.id); }, "ghost"));
    const fire = () => {
      if (m.unitId) { toast("Nejdřív musí být na služebně."); return; }
      if (!confirm(`Propustit ${m.first} ${m.last} ze služby?`)) return;
      G.personnel = G.personnel.filter((x) => x !== m); syncCounts(G);
      G.personnel.filter((x) => x.stationId === m.stationId).forEach((x) => { x.morale = clamp(x.morale - 2); });
      say(`Propuštěn: ${m.first} ${m.last}.`, "info", true); close(); renderPanel(true);
    };
    const modal = h("div", { class: "modalbg", role: "dialog", "aria-modal": "true", onclick: (e) => { if (e.target === modal) close(); } },
      h("div", { class: "card pcard" },
        h("div", { class: "ptop" }, h("h3", {}, "OSOBNÍ KARTA PŘÍSLUŠNÍKA"), h("button", { class: "dx", "aria-label": "Zavřít", onclick: close }, "×")),
        h("div", { class: "phd" }, faceEl(m, 112),
          h("div", {}, h("h2", {}, `${m.first} ${m.last}`), h("div", { class: "muted" }, `${ranks[m.rk]} ${isB ? "StB" : "VB"}`),
            isB ? h("div", { class: "codename" }, "Krycí jméno: ", h("b", {}, `„${m.code}“`)) : null,
            h("span", { class: "pill " + st.tone }, `${st.ico} ${st.txt}`), h("div", { class: "where" }, s.name))),
        h("div", { class: "actions pact" }, acts),
        h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Vlastnost"), h("th", { class: "r" }, "Hodnota"))),
          h("tbody", {}, attrs.map(([k, v]) => h("tr", {}, h("td", {}, k), h("td", { class: "r" }, Math.round(v) + "/100"))))),
        h("h4", {}, "Služební údaje"),
        h("ul", { class: "plist" },
          h("li", {}, "Funkce: " + (m.chief ? (isB ? "vedoucí skupiny" : "velitel služebny") : (isB ? "operativní pracovník" : "příslušník VB"))),
          h("li", {}, `Odpracované směny: ${m.shifts}`), h("li", {}, `${isB ? "Splněné úkoly" : "Vyřešené případy"}: ${m.solved}`),
          h("li", {}, `Kázeňské prohřešky: ${m.inf}`)),
        h("p", { class: "note" }, "Fiktivní postava a modelové statistiky."),
        h("h4", {}, "Administrativa"),
        h("div", { class: "actions" },
          m.rk < ranks.length - 1 && mbtn("Povýšit", () => { m.rk++; m.morale = Math.min(100, m.morale + 8); say(`Povýšen: ${m.first} ${m.last} na hodnost ${ranks[m.rk]}.`, "ok", true); reopen(); }),
          mbtn("Kázeňský trest", () => { m.inf++; m.morale = Math.max(0, m.morale - 8); m.disc = Math.min(100, m.disc + 4); say(`Kázeňský trest: ${m.first} ${m.last}.`, "info", true); reopen(); }, "ghost"),
          mbtn("Propustit", fire, "ghost"), mbtn("Zavřít", close, "ghost"))));
    document.body.append(modal);
  }
  const memberRow = (m) => h("button", { class: "mrow", onclick: () => openCard(m) }, faceEl(m, 34),
    h("span", { class: "mtxt" }, h("b", {}, `${m.first} ${m.last}`),
      h("small", {}, `${rankOf(m)}${m.kind === "stb" ? " · „" + m.code + "“" : ""} · ${memberStatus(m).txt}`)),
    h("span", { class: "sico", title: memberStatus(m).txt }, memberStatus(m).ico));
  const carRow = (u) => h("button", { class: "mrow", onclick: () => openView("car", u.id) },
    h("span", { class: "carico" }, u.foot ? "🚶" : "🚓"),
    h("span", { class: "mtxt" }, h("b", {}, label(u)), h("small", {}, `${STATE_TXT[u.state]} · posádka ${crew(u).length}/${u.foot ? 1 : SEATS}${u.foot ? "" : " · palivo " + Math.round(u.fuel) + " %"}`)));

  // ---- boční panel ----
  let view = null, caseTab = "calls", spisTab = "vb", stbSub = "files", finTab = "shop", ledFilter = "all", shopStation = G.stations[0].id;
  function openView(name, id) {
    view = name ? { name, id } : null;
    sidepanel.style.display = view ? "" : "none"; wrap.classList.toggle("has-panel", !!view);
    for (const k in navBtns) navBtns[k].b.classList.toggle("on", view?.name === k);
    if (view) renderPanel(true);
  }
  const TITLES = { vb: "Vedení VB", stb: "Vedení StB", cases: "Hovory, zprávy a případy", fin: "Obchod a finance", station: "Služebna", car: "Vůz", event: "Hovor", settings: "Nastavení" };
  function renderPanel(force) {
    if (!view) return;
    const node = ({ vb: panelVB, stb: panelStB, cases: panelCases, fin: panelFin, station: panelStation, car: panelCar, event: panelEvent, settings: panelSettings })[view.name]();
    if (!node) { openView(null); return; }
    panelTitle.textContent = TITLES[view.name];
    const st = panelBody.scrollTop; swap(panelBody, node, force); panelBody.scrollTop = st;
  }
  const tabs = (cur, list, set) => h("div", { class: "chips" }, list.map(([k, t]) => h("button", { class: "chipbtn" + (cur === k ? " on" : ""), onclick: () => { set(k); renderPanel(true); } }, t)));

  function panelStation() {
    const s = stById(view.id); if (!s) return null;
    const c = capOf(s), mine = G.personnel.filter((m) => m.stationId === s.id), cars = carsAt(s), parked = cars.filter((x) => x.state === "parked").length;
    const present = mine.filter((m) => !m.unitId || carById(m.unitId)?.state === "parked"), out = mine.filter((m) => !present.includes(m));
    return h("div", {},
      item(rowEl(h("b", {}, s.name), h("span", { class: "chip" }, s.type === "SNB" ? "Okresní správa" : "Obvodní oddělení")),
        rowEl(h("span", {}, "Stav budovy"), h("b", {}, Math.round(s.cond) + " %")), meterEl(s.cond),
        note(`Fasáda: ${s.fasada ? "nová, zlepšuje morálku i náladu lidí" : "původní"} · úroveň kapacity ${s.cap}`),
        h("div", { class: "actions" }, mbtn(`Opravit (${kcs(12000)})`, () => build(s, "repair")),
          !s.fasada && mbtn(`Nová fasáda (${kcs(45000)})`, () => build(s, "fasada"), "ghost"),
          mbtn(`Rozšířit kapacitu (${kcs(60000)})`, () => build(s, "cap"), "ghost"))),
      item(rowEl(h("span", {}, "Příslušníci celkem"), h("b", {}, `${mine.length} / ${c.people}`)),
        rowEl(h("span", {}, "Právě na služebně"), h("b", {}, present.length)),
        rowEl(h("span", {}, "Auta"), h("b", {}, `${cars.length} / ${c.park} míst (na parkovišti ${parked})`)),
        c.cpz ? rowEl(h("span", {}, "Cela předběžného zadržení"), h("b", {}, `${G.cpz} / ${cpzCap()}`)) : null),
      h("h4", {}, `Na služebně (${present.length})`), present.length ? present.map(memberRow) : note("Nikdo tu není."),
      h("h4", {}, `Mimo služebnu (${out.length})`), out.length ? out.map(memberRow) : note("Všichni jsou doma."),
      h("h4", {}, "Auta na parkovišti"), cars.filter((x) => x.state === "parked").map(carRow),
      h("h4", {}, "Auta a lidé v terénu"), G.cars.filter((x) => x.stationId === s.id && x.state !== "parked").map(carRow));
  }
  function panelCar() {
    const u = carById(view.id); if (!u) return null;
    const cm = crew(u), s = stById(u.stationId), open = G.events.filter((e) => e.status === "open").sort((a, b) => hav(u.pos, [a.lat, a.lng]) - hav(u.pos, [b.lat, b.lng])).slice(0, 3);
    const acts = [], is = (...st) => st.includes(u.state);
    const evBtns = () => open.forEach((e) => acts.push(mbtn(`Výjezd: ${e.title}`, () => dispatch(u, e), "ghost")));
    if (is("parked")) {
      if (u.kind === "vb" && !u.foot) acts.push(mbtn("Začít hlídkování", () => { if (!cm.length) toast("Nejdřív posaď do auta příslušníky."); else startPlan(u); }));
      acts.push(mbtn("Poslat", () => startSend(u)));
      if (u.kind === "vb") evBtns();
      else G.cases.filter((c) => !c.busy).slice(0, 3).forEach((c) => { acts.push(mbtn(`Sledovat: ${c.title}`, () => sendStb(c, u, "watch"))); acts.push(mbtn(`Zásah: ${c.title}`, () => sendStb(c, u, "raid"), "ghost")); });
      if (cm.length) acts.push(mbtn("Vystoupit všichni", () => { cm.forEach((m) => { m.unitId = null; }); renderPanel(true); }, "ghost"));
    } else if (is("patrol", "standing", "moving")) {
      acts.push(mbtn("Poslat", () => startSend(u)));
      if (u.kind === "vb") acts.push(mbtn(u.state === "patrol" ? "Změnit oblast hlídkování" : "Hlídkovat tady", () => startPlan(u), "ghost"));
      if (u.state === "standing" && !u.foot && cm.length) acts.push(mbtn("Vystoupit (půjdou pěšky)", () => exitToFoot(u), "ghost"));
      if (u.state === "standing" && u.foot) acts.push(mbtn("Nastoupit do nejbližšího auta", () => boardNearby(u), "ghost"));
      if (u.kind === "vb") evBtns();
      acts.push(mbtn("Vrátit na služebnu", () => returnToStation(u), "ghost"));
    } else if (is("dispatched")) acts.push(mbtn("Zrušit výjezd, vrátit se", () => returnToStation(u), "ghost"));
    else if (is("onscene")) acts.push(mbtn("Vystoupit a řešit událost", () => exitCar(u)));
    return h("div", {}, item(rowEl(h("b", {}, label(u)), h("span", { class: "chip" }, u.foot ? "pěšky" : u.kind === "vb" ? "VB" : "StB (utajené)")),
      note(`${STATE_TXT[u.state]} · služebna ${short(s)}`),
      u.foot ? null : rowEl(h("span", {}, "Palivo"), h("b", {}, Math.round(u.fuel) + " %")), u.foot ? null : meterEl(u.fuel),
      u.detainees ? note(`Veze zadržených: ${u.detainees}`) : null,
      u.area ? note(`Oblast hlídkování: poloměr ${u.area.r} m`) : null),
      h("h4", {}, u.foot ? "Příslušník" : `Posádka ${cm.length}/${SEATS}`),
      cm.length ? cm.map(memberRow) : note("Nikdo nenastoupil. Klikni na příslušníka na služebně a zvol Nastoupit do auta."),
      h("div", { class: "actions pact" }, acts));
  }
  function panelEvent() {
    const e = G.events.find((x) => x.id === view.id); if (!e) return null;
    const cars = availableFor(e).slice(0, 5), u = e.unitId && carById(e.unitId), cm = u && ["onscene", "working"].includes(u.state) ? crew(u) : [];
    const person = (p) => h("div", { class: "mrow nohover" }, h("span", { class: "face", style: "width:34px;height:40px", html: faceSVG(p.seed, "civ") }),
      h("span", { class: "mtxt" }, h("b", {}, `${p.first} ${p.last}`), h("small", {}, p.role)));
    return h("div", {}, item(h("b", {}, e.title), note(EV_DESC[e.type] || ""),
      note(`${e.street || "ulice neznámá"} · nahlášeno ${timeStr(e.created)} · čeká ${Math.round(G.clock - e.created)} min · závažnost ${e.sev}/4`),
      note({ open: "Čeká na hlídku.", responding: "Auto je na cestě.", onscene: "Auto je na místě.", working: "Posádka zasahuje." }[e.status]),
      e.escDone ? h("p", { class: "logline bad" }, "Zvrat: " + ESC_TXT[e.esc]) : null,
      h("div", { class: "actions" }, mbtn("Ukázat na mapě", () => map.flyTo([e.lat, e.lng], 17), "ghost"))),
      h("h4", {}, "Přítomní na místě"), (e.people || []).map(person), cm.map(memberRow),
      e.status === "open" ? h("div", {}, h("h4", {}, "Vyslat auto (výjezd na majáky)"),
        cars.length ? cars.map((c) => item(rowEl(h("span", {}, h("b", {}, label(c)), h("small", {}, ` ${(dist(c, e) / 1000).toFixed(1)} km · posádka ${crew(c).length}`)), mbtn("Výjezd", () => dispatch(c, e)))))
          : note("Žádné auto s posádkou. Posaď příslušníky do auta na služebně.")) : null);
  }
  function panelVB() {
    const fallen = G.fallen.filter((f) => f.kind === "vb");
    return h("div", {}, item(h("b", {}, "Administrativa VB"),
      note(`Příslušníků VB: ${G.personnel.filter((m) => m.kind === "vb").length} · padlých ve službě: ${fallen.length}`),
      note("Povyšování, kázeňské tresty a propouštění najdeš ve složce příslušníka.")),
      G.stations.map((s) => item(rowEl(h("b", {}, short(s)), mbtn("Budova", () => openView("station", s.id), "ghost")),
        note(`Stav budovy ${Math.round(s.cond)} %`), h("h5", {}, "Složky zaměstnanců"), membersOf(s, "vb").map(memberRow))),
      fallen.length ? item(h("b", {}, "Padlí příslušníci"), fallen.map((f) => note(`† ${f.name} (${dayStr(f.t)})`))) : null);
  }
  function panelStB() {
    const snb = G.stations.find((s) => s.type === "SNB") || G.stations[0], fallen = G.fallen.filter((f) => f.kind === "stb");
    const subs = tabs(stbSub, [["files", "Budova a složky"], ["reg", "Operativní sledování"]], (k) => { stbSub = k; });
    const files = h("div", {}, item(h("b", {}, "Administrativa StB"),
      note(`Příslušníků StB: ${G.personnel.filter((m) => m.kind === "stb").length} · padlých ve službě: ${fallen.length}`),
      note("Povyšování, kázeňské tresty a propouštění najdeš ve složce příslušníka.")),
      item(rowEl(h("b", {}, short(snb)), mbtn("Budova", () => openView("station", snb.id), "ghost")), note(`Stav budovy ${Math.round(snb.cond)} %`),
        h("h5", {}, "Složky zaměstnanců"), membersOf(snb, "stb").map(memberRow),
        mbtn(`Přijmout StB (${kcs(14000)})`, () => hire("stb", snb), "ghost")),
      fallen.length ? item(h("b", {}, "Padlí příslušníci"), fallen.map((f) => note(`† ${f.name} (${dayStr(f.t)})`))) : null);
    const reg = h("div", {}, G.register.length ? G.register.map((r) => item(rowEl(h("span", {}, h("b", {}, `${r.first} ${r.last}`), h("small", {}, ` ${r.job}`)), h("small", {}, r.status)),
      note(r.addr ? `Bydliště: ${r.addr}` : "Adresa se zjišťuje…"), note(`Důvod zájmu: ${r.reason}`), mbtn("Sledovat", () => watchPerson(r)))) : note("Registr je prázdný."),
      note("Sledovaný občan se po městě pohybuje (fialová ikona). Pozor: sledování nevinných lidí stojí důvěru obyvatel."));
    return h("div", {}, subs, stbSub === "files" ? files : reg);
  }
  function panelCases() {
    const kinds = { stopa: "Oznámení", stiznost: "Stížnost", anonym: "Anonym" };
    let body;
    if (caseTab === "calls") {
      body = h("div", {}, G.events.length ? G.events.map((e) => item(rowEl(h("span", {}, h("b", {}, e.title), h("br"), h("small", {}, `${e.street || "ulice neznámá"} · ${{ open: "čeká", responding: "auto na cestě", onscene: "auto na místě", working: "zásah" }[e.status]}`)),
        mbtn(e.status === "open" ? "Otevřít" : "Ukázat", () => { openView("event", e.id); map.flyTo([e.lat, e.lng], 17); }, "ghost")))) : note("Klid. Žádný hovor."));
    } else if (caseTab === "letters") {
      body = h("div", {}, G.letters.length ? G.letters.map((l) => item(rowEl(h("b", {}, kinds[l.kind]), h("small", {}, (l.desk ? "osobně na služebně · " : "") + timeStr(l.created))),
        h("p", {}, "„" + l.text + "“"), note(IMPACT[l.kind]),
        h("div", { class: "actions" }, mbtn("Předat VB", () => letterAct(l, "vb")), mbtn("Předat StB", () => letterAct(l, "stb")), mbtn("Založit", () => letterAct(l, "file"), "ghost")))) : note("Žádné nevyřízené dopisy."));
    } else if (caseTab === "spisy") {
      body = h("div", {}, tabs(spisTab, [["vb", `Spisy VB (${G.spisyVB.length})`], ["stb", `Spisy StB (${G.spisyStB.length})`]], (k) => { spisTab = k; }),
        spisTab === "vb"
          ? (G.spisyVB.length ? G.spisyVB.map((s) => item(rowEl(h("b", {}, s.title), h("small", {}, `${dayStr(s.t)} ${timeStr(s.t)}`)),
              note(`Osoby: ${s.people.map((p) => `${p.name} (${p.role})`).join(", ") || "nezjištěny"}`), note(`Posádka: ${s.crew}`), h("p", {}, s.text), h("small", {}, "Výsledek: " + s.result)))
            : note("Zatím žádné spisy VB. Zapisují se po každém výjezdu."))
          : (G.spisyStB.length ? G.spisyStB.map((s) => item(rowEl(h("b", {}, s.title), h("small", {}, s.status)), note("Důvod zájmu: " + s.reason),
              s.notes.length ? s.notes.map((n) => h("p", { class: "logline" }, n)) : note("Zatím bez poznatků.")))
            : note("Zatím žádné spisy StB.")));
    } else {
      body = h("div", {}, G.cases.length ? G.cases.map((c) => item(rowEl(h("b", {}, c.title), h("small", {}, c.busy ? "StB je na místě" : "otevřený")),
        note(`${c.street || "místo neznámé"} · informace ${["žádné", "první stopy", "síť rozkryta"][c.intel]}${c.confirmed ? "" : " · nepotvrzeno"}`),
        note("Když to necháš běžet, po několika dnech se případ zhorší. Zásah i sledování dělá auto StB s posádkou."),
        h("div", { class: "actions" },
          G.cars.filter((u) => u.kind === "stb" && !u.foot && u.state === "parked" && crew(u).length).slice(0, 2).flatMap((u) => [mbtn(`Sledovat: ${label(u)}`, () => sendStb(c, u, "watch")), mbtn(`Zásah: ${label(u)}`, () => sendStb(c, u, "raid"), "ghost")]),
          mbtn("Na mapě", () => map.flyTo([c.lat, c.lng], 17), "ghost"))))
        : note("Žádné otevřené případy. Případ vznikne třeba z vloupání nebo z operativního sledování."));
    }
    return h("div", {}, tabs(caseTab, [["calls", `Hovory (${G.events.length})`], ["letters", `Dopisy (${G.letters.length})`], ["cases", `Případy (${G.cases.length})`], ["spisy", "Spisy"]], (k) => { caseTab = k; }), body);
  }
  function panelFin() {
    let body;
    if (finTab === "shop") {
      const s = stById(shopStation);
      const sel2 = h("select", { onchange: (e) => { shopStation = e.target.value; renderPanel(true); } }, G.stations.map((x) => { const o = h("option", { value: x.id }, x.name); if (x.id === shopStation) o.selected = true; return o; }));
      body = h("div", {}, item(h("label", {}, "Dodat na služebnu", sel2), note(`Auta ${carsAt(s).length}/${capOf(s).park} míst · lidé ${G.personnel.filter((m) => m.stationId === s.id).length}/${capOf(s).people}`)),
        h("h4", {}, "Vozidla"), Object.entries(MODELS).map(([name, m]) => item(rowEl(h("span", {}, h("b", {}, name), h("small", {}, ` ${m.kind === "vb" ? "VB" : "StB"} · ${m.kmh} km/h`)), mbtn(kcs(m.price), () => buyCar(name, s))))),
        h("h4", {}, "Personál"), item(rowEl(h("b", {}, "Příslušník VB"), mbtn(kcs(9000), () => hire("vb", s)))), item(rowEl(h("b", {}, "Příslušník StB"), mbtn(kcs(14000), () => hire("stb", s)))));
    } else {
      const chip = (k, t) => h("button", { class: "chipbtn" + (ledFilter === k ? " on" : ""), onclick: () => { ledFilter = k; renderPanel(true); } }, t);
      const rows = G.ledger.filter((x) => ledFilter === "all" || (ledFilter === "in" ? x.amt > 0 : x.amt < 0));
      body = h("div", {}, item(rowEl(h("b", {}, "Aktuální stav"), h("b", {}, kcs(G.budget))), note(`Očekávaná denní bilance ${dailyNet() >= 0 ? "+" : ""}${Math.round(dailyNet())} Kčs`)),
        h("div", { class: "chips" }, chip("all", "Vše"), chip("in", "Příjmy"), chip("out", "Výdaje")),
        rows.length ? rows.slice(0, 60).map((x) => rowEl(h("span", {}, h("small", {}, dayStr(x.t) + " " + timeStr(x.t)), h("br"), `${x.cat}: ${x.note}`), h("b", { class: x.amt >= 0 ? "pos" : "neg" }, (x.amt >= 0 ? "+" : "") + Math.round(x.amt)))) : note("Zatím žádné záznamy. První uzávěrka je o půlnoci."));
    }
    return h("div", {}, tabs(finTab, [["shop", "Obchod"], ["ledger", "Účetnictví"]], (k) => { finTab = k; }), body);
  }
  function panelSettings() {
    const opt = (key, t, d) => item(h("label", { class: "autosw big" }, h("input", { type: "checkbox", checked: !!G[key], onchange: (e) => { G[key] = e.target.checked; if (key === "autoDispatch" && G[key]) autoAssign(); } }), t), note(d));
    return h("div", {}, opt("autoPause", "Zastavit čas u důležitých událostí", "Čas se zastaví při závažném hovoru, nové zprávě o skupině nebo výsledku sledování."),
      opt("autoOut", "Posádky vystupují samy", "Po příjezdu na místo začne zásah bez tvého kliknutí."),
      opt("autoDispatch", "Automatický výjezd", "Nejbližší auto s posádkou samo vyjede na každý nový hovor."),
      h("h4", {}, "Poslední hlášení"), G.log.slice(0, 15).map((x) => h("p", { class: "logline " + x.tone }, h("small", {}, timeStr(x.t) + " "), x.msg)));
  }

  // ---- tutoriál s tajemníkem ----
  const STEPS = [
    ["Vítejte ve funkci", "Soudruhu veliteli, vítám vás ve funkci vedoucího okresní správy SNB. Pod vaši správu spadá Veřejná bezpečnost i Státní bezpečnost. Lidí, aut a peněz je málo a nahoře se bude chtít všechno najednou."],
    ["Služebna", "Na mapě vidíte domeček, to je vaše služebna. Klikněte na ni. Uvidíte příslušníky, auta na parkovišti a stav budovy. Budovu můžete opravovat, dát jí novou fasádu, nebo zvětšit kapacitu."],
    ["Posádka do auta", "Všichni příslušníci jsou zatím na služebně. Klikněte na příslušníka a zvolte „Nastoupit do auta“. Pak vyberte dalšího a posaďte ho do stejného auta. Aspoň jeden člověk VB musí zůstat na služebně, chodí tam občané."],
    ["Hlídkování", "Pak klikněte na auto a dejte „Začít hlídkování“. Na mapě vyberete oblast. Auto bude jezdit po ulicích. Příslušník může vyjít i na pěší hlídku."],
    ["Nové hovory", "Když přijde hovor, vpravo naskočí čtvereček. Klikněte na něj, zjistíte kde a co se stalo. Pak vyberte auto a dejte výjezd. Pojede na majáky."],
    ["Zásah", "Na místě klikněte na auto a dejte „Vystoupit“. Posádka událost vyřeší, sepíše a odjede. Pak vám pošle zprávu."],
    ["Státní bezpečnost", "Ze zprávy se může ukázat, že jde o organizovanou skupinu. Pak otevřete případ, posaďte do utajeného auta členy StB a pošlete je sledovat. Operativní sledování najdete ve Vedení StB. Pozor na nevinné lidi, lidé si to pamatují."],
    ["Na co dát pozor", "Hlídejte rozpočet, kriminalitu a spokojenost KSČ. Příslušníci se unaví a mohou i padnout. Auto bez paliva se musí vrátit a natankování stojí 100 Kčs. Všechny výjezdy a sledování se zapisují do Spisů. Když vám důvěra klesne pod 20 %, přijdu za vámi. Hodně zdaru, soudruhu."]
  ];
  let stepNo = 0;
  const tutorEl = h("div", { class: "tutor", style: "display:none" });
  wrap.append(tutorEl);
  function showTutor() {
    const [t, txt] = STEPS[stepNo], last = stepNo === STEPS.length - 1;
    tutorEl.style.display = "";
    tutorEl.replaceChildren(h("span", { class: "face", style: "width:84px;height:98px", html: faceSVG(777, "kscs") }),
      h("div", { class: "tbody" }, h("small", {}, `Tajemník OV KSČ · krok ${stepNo + 1}/${STEPS.length}`), h("h4", {}, t), h("p", {}, txt),
        h("div", { class: "actions" }, mbtn(last ? "Rozumím, začínám" : "Další", () => { if (last) endTutor(); else { stepNo++; showTutor(); } }),
          !last && mbtn("Přeskočit tutoriál", endTutor, "ghost"))));
  }
  function endTutor() { tutorEl.style.display = "none"; G.tutorialDone = true; if (G.speed === 0) G.speed = 1; updateHud(); save(); }
  updateHud(); renderCalls();
  if (G.over) gameOver(true); else if (!G.tutorialDone) showTutor();
  window.__vsl = { get G() { return G; }, step, tick, board, dispatch, exitCar, startPlan, confirmPlan, openView, openCard, newCase, sendStb, spawnEvent, daily, save, initCar, startFoot, sendTo, exitToFoot, boardNearby, escalate, killMember, checkParty, ensureSubject, subjects };
}
