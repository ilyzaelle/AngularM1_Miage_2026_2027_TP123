import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import fsPromises from "node:fs/promises";
import path from "node:path";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { AudioTrack } from "../src/models/AudioTrack.js";
import {
  migrateLegacyAudioTrackReferences,
  Playlist,
} from "../src/models/Playlist.js";

let server, base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test("health sans dépendre de MongoDB", async () => {
  const r = await fetch(base + "/api/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, "ok");
});

test("schémas Mongoose et relation", async () => {
  const u = new User({
    name: "Test",
    email: "TEST@example.com",
    password: "12345678",
  });

  assert.equal(u.email, "test@example.com");
  assert.equal(u.libraryVisibility, "private");
  assert.equal(u.toPublic().libraryVisibility, "private");
  assert.equal(u.chladniQuality, "high");
  assert.equal(u.chladniGrainPreset, "kitchen-salt");
  assert.equal(u.chladniGrainDensity, 4);
  assert.equal(u.chladniEquation, "canvas");
  assert.deepEqual(u.eqGains, Array(10).fill(0));
  assert.equal(u.toPublic().chladniQuality, "high");
  assert.equal(u.toPublic().chladniGrainPreset, "kitchen-salt");
  assert.equal(u.toPublic().chladniGrainDensity, 4);
  assert.equal(u.toPublic().chladniEquation, "canvas");
  assert.deepEqual(u.toPublic().eqGains, Array(10).fill(0));
  assert.equal(
    new User({
      name: "Legacy",
      email: "legacy@example.com",
      password: "12345678",
      chladniEquation: "sum",
    }).toPublic().chladniEquation,
    "canvas",
  );
  assert.deepEqual(User.schema.path("chladniQuality").enumValues, [
    "minimal",
    "low",
    "high",
    "ultra",
  ]);
  assert.deepEqual(User.schema.path("chladniGrainPreset").enumValues, [
    "kitchen-salt",
    "fine-sand",
    "glass-beads",
    "crushed-salt",
  ]);
  assert.deepEqual(User.schema.path("chladniEquation").enumValues, [
    "quarter",
    "canvas",
  ]);
  assert.equal(User.schema.path("chladniGrainDensity").options.min, 1);
  assert.equal(User.schema.path("chladniGrainDensity").options.max, 8);
  assert.equal(User.schema.path("eqGains").instance, "Array");
  await assert.rejects(
    new User({
      name: "Invalid EQ",
      email: "invalid-eq@example.com",
      password: "12345678",
      eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 13],
    }).validate(),
    { name: "ValidationError" },
  );
  const decimalEq = new User({
    name: "Decimal EQ",
    email: "decimal-eq@example.com",
    password: "12345678",
    eqGains: [-12, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 12],
  });
  await decimalEq.validate();
  assert.deepEqual(decimalEq.toPublic().eqGains, [
    -12, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 12,
  ]);
  assert.deepEqual(User.schema.path("libraryVisibility").enumValues, [
    "private",
    "public",
  ]);
  const t = new AudioTrack({
    ownerId: new mongoose.Types.ObjectId(),
    title: "Blues",
    originalName: "b.mp3",
    storedName: "x.mp3",
    mimeType: "audio/mpeg",
    size: 42,
  });

  assert.equal(t.title, "Blues");
  assert.equal(AudioTrack.collection.name, "tracks");
  assert.equal(AudioTrack.schema.path("visibility"), undefined);
  assert.equal(AudioTrack.schema.path("ownerId").options.ref, "User");
  const playlist = new Playlist({
    ownerId: new mongoose.Types.ObjectId(),
    name: "Practice",
  });
  assert.equal(playlist.visibility, "private");
  assert.deepEqual(playlist.audioTrackIds, []);
  assert.equal(Playlist.schema.path("ownerId").options.ref, "User");
  assert.equal(Playlist.schema.path("audioTrackIds").instance, "Array");
  assert.equal(
    Playlist.schema.path("audioTrackIds").embeddedSchemaType.options.ref,
    "AudioTrack",
  );
  const referencedTrack = new mongoose.Types.ObjectId();
  const playlistWithTrack = new Playlist({
    ownerId: new mongoose.Types.ObjectId(),
    name: "Favorites",
    audioTrackIds: [referencedTrack],
  });
  assert.deepEqual(playlistWithTrack.toPublic().audioTrackIds, [
    referencedTrack.toString(),
  ]);
  assert.equal(playlistWithTrack.toPublic().audioTrackCount, 1);
  assert.deepEqual(Playlist.schema.path("visibility").enumValues, [
    "private",
    "public",
  ]);
  await assert.rejects(
    new Playlist({
      ownerId: new mongoose.Types.ObjectId(),
      name: "Invalid",
      visibility: "friends",
    }).validate(),
    { name: "ValidationError" },
  );
});

