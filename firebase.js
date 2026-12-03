// =====================================================================
//  FIREBASE – přihlášení (účty) a databáze (uložené hry)
//  Tento soubor řeší jen komunikaci s Firebase. Herní logika je v index.html,
//  vzhled v grafika.css.
// =====================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, sendPasswordResetEmail, updateProfile } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, collection, query, where, writeBatch, setDoc, deleteDoc,
  updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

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

export {
  db, doc, getDoc, getDocs, collection, query, where, writeBatch, setDoc, deleteDoc, updateDoc, serverTimestamp,
  watchAuth, getProfile, login, register, logout, resetPassword, errText
};
