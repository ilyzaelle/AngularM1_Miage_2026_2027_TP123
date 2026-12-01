# ARMONICS

## Réalisation

**Léo RODRIGUEZ — M1 MIAGE SIRIS, année 2026-2027**

## Présentation

ARMONICS est une application web qui permet de gérer, partager et écouter des
pistes audio pour accompagner le travail musical. Un utilisateur
peut créer un compte, se connecter, modifier son profil et gérer sa bibliothèque
de morceaux. La visibilité publique ou privée se règle globalement dans le
profil ; les playlists ont leur propre visibilité et peuvent réunir plusieurs
morceaux de la bibliothèque.

Une barre de recherche dans la navigation ouvre une page dédiée où les profils,
les playlists publiques et les morceaux publics sont regroupés par type. Les
membres peuvent parcourir chaque groupe avec sa propre pagination, ouvrir les
pages détaillées d'un profil ou d'une playlist, et revenir sur les 20 dernières
visites conservées localement. Les membres peuvent aussi découvrir les pistes
récemment ajoutées.
Une piste externe peut être ajoutée à une playlist comme référence ; une
playlist publique peut aussi être importée comme copie indépendante dans la
bibliothèque de l'utilisateur. Les playlists privées et bibliothèques privées
restent réservées à leur propriétaire.

Le lecteur propose les commandes de lecture, une playlist et plusieurs
visualisations audio, notamment le spectre fréquentiel, l’oscilloscope et les
figures de Chladni. Les préférences de visualisation sont enregistrées avec le
profil. La file d’attente est consultable depuis le lecteur : ses morceaux à
venir peuvent être réordonnés ou retirés ; le mode aléatoire mélange aussi cet
ordre à venir. Depuis les résultats de recherche,
un morceau peut être lu maintenant ou ensuite, ajouté à la file ou ajouté à une
playlist. La lecture d’un résultat prépare la file à partir de tous les résultats
de la recherche, sans la limiter à la page affichée. La lecture depuis la
bibliothèque suit le même principe pour inclure toutes ses pages.

## Architecture de l’application

L’application se compose d’un frontend Angular et d’un backend Node.js /
Express, reliés par une API REST :

```text
Navigateur
└── frontend-starter/ — Angular
    ├── pages : connexion, profil, bibliothèque, playlists et découverte
    ├── services : authentification, pistes, playlists et lecteur
    └── garde de routes et intercepteur JWT
             │ requêtes HTTP /api
             ▼
backend/ — Node.js et Express
    ├── API REST, authentification JWT et validation des requêtes
    ├── modèles Mongoose : utilisateurs, pistes et playlists
    └── fichiers audio dans data/uploads/
             │ métadonnées
             ▼
         MongoDB Atlas
```

MongoDB Atlas conserve les utilisateurs et les métadonnées des pistes. Les
fichiers audio sont stockés sur le disque du backend. En développement, Angular
est servi sur `http://localhost:4200` et transmet les requêtes `/api` au
backend, qui écoute sur `http://localhost:3000`.

## Retrouver et lancer l’application

Le code source est hébergé sur GitHub :
[ilyzaelle/AngularM1_Miage_2026_2027_TP123](https://github.com/ilyzaelle/AngularM1_Miage_2026_2027_TP123).
Pour récupérer le dépôt :

```bash
git clone https://github.com/ilyzaelle/AngularM1_Miage_2026_2027_TP123.git
cd AngularM1_Miage_2026_2027_TP123
```

Il faut Node.js 22 ou une version plus récente, ainsi qu’une base MongoDB Atlas.
Suivre [ATLAS_SETUP.md](ATLAS_SETUP.md) pour configurer cette base.

Configurer puis démarrer le backend :

```bash
cd backend
cp .env.example .env
```

Renseigner l’URI MongoDB Atlas et un secret JWT dans `backend/.env`, puis :

```bash
npm install
npm start
```

Dans un autre terminal, démarrer le frontend :

```bash
cd frontend-starter
npm install
npm start
```

Ouvrir ensuite [http://localhost:4200](http://localhost:4200) dans un
navigateur. Ne pas publier le fichier `.env` ni ses secrets.