test("migre les références playlist historiques sans écraser les nouvelles", async () => {
  let migration;
  const modifiedCount = await migrateLegacyAudioTrackReferences({
    updateMany: async (...args) => {
      migration = args;
      return { modifiedCount: 2 };
    },
  });

  assert.equal(modifiedCount, 2);
  assert.deepEqual(migration, [
    {
      audioTrackIds: { $exists: false },
      trackIds: { $exists: true },
    },
    { $rename: { trackIds: "audioTrackIds" } },
  ]);
});

test("les nouvelles routes de playlists exigent une authentification", async () => {
  const response = await fetch(`${base}/api/playlists`);
  assert.equal(response.status, 401);
});

test("la route AudioTrack est renommée et l'ancienne route API est retirée", async () => {
  const response = await fetch(`${base}/api/audio-tracks`);
  assert.equal(response.status, 401);

  const legacyResponse = await fetch(`${base}/api/tracks`);
  assert.equal(legacyResponse.status, 404);
});

test("la pagination de la bibliothèque garde un ordre stable si les dates sont identiques", async () => {
  const ownerId = new mongoose.Types.ObjectId().toString();
  const tracks = Array.from({ length: 6 }, (_, index) => ({
    _id: new mongoose.Types.ObjectId(
      (index + 1).toString(16).padStart(24, "0"),
    ),
    title: `Track ${index + 1}`,
    originalName: `track-${index + 1}.mp3`,
    mimeType: "audio/mpeg",
    size: 10,
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
  }));
  const originalFind = AudioTrack.find;
  const originalCountDocuments = AudioTrack.countDocuments;
  const requestedSorts = [];
  const requestedSkips = [];

  AudioTrack.find = (filter) => {
    assert.deepEqual(filter, { ownerId });
    let offset = 0;
    let limit = 0;
    let sortedTracks = [...tracks];
    return {
      sort(sort) {
        requestedSorts.push(sort);
        sortedTracks.sort((left, right) =>
          String(right._id).localeCompare(String(left._id)),
        );
        return this;
      },
      skip(value) {
        offset = value;
        requestedSkips.push(value);
        return this;
      },
      limit(value) {
        limit = value;
        return this;
      },
      select() {
        return this;
      },
      lean() {
        return Promise.resolve(sortedTracks.slice(offset, offset + limit));
      },
    };
  };
  AudioTrack.countDocuments = async () => tracks.length;

  try {
    const token = jwt.sign(
      { sub: ownerId },
      process.env.JWT_SECRET || "tp1-development-secret",
    );
    const headers = { Authorization: `Bearer ${token}` };
    const firstPageResponse = await fetch(
      `${base}/api/audio-tracks?page=1&limit=5`,
      { headers },
    );
    const secondPageResponse = await fetch(
      `${base}/api/audio-tracks?page=2&limit=5`,
      { headers },
    );
    const firstPage = await firstPageResponse.json();
    const secondPage = await secondPageResponse.json();

    assert.equal(firstPageResponse.status, 200);
    assert.equal(secondPageResponse.status, 200);
    assert.deepEqual(requestedSorts, [
      { createdAt: -1, _id: -1 },
      { createdAt: -1, _id: -1 },
    ]);
    assert.deepEqual(requestedSkips, [0, 5]);
    assert.deepEqual(
      firstPage.items.map((track) => track.id),
      [...tracks].reverse().slice(0, 5).map((track) => String(track._id)),
    );
    assert.deepEqual(
      secondPage.items.map((track) => track.id),
      [String(tracks[0]._id)],
    );
  } finally {
    AudioTrack.find = originalFind;
    AudioTrack.countDocuments = originalCountDocuments;
  }
});

