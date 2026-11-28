import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, sendPasswordResetEmail, updateProfile
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc, getDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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
export const errText = (e) => ERRORS[e.code] || e.message || ("Něco se nepovedlo: " + e.code);

export function watchAuth(cb) {
  onAuthStateChanged(auth, async (user) => {
    if (pending) { try { await pending; } catch (_) {} }
    cb(user);
  });
}

export async function getProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
}

export async function login(id, password) {
  id = id.trim();
  const email = id.includes("@") ? id : fakeEmail(id);
  await signInWithEmailAndPassword(auth, email, password);
}

export function register(data) {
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

export const logout = () => signOut(auth);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
