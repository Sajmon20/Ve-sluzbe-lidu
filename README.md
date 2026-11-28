# Ve službě lidu! (V1, Etapa 1)

## Nastavení Firebase (jednorázově)
1. Authentication → Sign-in method → zapnout **E-mail/heslo**.
2. Authentication → Settings → Authorized domains → přidat `TVOJEJMENO.github.io`.
3. Firestore Database → vytvořit databázi → záložka Rules → vložit obsah `firestore.rules` → Publish.

## Nasazení na GitHub Pages
1. Nahrát celý obsah složky do repozitáře (index.html musí být v kořeni).
2. Settings → Pages → Source: *Deploy from a branch* → `main` / `/ (root)`.
3. Otevřít `https://TVOJEJMENO.github.io/NAZEV-REPA/`.

Lokálně nejde otevřít dvojklikem (moduly) – spusť `python3 -m http.server` a otevři `http://localhost:8000`.