test("la création refuse une visibilité de playlist inconnue", async () => {
  const token = jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString() },
    process.env.JWT_SECRET || "tp1-development-secret",
  );

  const response = await fetch(`${base}/api/playlists`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: "Practice", visibility: "friends" }),
  });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, "Visibilité de playlist invalide");
});

test("le profil refuse une visibilité de bibliothèque inconnue", async () => {
  const token = jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString() },
    process.env.JWT_SECRET || "tp1-development-secret",
  );

  const response = await fetch(`${base}/api/users/me`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ libraryVisibility: "friends" }),
  });

  assert.equal(response.status, 400);
  assert.equal(
    (await response.json()).message,
    "Visibilité de la bibliothèque invalide",
  );
});

test("le profil refuse des gains EQ qui ne respectent pas les dix bandes", async () => {
  const token = jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString() },
    process.env.JWT_SECRET || "tp1-development-secret",
  );
  const invalidGains = [
    Array(9).fill(0),
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 13],
  ];

  for (const eqGains of invalidGains) {
    const response = await fetch(`${base}/api/users/me`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ eqGains }),
    });

    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /dix valeurs entre -12 et 12 dB/);
  }
});

test("la recherche refuse une requête trop longue", async () => {
  const token = jwt.sign(
    { sub: new mongoose.Types.ObjectId().toString() },
    process.env.JWT_SECRET || "tp1-development-secret",
  );
  const query = "a".repeat(101);

  const response = await fetch(
    `${base}/api/audio-tracks/discover?q=${query}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, "Recherche invalide");
});

test("l'upload réutilise une source globale et conserve le fichier partagé", async () => {
  const uploadDirectory = path.resolve("data/uploads");
  const originalMethods = {
    find: AudioTrack.find,
    create: AudioTrack.create,
    updateMany: AudioTrack.updateMany,
    findOneAndDelete: AudioTrack.findOneAndDelete,
    exists: AudioTrack.exists,
    playlistUpdateMany: Playlist.updateMany,
  };
  const tracks = [];
  let nextId = 1;
  let sourceStoredName;

  AudioTrack.find = () => ({ select: async () => tracks });
  AudioTrack.create = async (data) => {
    const track = {
      ...data,
      _id: `audio-${nextId}`,
      id: `audio-${nextId}`,
      createdAt: new Date().toISOString(),
      toPublic() {
        return {
          id: this.id,
          ownerId: String(this.ownerId),
          title: this.title,
          originalName: this.originalName,
          mimeType: this.mimeType,
          size: this.size,
          createdAt: this.createdAt,
        };
      },
    };
    nextId += 1;
    tracks.push(track);
    return track;
  };
  AudioTrack.updateMany = async ({ storedName }, update) => {
    let modifiedCount = 0;
    for (const track of tracks) {
      if (track.storedName === storedName && !track.fingerprint) {
        track.fingerprint = update.$set.fingerprint;
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  };
  AudioTrack.findOneAndDelete = (filter) => ({
    select: async () => {
      const index = tracks.findIndex(
        (track) => String(track._id) === String(filter._id),
      );
      return index < 0 ? null : tracks.splice(index, 1)[0];
    },
  });
  AudioTrack.exists = async ({ storedName }) =>
    tracks.some((track) => track.storedName === storedName);
  Playlist.updateMany = async () => ({ modifiedCount: 0 });

  const sampleRate = 11025;
  const sampleCount = sampleRate * 12;
  const dataLength = sampleCount * 2;
  const audio = Buffer.alloc(44 + dataLength);
  audio.write("RIFF", 0);
  audio.writeUInt32LE(36 + dataLength, 4);
  audio.write("WAVE", 8);
  audio.write("fmt ", 12);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(sampleRate * 2, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write("data", 36);
  audio.writeUInt32LE(dataLength, 40);
  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / sampleRate;
    const sample =
      Math.sin(2 * Math.PI * 440 * time) * 0.5 +
      Math.sin(2 * Math.PI * 760 * time) * 0.25;
    audio.writeInt16LE(Math.round(sample * 32767), 44 + index * 2);
  }

  async function upload(owner, title, filename) {
    const form = new FormData();
    form.append("audio", new Blob([audio], { type: "audio/wav" }), filename);
    form.append("title", title);
    const token = jwt.sign(
      { sub: owner },
      process.env.JWT_SECRET || "tp1-development-secret",
    );
    return fetch(`${base}/api/audio-tracks`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  }

  try {
    const firstResponse = await upload(
      "source-owner",
      "Private source title",
      "source.wav",
    );
    assert.equal(firstResponse.status, 201);
    const firstBody = await firstResponse.json();
    sourceStoredName = tracks[0].storedName;
    tracks[0].fingerprint = undefined;

    const duplicateResponse = await upload(
      "destination-owner",
      "Chosen library title",
      "renamed-copy.wav",
    );
    assert.equal(duplicateResponse.status, 200);
    const duplicateBody = await duplicateResponse.json();
    assert.equal(duplicateBody.reusedExisting, true);
    assert.equal(duplicateBody.title, "Chosen library title");
    assert.equal(duplicateBody.ownerId, "destination-owner");
    assert.equal(duplicateBody.originalName, "renamed-copy.wav");
    assert.notEqual(duplicateBody.title, "Private source title");
    assert.equal("storedName" in duplicateBody, false);
    assert.equal("fingerprint" in duplicateBody, false);
    assert.ok(tracks[0].fingerprint.length > 0);
    assert.equal(tracks[1].storedName, sourceStoredName);

    const deleteAliasToken = jwt.sign(
      { sub: "destination-owner" },
      process.env.JWT_SECRET || "tp1-development-secret",
    );
    const deleteAliasResponse = await fetch(
      `${base}/api/audio-tracks/${duplicateBody.id}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${deleteAliasToken}` },
      },
    );
    assert.equal(deleteAliasResponse.status, 204);
    await fsPromises.stat(path.join(uploadDirectory, sourceStoredName));

    const deleteSourceToken = jwt.sign(
      { sub: "source-owner" },
      process.env.JWT_SECRET || "tp1-development-secret",
    );
    const deleteSourceResponse = await fetch(
      `${base}/api/audio-tracks/${firstBody.id}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${deleteSourceToken}` },
      },
    );
    assert.equal(deleteSourceResponse.status, 204);
    await assert.rejects(
      fsPromises.stat(path.join(uploadDirectory, sourceStoredName)),
      { code: "ENOENT" },
    );
  } finally {
    if (sourceStoredName) {
      try {
        await fsPromises.unlink(path.join(uploadDirectory, sourceStoredName));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    AudioTrack.find = originalMethods.find;
    AudioTrack.create = originalMethods.create;
    AudioTrack.updateMany = originalMethods.updateMany;
    AudioTrack.findOneAndDelete = originalMethods.findOneAndDelete;
    AudioTrack.exists = originalMethods.exists;
    Playlist.updateMany = originalMethods.playlistUpdateMany;
  }
});
