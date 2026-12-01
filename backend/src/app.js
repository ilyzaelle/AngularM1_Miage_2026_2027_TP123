import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { User } from "./models/User.js";
import { AudioTrack } from "./models/AudioTrack.js";
import { Playlist } from "./models/Playlist.js";
import {
  AUDIO_SIMILARITY_THRESHOLD,
  fingerprintAudioFile,
  getAudioSimilarityPercent,
} from "./services/audio-fingerprint.js";

// Les fichiers audio restent sur le disque du serveur dans ce TP.
// MongoDB conserve leurs métadonnées et leur empreinte acoustique.
const UPLOADS = path.resolve("data/uploads");

function storedAudioPath(storedName) {
  if (
    typeof storedName !== "string" ||
    !storedName ||
    storedName === "." ||
    storedName === ".." ||
    /[\\/]/.test(storedName) ||
    storedName !== path.basename(storedName)
  ) {
    throw new Error("Nom de fichier audio stocké invalide");
  }
  return path.join(UPLOADS, storedName);
}

async function findMatchingAudioTrack(fingerprint) {
  const tracks = await AudioTrack.find({}).select("+storedName +fingerprint");
  const fingerprintsByStoredName = new Map();
  let bestMatch = null;
  let bestSimilarity = AUDIO_SIMILARITY_THRESHOLD;

  for (const track of tracks) {
    const storedName = track.storedName;
    let existingFingerprint = fingerprintsByStoredName.get(storedName);

    if (!existingFingerprint) {
      if (Array.isArray(track.fingerprint) && track.fingerprint.length) {
        existingFingerprint = Array.from(track.fingerprint);
      } else {
        existingFingerprint = await fingerprintAudioFile(
          storedAudioPath(storedName),
          track.mimeType,
        );
        await AudioTrack.updateMany(
          { storedName, fingerprint: { $exists: false } },
          { $set: { fingerprint: existingFingerprint } },
        );
      }
      fingerprintsByStoredName.set(storedName, existingFingerprint);
    }

    const similarity = getAudioSimilarityPercent(
      fingerprint,
      existingFingerprint,
    );
    if (similarity !== null && similarity >= bestSimilarity) {
      bestMatch = track;
      bestSimilarity = similarity;
    }
  }

  return bestMatch;
}

try {
  // mkdirSync est utilisé au démarrage : l'application doit disposer de ce
  // dossier avant de pouvoir accepter le premier upload.
  fs.mkdirSync(UPLOADS, { recursive: true });
  console.log(`[startup] Dossier des uploads prêt : ${UPLOADS}`);
} catch (error) {
  console.error("[startup] Impossible de créer le dossier des uploads", error);
  throw error;
}

// Ce secret reste côté serveur. Il ne doit jamais être copié dans Angular.
const SECRET = process.env.JWT_SECRET || "tp1-development-secret";

function escapeSearch(query) {
  return new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

async function publicAudioTracksFilter(query = "") {
  const [publicOwners, publicPlaylistAudioTrackIds] = await Promise.all([
    User.distinct("_id", { libraryVisibility: "public" }),
    Playlist.distinct("audioTrackIds", { visibility: "public" }),
  ]);
  const sharedAudioTracks = {
    $or: [
      { ownerId: { $in: publicOwners } },
      { _id: { $in: publicPlaylistAudioTrackIds } },
    ],
  };

  if (!query) return sharedAudioTracks;

  const expression = escapeSearch(query);
  return {
    $and: [
      sharedAudioTracks,
      { $or: [{ title: expression }, { originalName: expression }] },
    ],
  };
}

async function isAudioTrackPublic(audioTrack) {
  const [owner, publicPlaylist] = await Promise.all([
    User.findById(audioTrack.ownerId).select("libraryVisibility"),
    Playlist.exists({ visibility: "public", audioTrackIds: audioTrack._id }),
  ]);
  return owner?.libraryVisibility === "public" || Boolean(publicPlaylist);
}

function audioTrackResponse(audioTrack) {
  return {
    id: String(audioTrack._id ?? audioTrack.id),
    title: audioTrack.title,
    originalName: audioTrack.originalName,
    mimeType: audioTrack.mimeType,
    size: audioTrack.size,
    createdAt: audioTrack.createdAt,
    updatedAt: audioTrack.updatedAt,
  };
}

function playlistResponse(playlist, ownerName = null, hideOwner = false) {
  const ownerId = playlist.ownerId?._id ?? playlist.ownerId;
  const audioTrackIds = (playlist.audioTrackIds || [])
    .filter(Boolean)
    .map((audioTrack) => String(audioTrack?._id ?? audioTrack));
  return {
    id: String(playlist._id ?? playlist.id),
    ownerId: ownerId ? String(ownerId) : null,
    ownerName,
    name: playlist.name,
    visibility: playlist.visibility,
    audioTrackIds,
    audioTrackCount: audioTrackIds.length,
    createdAt: playlist.createdAt,
    updatedAt: playlist.updatedAt,
    ...(hideOwner ? { ownerId: null } : {}),
  };
}

// La taille maximale d'un fichier audio est de 50 Mo. Les fichiers plus gros
// sont refusés par Multer avant d'être écrits sur le disque.
const MAX_FILE_SIZE = 50 * 1024 * 1024;

// Les types MIME autorisés correspondent aux formats demandés dans le sujet.
const allowed = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
]);

