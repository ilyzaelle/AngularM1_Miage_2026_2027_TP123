# Rapport — Partage musical et playlists

## Objectif

Faire évoluer la bibliothèque audio personnelle en espace de partage musical,
avec playlists, découverte de contenus et règles de confidentialité cohérentes.

## Choix techniques

- Le partage de toute la bibliothèque est contrôlé par le profil (`private` par
  défaut) ; les pistes n'ont pas de visibilité individuelle.
- Une playlist est privée par défaut et peut être rendue publique à sa création
  ou modifiée ensuite.
- Ajouter une piste externe à une playlist crée une référence vers la piste. Une
  piste est accessible si sa bibliothèque est publique ou si elle est référencée
  par une playlist publique.
- Importer une playlist publique crée une copie indépendante : une playlist
  privée et de nouvelles métadonnées de pistes, avec les fichiers audio copiés
  dans la bibliothèque de l'importateur.
- Les fichiers audio restent stockés sur disque ; MongoDB conserve les profils,
  playlists et métadonnées.
- L'interface Angular rassemble « Mes playlists » et « Découverte ». Le menu
  d'ajout à une playlist propose les playlists personnelles et « New » pour
  créer une playlist en y ajoutant automatiquement le morceau.

## Fonctionnalités réalisées

- Réglage global de visibilité de la bibliothèque dans les préférences du profil.
- Création, consultation, renommage, changement de visibilité et suppression
  des playlists.
- Ajout d'une piste à une playlist, possibilité d'avoir plusieurs playlists ou
  aucune, et retrait d'une piste sans supprimer son fichier.
- Recherche et découverte des pistes publiques récemment ajoutées.
- Découverte des playlists publiques et recherche des profils publics.
  Les playlists publiques de profils privés restent visibles sans révéler le
  propriétaire.
- Recherche globale accessible par la barre de navigation, avec une page de
  résultats dédiée regroupés dans l'ordre profils, playlists puis morceaux.
  Chaque section dispose de sa pagination. Les profils et playlists s'ouvrent
  dans des pages de détail dédiées. L'historique local des 20 dernières visites
  permet de revenir en arrière. La recherche locale a été retirée des pages
  Bibliothèque et Playlists.
- Consultation des morceaux d'une playlist, lecture et ajout d'un morceau
  partagé à une playlist personnelle.
- Lecture d'une playlist dans l'ordre ou en mode aléatoire sans répétition ;
  lancer un morceau individuel construit la file à partir de ce morceau, sans
  réinclure ceux qui le précèdent.
- Import de playlist publique comme copie privée indépendante.

## Fichiers principaux

- Backend : `backend/src/app.js`,
  `backend/src/models/User.js`, `backend/src/models/Track.js` et
  `backend/src/models/Playlist.js`.
- Frontend : `frontend-starter/src/app/components/playlists-page/`,
  `frontend-starter/src/app/components/tracks-page/` et
  `frontend-starter/src/app/components/profile-page/`.
- Rendu partagé des morceaux : `frontend-starter/src/app/shared/components/audio-track-row/`,
  utilisé dans la bibliothèque, la découverte, les profils et les playlists ;
  la bibliothèque conserve sa présentation historique.
- Recherche globale : `frontend-starter/src/app/shared/components/global-search/`,
  intégrée à la navigation authentifiée ; page de résultats :
  `frontend-starter/src/app/components/search-results-page/`.
- Pages de détail : `frontend-starter/src/app/components/public-profile-page/`
  et `frontend-starter/src/app/components/public-playlist-page/`.
- Historique de navigation local : `frontend-starter/src/app/shared/services/navigation-history.service.ts`.
- Services et modèles : `frontend-starter/src/app/shared/services/playlist.service.ts`,
  `frontend-starter/src/app/shared/models/playlist.model.ts`.
- Documentation : `API_CONTRACT.md` et `README.md`.

## Résultats des vérifications

- Backend, `cd backend && npm test` : **6 tests réussis**.
- Frontend, `cd frontend-starter && npm test -- --watch=false` :
  **70 tests réussis** dans 17 fichiers.
- Build, `cd frontend-starter && npm run build` : **réussi**.
- Le frontend affiche un avertissement avec Node.js 25.6.1, version impaire non
  LTS ; tests et build passent néanmoins.

Les tests couvrent les valeurs par défaut et validations des modèles, le refus
des visibilités inconnues, l'authentification, les appels de service et les
principaux parcours de playlist côté interface. Ils ne constituent pas un test
d'intégration avec une base MongoDB en fonctionnement.

## Limites connues

La limite d'upload est de 50 Mo, conformément à la configuration backend.
L'import d'une playlist copie les fichiers et métadonnées ; il n'est pas
synchronisé avec la playlist source.
