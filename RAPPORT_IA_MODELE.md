# Rapport d'usage de l'IA — TP1 à TP3

## Périmètre et méthode

Ce rapport décrit l'état du code frontend consulté et les vérifications exécutées le 2 octobre 2026. Les prompts et propositions des séances de réalisation antérieures n'étant pas conservés dans les éléments disponibles, ils ne sont pas reconstitués. L'étudiant doit compléter les passages indiqués avant le rendu, notamment son bilan personnel et les captures d'écran à joindre.

Dans cette passe, l'assistant a relu ce rapport, vérifié les services, composants et tests concernés, puis lancé la suite frontend et le build. Le seul fichier modifié par l'assistant dans cette passe est `RAPPORT_IA_MODELE.md` ; cela ne permet pas d'établir quels fichiers avaient été modifiés auparavant par l'étudiant ou par un assistant.

Les extraits réseau fournis sont conservés ci-dessous. Seule la valeur du JWT dans l'en-tête `Authorization` a été masquée. Ne jamais remettre dans le rapport un mot de passe, un jeton ou une URI MongoDB.

## TP1 — Authentification et profil

### Objectif

Comprendre le trajet d'inscription et de connexion, conserver l'état utilisateur, protéger les requêtes et afficher/modifier le profil.

### Prompt principal et plan de l'assistant

Prompt de réalisation du TP : **à compléter par l'étudiant** à partir de l'historique réellement utilisé. Dans le code consulté, le flux passe du formulaire à `AuthService`, puis à `HttpClient`; le service met à jour le Signal utilisateur et stocke le token dans `localStorage`. L'intercepteur ajoute `Authorization` et traite les réponses 401.

### Fichiers concernés

- `frontend-starter/src/app/components/login-page/login-page.ts`
- `frontend-starter/src/app/components/register-page/register-page.ts`
- `frontend-starter/src/app/components/profile-page/profile-page.ts`
- `frontend-starter/src/app/shared/services/auth.service.ts`
- `frontend-starter/src/app/shared/interceptors/auth.interceptor.ts`q
- `frontend-starter/src/app/shared/guards/auth.guard.ts`

Fichiers réellement modifiés pendant la mission et par qui : **à confirmer par l'étudiant**.

### Vérifications et preuve

Les tests des composants login, inscription et profil passent dans la suite frontend. Ils utilisent des services simulés : ils vérifient le comportement des composants, mais ne constituent pas à eux seuls une preuve de requêtes réellement observées dans Network.

Capture Network d'une connexion réussie et d'une connexion refusée : **à ajouter au projet et à lier ici**. Capture de lecture ou mise à jour du profil : **à ajouter si réalisée**. Masquer les données d'authentification avant de prendre ou partager ces captures.

### Bilan personnel

- Ce que je sais expliquer sans l'assistant : **à compléter**.
- Erreurs ou propositions de l'assistant rejetées pendant la mission : **à compléter, ou indiquer « aucune » si c'est exact**.

## TP2 — Bibliothèque, upload et lecture audio

### Objectif

Afficher une bibliothèque paginée, envoyer un fichier audio multipart et le lire via une requête authentifiée.

### Prompt principal et plan de l'assistant

Prompt de réalisation du TP : **à compléter à partir de l'historique réel**. Le flux constaté dans le code est `TracksPageComponent` → `TrackService` → `HttpClient`; `list()` transmet `page` et `limit`, tandis que `upload()` construit un `FormData` avec les champs `audio` et `title`. Pour la lecture, `TrackService.audio()` reçoit un `Blob`; `PlayerService` crée une ObjectURL pour le lecteur et révoque l'ancienne URL lors du remplacement.

### Fichiers concernés

- `frontend-starter/src/app/components/tracks-page/tracks-page.ts`
- `frontend-starter/src/app/components/tracks-page/tracks-page.html`
- `frontend-starter/src/app/shared/services/track.service.ts`
- `frontend-starter/src/app/shared/services/player.service.ts`
- `frontend-starter/src/app/shared/interceptors/auth.interceptor.ts`

