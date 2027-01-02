# Kifach tkhdem l-app bla Claude

L-app kat-tkoun f **GitHub Pages**. L-data, les comptes w tsawer kaykounou f **Firebase**. Khass 30 d9i9a ta9riban, merra wa7da.

## 1. Firebase (l-data)

1. Dkhel l https://console.firebase.google.com b compte Google dyal **patron**, w klik **Create a project**. Khlih f plan **Spark** (fabor, bla carte).
2. **Authentication** > **Get started** > **Email/Password** > **Enable** > **Save**.
3. **Firestore Database** > **Create database** > khtar region f Europe > **production mode**.
4. **Project settings** (la roue) > **General** > **Your apps** > `</>` (Web) > 3tih smiya > **Register app**. Ghadi yban lik `firebaseConfig`.

## 2. GitHub (l-site)

1. Dkhel l https://github.com/new. Smiya: `atelier`. Khtar **Public** w activer **Add README** > **Create repository**.
2. **Add file** > **Upload files** > jerr ga3 les fichiers li dakhel had l-dossier (machi l-zip) > **Commit changes**.
3. **Settings** > **Pages** > **Deploy from a branch** > branch `main`, dossier `/ (root)` > **Save**.
4. Tsenna chi d9i9a. L-lien kaykoun: `https://SMIYTEK.github.io/atelier/`

## 3. Rbet l-site b Firebase

1. 7ell l-lien. Ghadi tban page **Relier Firebase**.
2. Copier l-bloc `firebaseConfig` kamel mn Firebase w colléh fih > **Relier**.
3. **Télécharger config.js**, w uploadih f GitHub (**Add file** > **Upload files**). Ghadi yji f blast l-9dim.
4. Klik **Continuer**.

Had les valeurs machi mots de passe. 3adi ykounou f GitHub, w 3adi ila GitHub sift alerte "Google API Key". Li kay7mi l-data homa les comptes w les règles.

**3emmrek ma t7et f GitHub** chi mot de passe wla sauvegarde dyal l-atelier.

## 4. Compte dyal patron (merra w7da)

1. F l-site: **Créer un compte** > smiya, dwr (Gérant), email w mot de passe.
2. Klik **"Vous êtes le patron et vous installez l'application ?"** > **Copier les règles**. Kaykounou deja m3emrin b l-identifiant dyalek.
3. F Firebase: **Firestore Database** > **Rules** > mse7 kolchi, coller > **Publish**.
4. Rje3 l l-site w klik **Vérifier**. Ila tleb smiya w dwr, 3emmerhom. Safi, nta **administrateur**.

## 5. Les comptes dyal l-khddama

1. Sift lihom l-lien dyal l-site. Kol wa7ed klik **Créer un compte**, w kteb smiytou w **dwr dyalo f charika**.
2. L-admin kaybanou lih f page **Techs** > **Demandes à valider** > **Accepter** wla **Refuser**.
3. Mli yqbel, l-page dyal l-khdam kat-7ell bou7dha.
4. Ila chi wa7ed khrej mn l-khedma: **Techs** > **Suspendre**. Kay-tqta3 3lih l-accès f l-7in.

Ma-kayn-ch 7aja khra t-tbeddel f Firebase mli tzid khdam.

## 6. Nqel l-data l-9dima

1. F l-app l-9dima (f Claude): **Réglages** > **Télécharger toutes les données**.
2. F l-app jdida, dkhel b compte dyal patron: **Réglages** > **Restaurer une sauvegarde** > khtar l-fichier.
3. Mn had l-we9t, khdem ghir f l-app jdida. Jouj l-apps ma-merboutinch.

Tsawer ma-kaynin-ch f l-fichier dyal sauvegarde.

## 7. F tele

7ell l-lien, dkhel b compte, w mn menu dyal navigateur khtar **Ajouter à l'écran d'accueil**. Ghadi tban b7al app.

## Chkoun y9der ydir chno

- **Administrateur:** kaychouf w kaybeddel kolchi. Howa bou7dou li kaymse7, kay-qbel les comptes, kaybeddel les droits, les réglages w l-logo.
- **Équipe:** kayzid w kaybeddel les appareils w les clients, w kaychouf les pièces. Ma kaychouf-ch les prix wla les factures.
- **Droits zaydin** (l-admin kay-cocher-hom f page **Techs** > **Gérer**): "Factures et prix" w "Modifier le stock".
- Facture émise: 7ta wa7ed ma y9der ymse7ha wla ybeddel les lignes dyalha.

## Bach yb9a khdam

- Kol simana: **Réglages** > **Télécharger toutes les données**.
- F Firebase, chouf **Usage** mn we9t l we9t: l-7dd fabor howa 1 GiB dyal data w 50 000 lectures f nhar.
- Ma-tmse7ch l-projet Firebase wla l-compte Google dyalo.

## Ila kan mochkil

- **"Relier Firebase"** kat-ban l chi khdam: `config.js` li f GitHub mazal khawi. 3awed étape 3.
- **"Règles à publier"** wla **"Accès refusé"**: `firestore.rules` jdid mazal ma-t-publiach f Firebase.
- **"Connexion impossible":** raje3 les valeurs f `config.js`, w chouf wach Email/Password activé.

## Ila 7eyyenti l-app (version jdida)

Uploadi ga3 les fichiers jdad **men ghir `config.js`** f nefs l-repository (**Add file** > **Upload files**), ghadi yjiw f blast l-9dam.
**Ma t3awdch t-uploadi `config.js`**, 7it dyalek fih les valeurs dyal Firebase.

Had l-version fiha fichier jdid `app.js` (darouri yt-uploada m3a lokhrin), w `firestore.rules` tbeddel: khass t-dir lih copier/coller f Firebase (**Firestore Database** > **Rules** > **Publish**) bach t-khdem l-7imaya jdida. Ma-tnsach t-3ewed `UID_DU_PATRON` b l-identifiant dyal l-patron.
