# Forme et santé

App web installable qui affiche un conseil du jour, des repères de santé et l'activité sportive à partir d'Intervals.icu.

## Mettre en ligne avec GitHub Pages

1. Sur https://github.com/new, crée un dépôt **public** nommé `forme-sante`.
2. Clique sur « uploading an existing file » et glisse **le contenu** de ce dossier, sous-dossier `icones` compris. `index.html` doit être à la racine.
3. Valide avec « Commit changes ».
4. Dans Settings, puis Pages, choisis « Deploy from a branch », la branche `main` et `/ (root)`, puis enregistre.
5. Après une à deux minutes, ouvre `https://TON-NOM.github.io/forme-sante/`.

Ne mets jamais ta clé API dans ces fichiers : elle se saisit dans l'app.

## Installer sur Android

Ouvre l'adresse dans Chrome, puis le menu à trois points et « Installer l'application » ou « Ajouter à l'écran d'accueil ».

## Données

- La clé API et la dernière copie des données sont enregistrées en clair dans le navigateur de l'appareil.
- La clé donne accès à tout le compte Intervals. N'utilise l'app que sur tes appareils.
- « Retirer ma clé » efface les deux. En cas de doute, régénère la clé dans les réglages d'Intervals.
- L'app envoie uniquement des lectures à Intervals.icu et n'utilise aucun autre service.

## Modifier

- `moteur.js` : connexion, copie hors ligne, conversion des données.
- `app.js` : seuils, conseils et graphiques.
- `app.css` : couleurs et mise en page.

`d3.js` regroupe des modules D3 (licence ISC, Mike Bostock).

Les conseils sont automatiques et ne remplacent pas un avis médical.