Fichiers réellement modifiés pendant la mission et par qui : **à confirmer par l'étudiant**.

### Vérifications et preuves

Le code utilise des Signals pour la liste, la page, le nombre de pages, le chargement et l'erreur. Le composant demande les pages au serveur au lieu de découper une liste complète côté client. Les tests du composant couvrent le chargement paginé, l'upload simulé, la progression et la suppression.

Traces Network originales fournies. La valeur du JWT est masquée ; les autres champs sont conservés.

**Réponse associée à l'upload** (le statut HTTP n'était pas inclus dans l'extrait) :

```json
{
	"id": "6aabf87dae7a7a3aa0c298b1",
	"ownerId": "6aabf3f2ae7a7a3aa0c298b0",
	"title": "test file",
	"originalName": "song1.mp3",
	"mimeType": "audio/mpeg",
	"size": 3605337,
	"createdAt": "2026-09-17T14:26:05.763Z"
}
```

**Corps multipart envoyé** :

```http
------WebKitFormBoundaryZKiXLX77rSTiJRqY
Content-Disposition: form-data; name="audio"; filename="song1.mp3"
Content-Type: audio/mpeg

[contenu binaire du fichier]
------WebKitFormBoundaryZKiXLX77rSTiJRqY
Content-Disposition: form-data; name="title"

test file
------WebKitFormBoundaryZKiXLX77rSTiJRqY--
```

**Réponse de `GET /api/tracks?page=1&limit=5`** :

```json
{
	"items": [
		{
			"ownerId": "6aabf3f2ae7a7a3aa0c298b0",
			"title": "test file",
			"originalName": "song1.mp3",
			"mimeType": "audio/mpeg",
			"size": 3605337,
			"createdAt": "2026-09-17T14:26:05.763Z",
			"updatedAt": "2026-09-17T14:26:05.763Z",
			"__v": 0,
			"id": "6aabf87dae7a7a3aa0c298b1"
		}
	],
	"page": 1,
	"limit": 5,
	"total": 1,
	"pages": 1
}
```

**Requête et réponse de lecture audio** (résumé Network fourni : `200 OK`, 3,61 Mo transférés) :

```http
GET /api/tracks/6aabf87dae7a7a3aa0c298b1/audio HTTP/1.1
Accept: application/json, text/plain, */*
Accept-Encoding: gzip, deflate
Accept-Language: fr-FR,fr;q=0.9
Authorization: Bearer [JWT masqué]
Connection: keep-alive
Priority: u=3, i
Referer: http://localhost:4200/tracks
Sec-Fetch-Dest: empty
Sec-Fetch-Mode: cors
Sec-Fetch-Site: same-origin
User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.2 Safari/605.1.15

HTTP/1.1 200 OK
Accept-Ranges: bytes
Access-Control-Allow-Origin: *
Cache-Control: public, max-age=0
Connection: close
Content-Length: 3605337
Content-Type: audio/mpeg
Date: Thu, 17 Sep 2026 14:27:08 GMT
ETag: W/"370359-1a0afc2ab41"
Last-Modified: Thu, 17 Sep 2026 14:26:05 GMT
Vary: Origin
x-powered-by: Express
```

Les indications du panneau Network mentionnaient également l'URL `http://localhost:4200/api/tracks/6aabf87dae7a7a3aa0c298b1/audio`, l'état `200 OK`, la source `Réseau`, l'adresse `::1:4200` et l'initiateur `main.js:5:11250`. Ces extraits sont du texte recopié, pas des captures d'écran. Ajouter les captures Network demandées au projet et les lier ici, après vérification qu'aucun secret n'est visible.

### Points à vérifier ou compléter dans le code