/**
 * Crée un jeton JWT contenant uniquement l'identité nécessaire à l'API.
 * Le mot de passe n'est jamais placé dans le token. `sub` signifie subject
 * et contient l'identifiant MongoDB de l'utilisateur.
 */
function token(user) {
  console.log(`[auth] Création d'un token pour l'utilisateur ${user.id}`);
  return jwt.sign({ sub: user.id, email: user.email }, SECRET, {
    expiresIn: "2h",
  });
}

/** Middleware Express qui protège les routes privées. */
function auth(req, res, next) {
  const raw = req.headers.authorization;

  // Le token est transmis dans l'en-tête Authorization sous la forme
    // "Authorization: Bearer <token>". Le préfixe "Bearer " est obligatoire pour que
    // le middleware sache qu'il s'agit d'un JWT et non d'un autre type de jeton.
  if (!raw?.startsWith("Bearer ")) {
    console.warn(`[auth] Authorization absente pour ${req.method} ${req.path}`);
    return res.status(401).json({ message: "Authentification requise" });
  }

  try {
    // jwt.verify vérifie la signature et la date d'expiration du token.
    // On ne logue jamais sa valeur, car un JWT permettrait une usurpation.
    req.auth = jwt.verify(raw.slice(7), SECRET);
    console.log(`[auth] Token accepté pour ${req.auth.sub}`);
    next();
  } catch (error) {
    console.error("[auth] Token invalide ou expiré", error);
    return res.status(401).json({ message: "Jeton invalide ou expiré" });
  }
}

/*
 * Multer transforme une requête HTTP multipart/form-data en données exploitables
 * par Express et traite les fichiers envoyés par un formulaire HTML.
 * Documentation officielle : https://github.com/expressjs/multer
 *
 * diskStorage indique que Multer écrit directement le fichier sur disque.
 * Chaque callback doit appeler cb(error, value) : null signifie qu'il n'y a
 * pas d'erreur. Le nom aléatoire évite les collisions entre utilisateurs.
 */
const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    console.debug(`[multer] Destination sélectionnée : ${UPLOADS}`);
    callback(null, UPLOADS);
  },
  filename: (_request, file, callback) => {
    const filename =
      crypto.randomUUID() + path.extname(file.originalname).toLowerCase();
    console.log(`[multer] Nom de stockage généré pour ${file.originalname}`);
    callback(null, filename);
  },
});

/*
 * limits.fileSize protège le serveur contre les fichiers trop volumineux.
 * fileFilter est appelé avant l'enregistrement : accepter le fichier appelle
 * callback(null, true), le refuser transmet une vraie Error à Express.
 */
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_request, file, callback) => {
    // Seuls les types MIME audio demandés dans le sujet sont acceptés.
    if (allowed.has(file.mimetype)) {
      console.log(`[multer] Type accepté : ${file.mimetype}`);
      return callback(null, true);
    }

    const error = new Error("Format audio non accepté");
    console.error(`[multer] Type refusé : ${file.mimetype}`, error);
    return callback(error);
  },
});

/**
 * Construit l'application Express sans ouvrir de port.
 * Cette séparation permet au serveur réel et aux tests de créer la même
 * application. Le port est ouvert uniquement dans server.js.
 */
