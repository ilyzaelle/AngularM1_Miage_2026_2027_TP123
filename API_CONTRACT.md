# Contrat HTTP - TP1 à TP3

Base : `/api`. Sauf inscription et connexion, envoyer
`Authorization: Bearer <token>`.

Le backend utilise Express, Mongoose et MongoDB. MongoDB conserve les
utilisateurs et métadonnées ; les octets audio restent sur le disque dans
`backend/data/uploads`.

| Méthode | Route | Requête | Réponse principale |
|---|---|---|---|
| GET | `/health` | - | `{ "status": "ok" }` |
| POST | `/auth/register` | `{name,email,password}` | `201 {token,user}` |
| POST | `/auth/login` | `{email,password}` | `200 {token,user}` |
| GET | `/users/me` | JWT | `200 User` avec préférences et visibilité de bibliothèque |
| PUT | `/users/me` | `{name?,libraryVisibility?,chladniQuality?,chladniGrainPreset?,chladniGrainDensity?,chladniEquation?,eqGains?}` + JWT | `200 User` |
| GET | `/users/discover?q=&page=1&limit=10` | JWT | `Page<PublicProfileSearchResult>` |
| GET | `/users/:id/public?page=1&limit=10` | JWT | Profil public, bibliothèque audio et playlists publiques |
| GET | `/audio-tracks?page=1&limit=5` | JWT | `Page<AudioTrack>` de la bibliothèque personnelle |
| GET | `/audio-tracks/discover?q=&page=1&limit=5` | JWT | `Page<AudioTrack>` publique, triée des plus récentes |
| POST | `/audio-tracks` | multipart : `audio`, `title` | `201 AudioTrackUploadResponse` si nouveau média ; `200 AudioTrackUploadResponse` si la source existante est réutilisée |
| PUT | `/audio-tracks/:id` | `{title}` + JWT | Piste renommée (propriétaire uniquement) |
| GET | `/audio-tracks/:id/audio` | JWT | Flux audio autorisé |
| DELETE | `/audio-tracks/:id` | JWT | `204` (propriétaire uniquement) |
| GET | `/playlists` | JWT | Playlists personnelles |
| GET | `/playlists/discover?q=&page=1&limit=10` | JWT | `Page<Playlist>` publiques |
| POST | `/playlists` | `{name,visibility?,audioTrackId?}` + JWT | `201 Playlist` |
| GET | `/playlists/:id` | JWT | Détail et `audioTracks` accessibles |
| PUT | `/playlists/:id` | `{name?,visibility?}` + JWT | Playlist modifiée (propriétaire uniquement) |
| DELETE | `/playlists/:id` | JWT | `204` (propriétaire uniquement) |
| POST | `/playlists/:id/audio-tracks` | `{audioTrackId}` + JWT | Ajoute une référence de piste audio |
| DELETE | `/playlists/:id/audio-tracks/:audioTrackId` | JWT | `204`, retire la référence |
| POST | `/playlists/:id/import` | JWT | `201 {playlist,audioTracks}` — copie indépendante |

`Page<T>` contient `items`, `page`, `limit`, `total` et `pages`. Les limites de
pagination sont plafonnées à 20 résultats. Les recherches sont insensibles à la
casse, échappent les caractères de motif et acceptent au maximum 100 caractères.
Une playlist expose `audioTrackIds` et `audioTrackCount`; son détail et la
réponse d'import exposent les objets audio sous `audioTracks`. L'ancienne route
frontend `/tracks` redirige vers `/library`; les anciens endpoints API `/tracks`
et `/playlists/:id/tracks` ne sont plus servis.

## Confidentialité et partage

- `User.libraryVisibility` vaut `private` ou `public`, et vaut `private` par
  défaut. Le réglage s'applique à toutes les pistes de la bibliothèque ; les
  pistes n'ont pas de visibilité individuelle.
- Un profil privé n'apparaît pas dans la recherche de profils. Ses playlists
  explicitement publiques restent découvrables, sans révéler l'identité de
  leur propriétaire.
- Une playlist est privée par défaut. Seul son propriétaire peut consulter une
  playlist privée ; toute personne connectée peut consulter une playlist
  publique.
- Un `AudioTrack` est partageable si sa bibliothèque est publique ou s'il est
  référencée dans au moins une playlist publique. Une piste externe ajoutée à
  une playlist est une référence, pas une copie. La lecture audio suit la même
  règle d'accès.
- Importer une playlist publique crée une playlist privée indépendante et copie
  les fichiers audio accessibles dans la bibliothèque de l'importateur.
  Renommer, supprimer une playlist ou retirer une piste ne supprime pas le
  fichier de la bibliothèque.
- La découverte des pistes publiques affiche les ajouts récents par défaut ;
  `q` filtre par titre ou nom de fichier d'origine.

Au démarrage, le backend renomme dans les documents playlist le champ historique
`trackIds` en `audioTrackIds`. Le modèle `AudioTrack` continue d'utiliser la
collection MongoDB `tracks` afin de conserver les fichiers et métadonnées déjà
enregistrés.

Les formats audio acceptés sont MP3, WAV, OGG et M4A, jusqu'à 50 Mo. L'upload
est traité côté frontend via `HttpClient` avec `reportProgress: true` et
`observe: 'events'` pour afficher sa progression.

`AudioTrackUploadResponse` reprend les métadonnées publiques de `AudioTrack` et
ajoute `reusedExisting` (booléen). Une empreinte acoustique Chromaprint est
comparée à toutes les pistes, avec une similarité minimale de 95 %. La
correspondance doit couvrir au moins 80 % du plus court audio (minimum 5
secondes, ou l'audio entier s'il dure moins de 5 secondes). En cas de doublon,
une entrée sous le titre saisi est créée pour l'utilisateur, le fichier déjà
stocké est réutilisé et le fichier téléversé est supprimé. Les empreintes des
anciennes pistes sont calculées à la première comparaison. La réponse ne révèle
pas les métadonnées privées de la piste source ; le fichier partagé n'est
supprimé que lorsqu'aucune piste ne le référence.

`chladniQuality` est l'un des niveaux `minimal`, `low`, `high` ou `ultra`
(défaut : `high`). `chladniGrainPreset` vaut `kitchen-salt`, `fine-sand`,
`glass-beads` ou `crushed-salt` (défaut : `kitchen-salt`).
`chladniGrainDensity` est un entier de 1 à 8 (défaut : `4`).
`chladniEquation` vaut `quarter` ou `canvas` (défaut : `canvas`).
`eqGains` contient les dix gains EQ du profil, dans l'ordre des fréquences
`32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 Hz`. Chaque valeur doit
être un nombre compris entre `-12` et `12` dB (défaut : dix valeurs à `0`).

Erreurs courantes : `400` validation, `401` authentification, `404` ressource
introuvable ou inaccessible, `409` email déjà utilisé, `500` erreur serveur
interne.
