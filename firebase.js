// Firebase – inicializace (verze z CDN, funguje na GitHub Pages bez buildu)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDA1jnxvdwee9vNGCifsNPYq7-6rP5zenk",
  authDomain: "cssr-hra.firebaseapp.com",
  projectId: "cssr-hra",
  storageBucket: "cssr-hra.firebasestorage.app",
  messagingSenderId: "3736626978",
  appId: "1:3736626978:web:beeda5dd7a7351be15677b",
  measurementId: "G-Y22E6NPKZ9"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