export function createApp() {
  const app = express();

  // Journaliser la fin de chaque requête permet de suivre méthode, URL,
  // statut et durée sans exposer les corps contenant des mots de passe.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      console.log(
        `[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - startedAt} ms)`,
      );
    });
    next();
  });

  // CORS est nécessaire pour que le frontend Angular puisse appeler l'API.
  // C'est-à-dire que le navigateur autorise les requêtes cross-origin depuis localhost:4200.
  // Dans un vrai projet, il est recommandé de limiter les origines autorisées.
  app.use(cors());

  // Express ne gère pas nativement le JSON : ce middleware transforme le corps JSON en objet JavaScript 
  // accessible via req.body.
  // Il est placé avant les routes pour que toutes les requêtes JSON soient traitées.
  app.use(express.json());

  /** Endpoint public utilisé pour vérifier que l'API répond. */
  app.get("/api/health", (_req, res) => {
    console.log("[health] Vérification de l'API");
    res.json({ status: "ok" });
  });

  /** Requête POST pour "insertion" de donnée.
   * Inscrit un utilisateur et renvoie un token avec ses données publiques. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
   */
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { name, email, password } = req.body || {};
      console.log(`[auth] Tentative d'inscription pour ${email || "email absent"}`);

      if (!name || !email || !password || password.length < 8) {
        console.warn("[auth] Inscription refusée : données invalides ou incomplètes");
        return res.status(400).json({
          message: "Nom, email et mot de passe de 8 caractères requis",
        });
      }

      // Vérifie si l'email est déjà utilisé avant de créer un nouvel utilisateur.
      if (await User.exists({ email: String(email).toLowerCase() })) {
        console.warn(`[auth] Email déjà utilisé : ${email}`);
        return res.status(409).json({ message: "Email déjà utilisé" });
      }

      // Crée l'utilisateur et le stocke dans MongoDB. Le mot de passe est haché
      // par le hook pre('validate') défini dans le schéma Mongoose.
      const user = await User.create({ name, email, password });
      console.log(`[auth] Utilisateur créé : ${user.id}`);
      res.status(201).json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant l'inscription", error);
      next(error);
    }
  });

  /** Vérifie les identifiants et ouvre une session JWT. Les identifiants sont envoyés dans le corps de la 
   * requête par un HTTP POST. */
  app.post("/api/auth/login", async (req, res, next) => {
    try {
        // req.body est déjà un objet JavaScript grâce au middleware express.json() placé plus haut.
        // il contient les champs email et password envoyés par le frontend Angular.
      const email = String(req.body?.email || "").toLowerCase();
      console.log(`[auth] Tentative de connexion pour ${email || "email absent"}`);

      // Sélectionne le mot de passe haché pour vérifier les identifiants.
      // User est un modèle Mongoose qui correspond au schéma défini dans models/User.js.
      // on envoie les requête à MongoDB via cet objet. Le mot de passe haché est stocké dans 
      // passwordHash, mais il n'est pas renvoyé par défaut dans les requêtes pour 
      // des raisons de sécurité.
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user || !(await user.verifyPassword(req.body?.password || ""))) {
        console.warn(`[auth] Identifiants incorrects pour ${email}`);
        return res.status(401).json({ message: "Identifiants incorrects" });
      }

      console.log(`[auth] Connexion réussie : ${user.id}`);
      res.json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant la connexion", error);
      next(error);
    }
  });

  /** Retourne le profil public de l'utilisateur identifié par le JWT. 
   * Les paramètres sont :
   * @param auth - Le middleware qui vérifie le JWT et ajoute req.auth. 
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
  */
  app.get("/api/users/me", auth, async (req, res, next) => {
    try {
        // req.auth.sub contient l'identifiant MongoDB de l'utilisateur 
        // extrait du JWT par le middleware auth. ici req.auth est un objet ajouté par le middleware 
        // auth à la requête, et sub est la propriété qui contient l'identifiant de l'utilisateur.
      const user = await User.findById(req.auth.sub);
      if (!user) {
        console.warn(`[user] Profil introuvable : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Profil envoyé : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de lecture du profil", error);
      next(error);
    }
  });

  /** Modifie les informations de profil fournies par l'utilisateur connecté. */
  app.put("/api/users/me", auth, async (req, res, next) => {
    try {
      const updates = {};
      const body = req.body || {};

      if (Object.hasOwn(body, "name")) {
        if (typeof body.name !== "string" || body.name.trim().length < 2) {
          return res.status(400).json({ message: "Nom invalide" });
        }
        updates.name = body.name.trim();
      }

      if (Object.hasOwn(body, "libraryVisibility")) {
        if (!["private", "public"].includes(body.libraryVisibility)) {
          return res.status(400).json({ message: "Visibilité de la bibliothèque invalide" });
        }
        updates.libraryVisibility = body.libraryVisibility;
      }

      if (Object.hasOwn(body, "chladniQuality")) {
        if (!["minimal", "low", "high", "ultra"].includes(body.chladniQuality)) {
          return res.status(400).json({ message: "Qualité Chladni invalide" });
        }
        updates.chladniQuality = body.chladniQuality;
      }

      if (Object.hasOwn(body, "chladniGrainPreset")) {
        if (
          !["kitchen-salt", "fine-sand", "glass-beads", "crushed-salt"].includes(
            body.chladniGrainPreset,
          )
        ) {
          return res.status(400).json({ message: "Preset de grain Chladni invalide" });
        }
        updates.chladniGrainPreset = body.chladniGrainPreset;
      }

      if (Object.hasOwn(body, "chladniGrainDensity")) {
        if (
          !Number.isInteger(body.chladniGrainDensity) ||
          body.chladniGrainDensity < 1 ||
          body.chladniGrainDensity > 8
        ) {
          return res.status(400).json({ message: "Densité de grain Chladni invalide" });
        }
        updates.chladniGrainDensity = body.chladniGrainDensity;
      }

      if (Object.hasOwn(body, "chladniEquation")) {
        if (!["quarter", "canvas"].includes(body.chladniEquation)) {
          return res.status(400).json({ message: "Domaine de l’équation Chladni invalide" });
        }
        updates.chladniEquation = body.chladniEquation;
      }

      if (Object.hasOwn(body, "eqGains")) {
        if (
          !Array.isArray(body.eqGains) ||
          body.eqGains.length !== 10 ||
          !body.eqGains.every(
            (gain) =>
              typeof gain === "number" &&
              Number.isFinite(gain) &&
              gain >= -12 &&
              gain <= 12,
          )
        ) {
          return res.status(400).json({
            message: "Les gains EQ doivent contenir dix valeurs entre -12 et 12 dB",
          });
        }
        updates.eqGains = body.eqGains;
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ message: "Aucune modification fournie" });
      }

      const user = await User.findByIdAndUpdate(
        req.auth.sub,
        { $set: updates },
        { new: true, runValidators: true },
      );

      if (!user) {
        console.warn(`[user] Mise à jour impossible : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Profil mis à jour : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de mise à jour du profil", error);
      next(error);
    }
  });

  /** Recherche uniquement les profils ayant choisi de partager leur bibliothèque. */
  app.get("/api/users/discover", auth, async (req, res, next) => {
    try {
      const query = req.query.q ?? "";
      if (typeof query !== "string" || query.length > 100) {
        return res.status(400).json({ message: "Recherche de profil invalide" });
      }

      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
      const filter = { libraryVisibility: "public" };
      if (query.trim()) filter.name = escapeSearch(query.trim());

      const [users, total] = await Promise.all([
        User.find(filter)
          .select("name createdAt libraryVisibility")
          .sort({ name: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(filter),
      ]);

      res.json({
        items: users.map((user) => ({
          id: String(user._id),
          name: user.name,
          createdAt: user.createdAt,
        })),
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[users] Erreur de recherche des profils publics", error);
      next(error);
    }
  });

  /** Retourne le profil, la bibliothèque et les playlists d'un membre public. */
  app.get("/api/users/:id/public", auth, async (req, res, next) => {
    try {
      const user = await User.findOne({
        _id: req.params.id,
        libraryVisibility: "public",
      }).select("name createdAt libraryVisibility");

      if (!user) {
        return res.status(404).json({ message: "Profil public introuvable" });
      }

      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
      const [audioTracks, totalAudioTracks, playlists] = await Promise.all([
        AudioTrack.find({ ownerId: user.id })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-storedName")
          .lean(),
        AudioTrack.countDocuments({ ownerId: user.id }),
        Playlist.find({ ownerId: user.id, visibility: "public" })
          .sort({ updatedAt: -1 })
          .lean(),
      ]);

      res.json({
        user: { id: user.id, name: user.name, createdAt: user.createdAt },
        audioTracks: {
          items: audioTracks.map(audioTrackResponse),
          page,
          limit,
          total: totalAudioTracks,
          pages: Math.max(1, Math.ceil(totalAudioTracks / limit)),
        },
        playlists: playlists.map((playlist) =>
          playlistResponse(playlist, user.name),
        ),
      });
    } catch (error) {
      console.error("[users] Erreur de lecture d'un profil public", error);
      next(error);
    }
  });

  /** Liste les playlists du membre connecté. */
  app.get("/api/playlists", auth, async (req, res, next) => {
    try {
      const playlists = await Playlist.find({ ownerId: req.auth.sub })
        .sort({ updatedAt: -1 })
        .lean();
      res.json(playlists.map((playlist) => playlistResponse(playlist)));
    } catch (error) {
      console.error("[playlists] Erreur de lecture des playlists personnelles", error);
      next(error);
    }
  });

  /** Recherche les playlists publiques; un profil privé reste anonyme. */
  app.get("/api/playlists/discover", auth, async (req, res, next) => {
    try {
      const query = req.query.q ?? "";
      if (typeof query !== "string" || query.length > 100) {
        return res.status(400).json({ message: "Recherche de playlist invalide" });
      }

      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
      const filter = { visibility: "public" };
      if (query.trim()) filter.name = escapeSearch(query.trim());

      const [playlists, total] = await Promise.all([
        Playlist.find(filter)
          .populate("ownerId", "name libraryVisibility")
          .sort({ updatedAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit),
        Playlist.countDocuments(filter),
      ]);

      res.json({
        items: playlists.map((playlist) => {
          const owner = playlist.ownerId;
          const ownerIsPublic = owner?.libraryVisibility === "public";
          return playlistResponse(
            playlist,
            ownerIsPublic ? owner.name : null,
            !ownerIsPublic,
          );
        }),
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[playlists] Erreur de recherche publique", error);
      next(error);
    }
  });

  /** Crée une playlist, éventuellement avec son premier morceau. */
  app.post("/api/playlists", auth, async (req, res, next) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const visibility = req.body?.visibility ?? "private";
      if (!name) {
        return res.status(400).json({ message: "Nom de playlist requis" });
      }
      if (!["private", "public"].includes(visibility)) {
        return res.status(400).json({ message: "Visibilité de playlist invalide" });
      }

      const audioTrackIds = [];
      if (req.body?.audioTrackId) {
        const audioTrack = await AudioTrack.findById(req.body.audioTrackId);
        if (
          !audioTrack ||
          (String(audioTrack.ownerId) !== req.auth.sub && !(await isAudioTrackPublic(audioTrack)))
        ) {
          return res.status(404).json({ message: "Piste inaccessible" });
        }
        audioTrackIds.push(audioTrack._id);
      }

      const playlist = await Playlist.create({
        ownerId: req.auth.sub,
        name,
        visibility,
        audioTrackIds,
      });
      res.status(201).json(playlistResponse(playlist));
    } catch (error) {
      console.error("[playlists] Erreur de création", error);
      next(error);
    }
  });

  /** Importe une playlist publique comme snapshot et copie les fichiers audio. */
  app.post("/api/playlists/:id/import", auth, async (req, res, next) => {
    const copiedPaths = [];
    const copiedAudioTrackIds = [];

    try {
      const source = await Playlist.findOne({
        _id: req.params.id,
        visibility: "public",
      }).populate({
        path: "audioTrackIds",
        select: "ownerId title originalName mimeType size +storedName",
      });

      if (!source) {
        return res.status(404).json({ message: "Playlist publique introuvable" });
      }

      const sourceAudioTracks = source.audioTrackIds.filter(Boolean);
      const copiedAudioTracks = [];
      for (const sourceAudioTrack of sourceAudioTracks) {
        const storedName =
          crypto.randomUUID() + path.extname(sourceAudioTrack.originalName).toLowerCase();
        const sourcePath = path.join(UPLOADS, path.basename(sourceAudioTrack.storedName));
        const destinationPath = path.join(UPLOADS, storedName);
        await fsPromises.copyFile(sourcePath, destinationPath);
        copiedPaths.push(destinationPath);

        const copiedAudioTrack = new AudioTrack({
          ownerId: req.auth.sub,
          title: sourceAudioTrack.title,
          originalName: sourceAudioTrack.originalName,
          storedName,
          mimeType: sourceAudioTrack.mimeType,
          size: sourceAudioTrack.size,
        });
        copiedAudioTracks.push(copiedAudioTrack);
        copiedAudioTrackIds.push(copiedAudioTrack._id);
      }

      if (copiedAudioTracks.length) {
        await AudioTrack.insertMany(copiedAudioTracks);
      }

      const playlistName = `${source.name} (copie)`.slice(0, 80);
      const importedPlaylist = await Playlist.create({
        ownerId: req.auth.sub,
        name: playlistName,
        visibility: "private",
        audioTrackIds: copiedAudioTrackIds,
      });

      res.status(201).json({
        playlist: playlistResponse(importedPlaylist),
        audioTracks: copiedAudioTracks.map(audioTrackResponse),
      });
    } catch (error) {
      console.error("[playlists] Erreur d'import/copie", error);
      if (copiedAudioTrackIds.length) {
        try {
          await AudioTrack.deleteMany({ _id: { $in: copiedAudioTrackIds } });
        } catch (cleanupError) {
          console.error("[playlists] Nettoyage des métadonnées importées impossible", cleanupError);
        }
      }
      for (const copiedPath of copiedPaths) {
        try {
          await fsPromises.unlink(copiedPath);
        } catch (cleanupError) {
          console.error(`[playlists] Fichier importé non nettoyé : ${copiedPath}`, cleanupError);
        }
      }
      next(error);
    }
  });

  /** Retourne une playlist privée au propriétaire ou une playlist publique à tout membre. */
  app.get("/api/playlists/:id", auth, async (req, res, next) => {
    try {
      const playlist = await Playlist.findById(req.params.id).populate({
        path: "audioTrackIds",
        select: "ownerId title originalName mimeType size createdAt updatedAt",
      });
      if (
        !playlist ||
        (String(playlist.ownerId?._id ?? playlist.ownerId) !== req.auth.sub &&
          playlist.visibility !== "public")
      ) {
        return res.status(404).json({ message: "Playlist introuvable" });
      }

      const owner = await User.findById(
        playlist.ownerId?._id ?? playlist.ownerId,
      ).select("name libraryVisibility");
      const availableAudioTracks = [];
      for (const audioTrack of playlist.audioTrackIds.filter(Boolean)) {
        if (
          String(audioTrack.ownerId) === req.auth.sub ||
          (await isAudioTrackPublic(audioTrack))
        ) {
          availableAudioTracks.push(audioTrackResponse(audioTrack));
        }
      }

      const ownerIsPublic = owner?.libraryVisibility === "public";
      res.json({
        ...playlistResponse(
          playlist,
          ownerIsPublic ? owner.name : null,
          !ownerIsPublic && String(playlist.ownerId?._id ?? playlist.ownerId) !== req.auth.sub,
        ),
        audioTracks: availableAudioTracks,
      });
    } catch (error) {
      console.error("[playlists] Erreur de lecture", error);
      next(error);
    }
  });

  /** Modifie le nom et/ou la visibilité d'une playlist personnelle. */
  app.put("/api/playlists/:id", auth, async (req, res, next) => {
    try {
      const updates = {};
      if (Object.hasOwn(req.body || {}, "name")) {
        if (typeof req.body.name !== "string" || !req.body.name.trim()) {
          return res.status(400).json({ message: "Nom de playlist invalide" });
        }
        updates.name = req.body.name.trim();
      }
      if (Object.hasOwn(req.body || {}, "visibility")) {
        if (!["private", "public"].includes(req.body.visibility)) {
          return res.status(400).json({ message: "Visibilité de playlist invalide" });
        }
        updates.visibility = req.body.visibility;
      }
      if (!Object.keys(updates).length) {
        return res.status(400).json({ message: "Aucune modification fournie" });
      }

      const playlist = await Playlist.findOneAndUpdate(
        { _id: req.params.id, ownerId: req.auth.sub },
        { $set: updates },
        { new: true, runValidators: true },
      );
      if (!playlist) {
        return res.status(404).json({ message: "Playlist introuvable" });
      }
      res.json(playlistResponse(playlist));
    } catch (error) {
      console.error("[playlists] Erreur de mise à jour", error);
      next(error);
    }
  });

  /** Supprime une playlist sans toucher aux fichiers de la bibliothèque. */
  app.delete("/api/playlists/:id", auth, async (req, res, next) => {
    try {
      const playlist = await Playlist.findOneAndDelete({
        _id: req.params.id,
        ownerId: req.auth.sub,
      });
      if (!playlist) {
        return res.status(404).json({ message: "Playlist introuvable" });
      }
      res.status(204).end();
    } catch (error) {
      console.error("[playlists] Erreur de suppression", error);
      next(error);
    }
  });

  /** Ajoute une piste possédée ou actuellement partagée à une playlist personnelle. */
  app.post("/api/playlists/:id/audio-tracks", auth, async (req, res, next) => {
    try {
      const audioTrackId = req.body?.audioTrackId;
      if (!audioTrackId) {
        return res.status(400).json({ message: "Identifiant de piste requis" });
      }
      const playlist = await Playlist.findOne({
        _id: req.params.id,
        ownerId: req.auth.sub,
      });
      if (!playlist) {
        return res.status(404).json({ message: "Playlist introuvable" });
      }

      const audioTrack = await AudioTrack.findById(audioTrackId);
      if (
        !audioTrack ||
        (String(audioTrack.ownerId) !== req.auth.sub && !(await isAudioTrackPublic(audioTrack)))
      ) {
        return res.status(404).json({ message: "Piste inaccessible" });
      }
      if (!playlist.audioTrackIds.some((id) => String(id) === String(audioTrack._id))) {
        playlist.audioTrackIds.push(audioTrack._id);
        await playlist.save();
      }
      res.json(playlistResponse(playlist));
    } catch (error) {
      console.error("[playlists] Erreur d'ajout de piste", error);
      next(error);
    }
  });

  /** Retire une référence sans supprimer le fichier audio. */
  app.delete(
    "/api/playlists/:id/audio-tracks/:audioTrackId",
    auth,
    async (req, res, next) => {
      try {
        const playlist = await Playlist.findOne({
          _id: req.params.id,
          ownerId: req.auth.sub,
        });
        if (!playlist) {
          return res.status(404).json({ message: "Playlist introuvable" });
        }
        playlist.audioTrackIds.pull(req.params.audioTrackId);
        await playlist.save();
        res.status(204).end();
      } catch (error) {
        console.error("[playlists] Erreur de retrait de piste", error);
        next(error);
      }
    },
  );

  /** Retourne une page des pistes appartenant exclusivement à l'utilisateur. */
  app.get("/api/audio-tracks", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const filter = { ownerId: req.auth.sub };

      console.log(`[audioTracks] Lecture page=${page}, limit=${limit}, user=${req.auth.sub}`);

      // La lecture des pistes et le comptage total sont parallélisés pour réduire la latence.
      // on utilise Promise.all pour exécuter les deux opérations en parallèle. 
      // AudioTrack.find() récupère les pistes de l'utilisateur avec pagination,
      // tandis que AudioTrack.countDocuments() compte le nombre total de pistes pour cet utilisateur.
      // Promise.all attend que les deux opérations soient terminées avant de continuer et les résultats
        // sont stockés dans les variables items et total.
      const [items, total] = await Promise.all([
        AudioTrack.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-storedName")
          .lean(),
        AudioTrack.countDocuments(filter),
      ]);

      // items.map(audioTrack) crée un nouveau tableau publicItems en transformant chaque piste pour inclure
      // uniquement les champs nécessaires à l'API.
      // L'identifiant MongoDB (_id) est converti en chaîne de caractères (id) pour être plus lisible 
      // côté frontend.
      // Le champ _id (généré par MongoDB) est supprimé pour éviter de l'exposer dans la réponse JSON.
      const publicItems = items.map(audioTrackResponse);

      console.log(`[audioTracks] ${publicItems.length} piste(s) envoyée(s) sur ${total}`);

      // envoi de la réponse JSON avec les pistes publiques, la page actuelle, la limite par page, 
      // le nombre total de pistes et le nombre total de pages.
      res.json({
        items: publicItems,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[audioTracks] Erreur de pagination", error);
      next(error);
    }
  });

  /** Recherche parmi les pistes publiques, triées des plus récentes aux plus anciennes. */
  app.get("/api/audio-tracks/discover", auth, async (req, res, next) => {
    try {
      const query = req.query.q ?? "";
      if (typeof query !== "string" || query.length > 100) {
        return res.status(400).json({ message: "Recherche invalide" });
      }

      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const filter = await publicAudioTracksFilter(query.trim());
      const [items, total] = await Promise.all([
        AudioTrack.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-storedName")
          .lean(),
        AudioTrack.countDocuments(filter),
      ]);

      res.json({
        items: items.map(audioTrackResponse),
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[audioTracks] Erreur de recherche publique", error);
      next(error);
    }
  });

  /**
   * Reçoit le champ multipart audio et le champ texte title.
   * upload.single("audio") traite un seul fichier et le place dans req.file,
   * tandis que req.body.title contient le champ texte associé.
   * C'est ici qu'est fait l'upload de fichiers sur le serveur. 
   * Le middleware auth vérifie le JWT avant d'accepter l'upload.
   * Le middleware upload.single("audio") traite le fichier audio envoyé dans le champ "audio" du formulaire
   * ou de l'appel depuis le frontend avec un objet FormData.
   * Il est d'abord stocké temporairement, puis une empreinte acoustique
   * détermine s'il faut conserver ce fichier ou réutiliser une source existante.
   */
  app.post(
    "/api/audio-tracks",
    auth,
    upload.single("audio"),
    async (req, res, next) => {
      let uploadedFileRemoved = false;
      try {
        if (!req.file) {
          console.warn(`[audioTracks] Upload sans fichier par ${req.auth.sub}`);
          return res.status(400).json({ message: "Fichier audio requis" });
        }

        const fingerprint = await fingerprintAudioFile(
          path.join(UPLOADS, req.file.filename),
          req.file.mimetype,
        );
        const matchingTrack = await findMatchingAudioTrack(fingerprint);

        if (matchingTrack) {
          await fsPromises.unlink(path.join(UPLOADS, req.file.filename));
          uploadedFileRemoved = true;
        }

        const audioTrack = await AudioTrack.create({
          ownerId: req.auth.sub,
          title: req.body.title || req.file.originalname,
          originalName: req.file.originalname,
          storedName: matchingTrack?.storedName ?? req.file.filename,
          mimeType: matchingTrack?.mimeType ?? req.file.mimetype,
          size: matchingTrack?.size ?? req.file.size,
          fingerprint,
        });

        console.log(
          `[audioTracks] ${matchingTrack ? "Source audio réutilisée" : "Upload enregistré"} : ${audioTrack.id}`,
        );
        res
          .status(matchingTrack ? 200 : 201)
          .json({ ...audioTrack.toPublic(), reusedExisting: Boolean(matchingTrack) });
      } catch (error) {
        console.error("[audioTracks] Erreur après l'enregistrement du fichier", error);

        // Avant la création de la piste, le fichier uploadé peut encore être
        // orphelin. Une erreur de nettoyage est elle aussi loguée.
        if (req.file && !uploadedFileRemoved) {
          const uploadedPath = path.join(UPLOADS, req.file.filename);
          try {
            await fsPromises.unlink(uploadedPath);
            console.log(`[audioTracks] Fichier temporaire supprimé : ${uploadedPath}`);
          } catch (cleanupError) {
            console.error(
              `[audioTracks] Impossible de supprimer le fichier temporaire ${uploadedPath}`,
              cleanupError,
            );
          }
        }
        next(error);
      }
    },
  );

  /** Met à jour le titre d'une piste appartenant à l'utilisateur authentifié. */
  app.put("/api/audio-tracks/:id", auth, async (req, res, next) => {
    try {
      const title = String(req.body?.title ?? "").trim();
      if (!title) {
        return res.status(400).json({ message: "Titre requis" });
      }

      const audioTrack = await AudioTrack.findOne({
        _id: req.params.id,
        ownerId: req.auth.sub,
      });

      if (!audioTrack) {
        console.warn(`[audioTracks] Renommage impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      audioTrack.title = title;
      await audioTrack.save();

      console.log(`[audioTracks] Titre mis à jour : ${audioTrack.id}`);
      res.json(audioTrack.toPublic());
    } catch (error) {
      console.error("[audioTracks] Erreur de renommage", error);
      next(error);
    }
  });

  /** Envoie le contenu binaire d'une piste après vérification de sa propriété. */
  app.get("/api/audio-tracks/:id/audio", auth, async (req, res, next) => {
    try {
      const audioTrack = await AudioTrack.findById(req.params.id).select("+storedName");

      if (!audioTrack) {
        console.warn(`[audioTracks] Audio introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }
      if (
        String(audioTrack.ownerId) !== req.auth.sub &&
        !(await isAudioTrackPublic(audioTrack))
      ) {
        console.warn(`[audioTracks] Audio introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      const audioPath = path.join(UPLOADS, audioTrack.storedName);
      res.type(audioTrack.mimeType);
      // Ce callback permet de loguer le succès ou l'erreur du transfert.
      res.sendFile(audioPath, (error) => {
        if (error) {
          console.error(`[audioTracks] Erreur d'envoi audio ${audioTrack.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[audioTracks] Audio envoyé : ${audioTrack.id}`);
      });
    } catch (error) {
      console.error("[audioTracks] Erreur de préparation du flux audio", error);
      next(error);
    }
  });

  /** Supprime la piste et son fichier si aucune autre piste ne le référence. */
  app.delete("/api/audio-tracks/:id", auth, async (req, res, next) => {
    try {
      const audioTrack = await AudioTrack.findOneAndDelete({
        _id: req.params.id,
        ownerId: req.auth.sub,
      }).select("+storedName");

      if (!audioTrack) {
        console.warn(`[audioTracks] Suppression impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      if (!(await AudioTrack.exists({ storedName: audioTrack.storedName }))) {
        const audioPath = storedAudioPath(audioTrack.storedName);
        try {
          await fsPromises.unlink(audioPath);
          console.log(`[audioTracks] Fichier supprimé : ${audioPath}`);
        } catch (error) {
          // L'exception n'est volontairement pas ignorée : l'administrateur doit
          // voir ce fichier orphelin si sa suppression échoue.
          console.error(`[audioTracks] Fichier audio non supprimé : ${audioPath}`, error);
          return res.status(500).json({
            message: "Métadonnée supprimée, mais fichier audio non supprimé",
          });
        }
      } else {
        console.log(
          `[audioTracks] Fichier conservé car il est partagé : ${audioTrack.storedName}`,
        );
      }

      await Playlist.updateMany(
        { audioTrackIds: audioTrack._id },
        { $pull: { audioTrackIds: audioTrack._id } },
      );
      res.status(204).end();
    } catch (error) {
      console.error("[audioTracks] Erreur de suppression", error);
      next(error);
    }
  });

  /** Gestionnaire central des erreurs connues de l'application. */
  app.use((error, _req, res, next) => {
    console.error("[error] Erreur reçue par le gestionnaire central", error);

    if (
      error instanceof multer.MulterError ||
      error?.message === "Format audio non accepté"
    ) {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "CastError") {
      return res.status(404).json({ message: "Ressource inconnue" });
    }

    next(error);
  });

  return app;
}