- Le frontend vérifie la présence d'un fichier, mais le composant consulté ne vérifie pas son type MIME ni la limite de 25 Mo avant l'envoi. `accept="audio/*"` aide au choix dans le navigateur, mais ne remplace pas une validation.
- Le composant remet à zéro le formulaire après succès, mais ne définit pas de message de succès d'upload dans le code consulté. Il affiche un message d'erreur générique en cas d'échec, sans reprendre le détail de l'erreur serveur.
- **Écart de taille à résoudre** : le contrat et le sujet annoncent une limite de 25 Mo, alors que le backend consulté configure `MAX_FILE_SIZE` à `50 * 1024 * 1024` octets. Le frontend ne bloque actuellement ni les fichiers non audio ni les fichiers dépassant la limite annoncée. L'étudiant doit choisir la limite conforme au sujet, aligner le backend et le contrat, puis vérifier le refus côté serveur et côté interface.
- En cas d'échec de lecture, le service journalise une erreur ; une erreur audio compréhensible dans l'interface n'est pas démontrée par le code consulté.
- L'ancienne ObjectURL est révoquée au remplacement. Une révocation finale à la destruction de l'interface n'est pas démontrée dans le code consulté.
- Le frontend et le backend implémentent aussi `PUT /api/tracks/:id` pour renommer une piste, mais cette route ne figure pas dans `API_CONTRACT.md`. Mettre le contrat à jour ou retirer cette fonctionnalité avant le rendu.

### Mémoire, buffering et streaming

- Multer utilise `diskStorage` : le fichier uploadé est écrit sur le disque du serveur. La route audio utilise `res.sendFile`, qui transmet le fichier au client sans charger volontairement le fichier entier dans un Buffer applicatif.
- Avec `HttpClient` et `responseType: 'blob'`, le composant reçoit le `Blob` à la fin de la réponse HTTP. Le navigateur peut gérer le stockage du Blob en mémoire ou sur disque ; il ne faut pas assimiler cette API à une lecture progressive exploitable par le composant.
- La liste paginée contient les métadonnées des pistes. Le téléchargement audio n'est déclenché que lorsque `PlayerService.play()` appelle `TrackService.audio()`. Afficher 100 pistes ne télécharge donc pas automatiquement leurs 100 fichiers.
- Un élément `<audio>` directement relié à une URL HTTP ferait ses propres requêtes selon son état et son attribut `preload`; cela ne signifie pas que 100 fichiers complets seraient forcément téléchargés à l'affichage. Dans cette application, l'appel via `HttpClient` est nécessaire pour que l'intercepteur ajoute le JWT.
- `URL.createObjectURL(blob)` fournit au lecteur une URL locale associée au Blob. La révoquer quand elle n'est plus utilisée libère la ressource associée ; le code révoque l'URL précédente, mais ne démontre pas de révocation finale à la destruction de l'application.
- À reformuler et expliquer oralement par l'étudiant à partir de ces constats.

### Bilan personnel

- Ce que je sais expliquer sans l'assistant : **à compléter**.
- Erreurs ou propositions rejetées : **à compléter, ou indiquer « aucune » si c'est exact**.

## TP3 — Suppression, progression et tests

### Mission 5 — Suppression d'une piste

Le composant demande une confirmation, renseigne un état `deletingId`, appelle `TrackService.delete()`, affiche un message de succès ou une erreur, puis recharge la bibliothèque. Le test vérifie l'appel au service et le rechargement. L'interface présente un message d'erreur générique. Dans le backend consulté, une piste absente et une piste qui n'appartient pas à l'utilisateur produisent toutes deux une réponse `404` (« Piste inconnue »), après vérification du JWT ; le backend ne renvoie pas `403` pour ce cas.

Fichiers concernés : `frontend-starter/src/app/components/tracks-page/tracks-page.ts`, `frontend-starter/src/app/components/tracks-page/tracks-page.html` et `frontend-starter/src/app/shared/services/track.service.ts`. Fichiers effectivement modifiés pendant la mission : **à confirmer**.

Preuve Network `DELETE` après confirmation : **à ajouter au projet et à lier ici**.

### Mission 6 — Progression de l'upload

