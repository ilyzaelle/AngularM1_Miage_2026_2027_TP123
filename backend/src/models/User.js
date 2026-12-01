import mongoose from "mongoose";
import bcrypt from "bcryptjs";

/*
 * Un schéma Mongoose décrit la forme des documents MongoDB et leurs règles de
 * validation. `timestamps` ajoute automatiquement createdAt et updatedAt.
 */
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // select:false empêche de renvoyer le hash par défaut dans les requêtes.
    passwordHash: { type: String, required: true, select: false },
    libraryVisibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
      required: true,
    },
    chladniQuality: {
      type: String,
      enum: ["minimal", "low", "high", "ultra"],
      default: "high",
    },
    chladniGrainPreset: {
      type: String,
      enum: ["kitchen-salt", "fine-sand", "glass-beads", "crushed-salt"],
      default: "kitchen-salt",
    },
    chladniGrainDensity: {
      type: Number,
      min: 1,
      max: 8,
      default: 4,
    },
    chladniEquation: {
      type: String,
      enum: ["quarter", "canvas"],
      default: "canvas",
    },
    eqGains: {
      type: [Number],
      default: () => Array(10).fill(0),
      validate: {
        validator: (gains) =>
          gains.length === 10 &&
          gains.every((gain) => Number.isFinite(gain) && gain >= -12 && gain <= 12),
        message: "Les gains EQ doivent contenir dix valeurs entre -12 et 12 dB.",
      },
    },
  },
  { timestamps: true },
);

/**
 * Virtual property : `password` n'est pas stocké dans MongoDB.
 * Le setter conserve temporairement le mot de passe en mémoire pour que le
 * hook pre('validate') puisse le hacher avant la sauvegarde.
 */
schema.virtual("password").set(function (value) {
  this._plainPassword = value;
});

/**
 * Hook exécuté avant la validation d'un nouvel utilisateur.
 * bcrypt transforme le mot de passe en hash irréversible ; le mot de passe
 * original ne doit jamais être écrit dans la base ni dans les logs.
 */
schema.pre("validate", async function () {
  if (this.isNew && this._plainPassword) {
    console.debug(`[user-model] Hachage du mot de passe pour ${this.email}`);
    this.passwordHash = await bcrypt.hash(this._plainPassword, 10);
  }
});

/** Compare un mot de passe reçu avec le hash stocké. */
schema.methods.verifyPassword = function (value) {
  console.debug(`[user-model] Vérification du mot de passe pour ${this.email}`);
  return bcrypt.compare(value, this.passwordHash);
};

/** Retourne uniquement les champs qu'une réponse HTTP peut exposer. */
schema.methods.toPublic = function () {
  return {
    id: this.id,
    name: this.name,
    email: this.email,
    createdAt: this.createdAt,
    libraryVisibility: ["private", "public"].includes(this.libraryVisibility)
      ? this.libraryVisibility
      : "private",
    chladniQuality: this.chladniQuality ?? "high",
    chladniGrainPreset: this.chladniGrainPreset ?? "kitchen-salt",
    chladniGrainDensity:
      Number.isInteger(this.chladniGrainDensity) &&
      this.chladniGrainDensity >= 1 &&
      this.chladniGrainDensity <= 8
        ? this.chladniGrainDensity
        : 4,
    chladniEquation: ["quarter", "canvas"].includes(this.chladniEquation)
      ? this.chladniEquation
      : "canvas",
    eqGains:
      Array.isArray(this.eqGains) &&
      this.eqGains.length === 10 &&
      this.eqGains.every(
        (gain) => Number.isFinite(gain) && gain >= -12 && gain <= 12,
      )
        ? this.eqGains
        : Array(10).fill(0),
  };
};

export const User = mongoose.model("User", schema);
