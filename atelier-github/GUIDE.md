# Kifach tkhdem l-app bla Claude

L-app kat-tkoun f **GitHub Pages**. L-data, les comptes w tsawer kaykounou f **Firebase**. Khass 30 d9i9a ta9riban, merra wa7da.

## 1. Firebase (l-data)

1. Dkhel l https://console.firebase.google.com b compte Google, w klik **Create a project**. Khlih f plan **Spark** (fabor, bla carte).
2. **Authentication** > **Get started** > **Email/Password** > **Enable** > **Save**.
3. **Authentication** > **Users** > **Add user**: zid compte lik, w compte l kol wa7ed khdam m3ak. Koul wa7ed b mot de passe dyalo.
4. Copier **User UID** dyal kol compte.
5. **Firestore Database** > **Create database** > khtar region f Europe > **production mode**.
6. **Firestore Database** > **Rules**: mse7 dakchi li kayn, w 7et l-contenu dyal `firestore.rules`.
   - Beddel `UID_DU_PATRON` b l-UID dyalek.
   - Beddel `UID_EMPLOYE_1`, `UID_EMPLOYE_2` b dyal l-khddama. Li ma-7tajitich, mse7ha.
   - Klik **Publish**.
7. **Project settings** (la roue) > **General** > **Your apps** > `</>` (Web) > 3tih smiya > **Register app**. Ghadi yban lik `firebaseConfig`.

## 2. config.js

7ell `config.js` b Bloc-notes, w copier fih `apiKey`, `authDomain`, `projectId`, `appId` dyal `firebaseConfig`. Sauvegarder.

Had les valeurs machi mots de passe. 3adi ykounou f GitHub, w 3adi ila GitHub sift lik alerte "Google API Key". Li kay7mi l-data homa les comptes w les règles dyal l-étape 1.6.

**3emmrek ma t7et f GitHub** chi mot de passe wla sauvegarde dyal l-atelier.

## 3. GitHub (l-site)

1. Dkhel l https://github.com > **New repository**. Smiya: `atelier`. Khtar **Public** (f plan fabor, Pages khass repository public).
2. **uploading an existing file** > jerr ga3 les fichiers li dakhel had l-dossier (machi l-zip) > **Commit changes**.
3. **Settings** > **Pages** > **Deploy from a branch** > branch `main`, dossier `/ (root)` > **Save**.
4. Tsenna chi d9i9a. L-lien kaykoun: `https://SMIYTEK.github.io/atelier/`

## 4. Nqel l-data l-9dima

1. F l-app l-9dima (f Claude): **Réglages** > **Télécharger toutes les données**.
2. F l-app jdida, dkhel b compte dyal patron: **Réglages** > **Restaurer une sauvegarde** > khtar l-fichier.
3. Mn had l-we9t, khdem ghir f l-app jdida. Jouj l-apps ma-merboutinch.

Tsawer ma-kaynin-ch f l-fichier dyal sauvegarde.

## 5. F tele

7ell l-lien, dkhel b compte, w mn menu dyal navigateur khtar **Ajouter à l'écran d'accueil**. Ghadi tban b7al app.

## Zid wla 7eyyed khdam

- **Zid:** Authentication > Users > Add user, copier l-UID, zidou f **Rules** > **Publish**.
- **7eyyed:** 7eyyed l-UID mn **Rules** > **Publish**, w mse7 l-compte f Users.

## Chkoun y9der ydir chno

- **Patron:** kolchi, w howa bou7dou li kaybeddel les réglages w l-logo.
- **Khddama:** appareils, pièces, clients, devis, factures w paiements. Kaychoufou 7ta l-chiffre d'affaires.
- Facture émise: 7ta wa7ed ma y9der ymse7ha wla ybeddel les lignes dyalha.

## Bach yb9a khdam

- Kol simana: **Réglages** > **Télécharger toutes les données**.
- F Firebase, chouf **Usage** mn we9t l we9t: l-7dd fabor howa 1 GiB dyal data w 50 000 lectures f nhar.
- Ma-tmse7ch l-projet Firebase wla l-compte Google dyalo.

## Ila kan mochkil

- **"Configuration à terminer":** `config.js` khawi.
- **"Ce compte n'est pas encore autorisé":** copier l-UID li ban f l-message w zidou f **Rules**.
- **"Connexion impossible":** raje3 les valeurs f `config.js`, w chouf wach Email/Password activé.