`TrackService.upload()` demande les événements de progression HTTP. Le composant calcule le pourcentage avec `loaded / total`, empêche une nouvelle soumission et désactive les contrôles d'upload tant que l'envoi est en cours. Le test du composant vérifie un événement simulé à 50 %.

L'événement de progression fournit les octets transférés (`loaded`) et, lorsqu'il est connu, le total (`total`). Le pourcentage affiché est `Math.round((loaded / total) * 100)`. La requête émet plusieurs événements (progression, puis réponse finale) ; elle ne fournit donc pas uniquement un résultat final. Dans le code consulté, un message de succès spécifique à l'upload n'est pas défini.

Preuve Network ou capture de la progression réelle : **à ajouter au projet et à lier ici**. Le test automatisé simule les événements et ne prouve pas, à lui seul, le transfert réel dans le navigateur.

### Mission 7 — Tests automatisés

Commande exécutée depuis `frontend-starter` : `npm test`.

Résultat observé le 2 octobre 2026 : **5 fichiers de tests réussis, 20 tests réussis** : pistes (8), profil (4), inscription (3), connexion (3), stratégie de réutilisation des routes (2). Les tests utilisent des réponses simulées et ne dépendent pas d'un backend ou de MongoDB. Les tests des pistes vérifient notamment l'appel du service pour l'upload et la suppression, mais ne testent pas directement les URL et headers HTTP du service avec un contrôleur HTTP simulé.

Commande exécutée depuis `frontend-starter` : `npm run build`.

Résultat observé le 2 octobre 2026 : **build Angular réussi**. Node.js v25.6.1 affiche un avertissement indiquant que cette version impaire n'est pas LTS ; le build s'est néanmoins terminé avec succès.

Tests backend : **non exécutés dans cette passe**.

### Bilan personnel

- Pourquoi la suppression passe par le service et comment l'API vérifie les droits : le service centralise l'appel HTTP ; le backend valide le JWT puis limite la recherche/suppression au couple identifiant de piste et propriétaire. Un guard et un contrôle d'interface ne remplacent pas cette vérification serveur. À expliquer avec mes propres mots.
- Comment le pourcentage d'upload est calculé et pourquoi la réponse arrive sous forme d'événements : formule et distinction progression/réponse finale décrites dans la Mission 6. À expliquer avec mes propres mots.
- Ce que vérifient les tests simulés et leur différence avec un test d'intégration : les tests de composants actuels vérifient des comportements en remplaçant les services par des doubles ; ils ne prouvent pas l'échange réel avec Express ou MongoDB. Un test d'intégration vérifie plusieurs couches ensemble, par exemple une requête HTTP vers l'API de test. À compléter avec un exemple tiré du projet.
- Erreurs ou propositions rejetées pendant la mission : **à compléter, ou indiquer « aucune » si c'est exact**.

## Historique IA de cette passe

- Prompt reçu : « complète le comme tu peux ».
- Travail de l'assistant : inspection du rapport et des fichiers Angular concernés, anonymisation de la preuve réseau, exécution de `npm test` et `npm run build`, puis rédaction du présent compte rendu.
- Résultats : 20 tests frontend réussis et build réussi.
- Fichier effectivement modifié par l'assistant pendant cette passe : `RAPPORT_IA_MODELE.md`.
- Proposition rejetée : aucune dans cette passe.

### Complément de relecture du 2 octobre 2026

- Prompt reçu : « complète le et dis moi ce qu'il manque ».
- Travail de l'assistant : comparaison du rapport aux sujets TP1–TP3, puis vérification ciblée du contrat API et des implémentations frontend/backend concernées.
- Résultats ajoutés au rapport : réponses factuelles sur Blob, stockage et progression ; écart de limite entre le contrat (25 Mo) et le backend (50 Mo) ; route de renommage implémentée mais absente du contrat ; comportement `404` pour une piste absente ou appartenant à un autre utilisateur.
- Fichier modifié pendant ce complément : `RAPPORT_IA_MODELE.md` uniquement. Aucun test ni build n'a été relancé, car ce complément ne modifie que la documentation.
- Proposition rejetée : aucune.