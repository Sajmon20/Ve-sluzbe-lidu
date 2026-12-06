// =====================================================================
//  FIREBASE – přihlášení (účty) a databáze (uložené hry)
//  Tento soubor řeší jen komunikaci s Firebase. Herní logika je v index.html,
//  vzhled v grafika.css.
// =====================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, sendPasswordResetEmail, updateProfile } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, collection, query, where, writeBatch, setDoc, deleteDoc,
  updateDoc, serverTimestamp, addDoc, limit, orderBy, onSnapshot, arrayUnion, arrayRemove, deleteField } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ===== firebase.js =====
// Firebase – inicializace (verze z CDN, funguje na GitHub Pages bez buildu)
const firebaseConfig = {
  apiKey: "AIzaSyDA1jnxvdwee9vNGCifsNPYq7-6rP5zenk",
  authDomain: "cssr-hra.firebaseapp.com",
  projectId: "cssr-hra",
  storageBucket: "cssr-hra.firebasestorage.app",
  messagingSenderId: "3736626978",
  appId: "1:3736626978:web:beeda5dd7a7351be15677b",
  measurementId: "G-Y22E6NPKZ9"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ===== auth.js =====
const NICK_RE = /^[a-zA-Z0-9_.-]{3,20}$/;
const FAKE_DOMAIN = "@hrac.cssr-hra.local";   // pro účty jen s přezdívkou
const fakeEmail = (nick) => nick.toLowerCase() + FAKE_DOMAIN;

let pending = null; // běžící registrace – watchAuth na ni počká

const ERRORS = {
  "auth/invalid-credential": "Špatná přezdívka/e-mail nebo heslo.",
  "auth/invalid-login-credentials": "Špatná přezdívka/e-mail nebo heslo.",
  "auth/user-not-found": "Účet neexistuje.",
  "auth/wrong-password": "Špatné heslo.",
  "auth/email-already-in-use": "Tahle přezdívka nebo e-mail už je obsazený.",
  "auth/weak-password": "Heslo musí mít aspoň 6 znaků.",
  "auth/invalid-email": "E-mail nemá správný tvar.",
  "auth/too-many-requests": "Příliš mnoho pokusů. Zkus to za chvíli.",
  "auth/network-request-failed": "Chyba připojení. Zkontroluj internet.",
  "auth/operation-not-allowed": "Ve Firebase není zapnuté přihlášení e-mailem a heslem."
};
const errText = (e) => ERRORS[e.code] || e.message || ("Něco se nepovedlo: " + e.code);

function watchAuth(cb) {
  onAuthStateChanged(auth, async (user) => {
    if (pending) { try { await pending; } catch (_) {} }
    cb(user);
  });
}

async function getProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
}

async function login(id, password) {
  id = id.trim();
  const email = id.includes("@") ? id : fakeEmail(id);
  await signInWithEmailAndPassword(auth, email, password);
}

function register(data) {
  pending = doRegister(data);
  return pending;
}

async function doRegister({ nickname, email, password }) {
  nickname = nickname.trim();
  email = (email || "").trim();
  if (!NICK_RE.test(nickname))
    throw { code: "custom", message: "Přezdívka: 3–20 znaků, jen písmena bez diakritiky, čísla, tečka, podtržítko, pomlčka." };
  const key = nickname.toLowerCase();
  if ((await getDoc(doc(db, "nicknames", key))).exists())
    throw { code: "custom", message: "Tahle přezdívka je už obsazená." };

  const realEmail = email !== "";
  const cred = await createUserWithEmailAndPassword(auth, realEmail ? email : fakeEmail(nickname), password);
  await updateProfile(cred.user, { displayName: nickname });

  const batch = writeBatch(db);
  batch.set(doc(db, "users", cred.user.uid), {
    nickname, hasEmail: realEmail, clanId: null,
    stats: { solved: 0, daysInOffice: 0, tasksDone: 0 },
    createdAt: serverTimestamp()
  });
  batch.set(doc(db, "nicknames", key), { uid: cred.user.uid });
  await batch.commit();
}

const logout = () => signOut(auth);
const resetPassword = (email) => sendPasswordResetEmail(auth, email);


// ---------------------------------------------------------------------
//  KLANY, CHAT A STATISTIKY (Firestore)
// ---------------------------------------------------------------------
export async function loadMyClan(uid) {
  const snap = await getDocs(query(collection(db, "clans"), where("memberUids", "array-contains", uid), limit(1)));
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}
export async function listClans() {
  const snap = await getDocs(query(collection(db, "clans"), limit(50)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function createClan(uid, nick, name) {
  return addDoc(collection(db, "clans"), { name, ownerUid: uid, ownerName: nick, memberUids: [uid], memberNames: { [uid]: nick }, createdAt: serverTimestamp() });
}
export async function joinClan(id, uid, nick) {
  await updateDoc(doc(db, "clans", id), { memberUids: arrayUnion(uid), ["memberNames." + uid]: nick });
}
export async function leaveClan(id, uid, last) {
  if (last) { await deleteDoc(doc(db, "clans", id)); return; }
  await updateDoc(doc(db, "clans", id), { memberUids: arrayRemove(uid), ["memberNames." + uid]: deleteField() });
}
export async function sendChat(path, uid, name, text) {
  await addDoc(collection(db, ...path, "messages"), { uid, name, text, t: serverTimestamp() });
}
export function watchChat(path, cb, onErr) {
  return onSnapshot(query(collection(db, ...path, "messages"), orderBy("t", "desc"), limit(60)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()), onErr);
}
export async function loadStats(uid) {
  const snap = await getDocs(query(collection(db, "games"), where("ownerUid", "==", uid)));
  const list = snap.docs.map((d) => {
    const g = d.data();
    return { name: g.name, territory: g.territory, days: Math.floor((g.clock || 0) / 1440), solved: g.solved || 0, failed: g.failed || 0, budget: g.budget || 0, fallen: (g.fallen || []).length, over: !!g.over };
  });
  const sum = (k) => list.reduce((n, g) => n + g[k], 0), solved = sum("solved"), failed = sum("failed");
  return { games: list.length, days: sum("days"), longest: Math.max(0, ...list.map((g) => g.days)), solved, failed,
    rate: solved + failed ? Math.round(100 * solved / (solved + failed)) : 0, fallen: sum("fallen"), over: list.filter((g) => g.over).length, list };
}

export {
  db, doc, getDoc, getDocs, collection, query, where, writeBatch, setDoc, deleteDoc, updateDoc, serverTimestamp,
  watchAuth, getProfile, login, register, logout, resetPassword, errText
};
