import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  AUDIO_SIMILARITY_THRESHOLD,
  fingerprintAudioFile,
  getAudioSimilarityPercent,
} from "../src/services/audio-fingerprint.js";

let directory;

before(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "audio-fingerprint-"));
});

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

function createWave(frequency, durationSeconds = 12, sampleRate = 44100, gain = 1) {
  const sampleCount = sampleRate * durationSeconds;
  const dataLength = sampleCount * 2;
  const wave = Buffer.alloc(44 + dataLength);

  wave.write("RIFF", 0);
  wave.writeUInt32LE(36 + dataLength, 4);
  wave.write("WAVE", 8);
  wave.write("fmt ", 12);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(sampleRate, 24);
  wave.writeUInt32LE(sampleRate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(dataLength, 40);

  for (let index = 0; index < sampleCount; index += 1) {
    const time = index / sampleRate;
    const sample = gain * (
      Math.sin(2 * Math.PI * frequency * time) * 0.5 +
      Math.sin(2 * Math.PI * (frequency * 1.73) * time) * 0.25
    );
    wave.writeInt16LE(Math.round(sample * 32767), 44 + index * 2);
  }

  return wave;
}

test("décode un WAV et reconnaît une empreinte identique au seuil configuré", async () => {
  const firstPath = path.join(directory, "first.wav");
  const repeatedPath = path.join(directory, "repeated.wav");
  await Promise.all([
    writeFile(firstPath, createWave(440, 12, 44100, 0.5)),
    writeFile(repeatedPath, createWave(440, 12, 22050, 0.7)),
  ]);

  const first = await fingerprintAudioFile(firstPath, "audio/wav");
  const repeated = await fingerprintAudioFile(repeatedPath, "audio/wav");
  const similarity = getAudioSimilarityPercent(first, repeated);

  assert.ok(similarity !== null && similarity >= AUDIO_SIMILARITY_THRESHOLD);
});

test("ne signale pas comme doublon un contenu audio différent", async () => {
  const firstPath = path.join(directory, "first.wav");
  const differentPath = path.join(directory, "different.wav");
  await Promise.all([
    writeFile(firstPath, createWave(440)),
    writeFile(differentPath, createWave(997)),
  ]);

  const first = await fingerprintAudioFile(firstPath, "audio/wav");
  const different = await fingerprintAudioFile(differentPath, "audio/wav");
  const similarity = getAudioSimilarityPercent(first, different);

  assert.ok(similarity === null || similarity < AUDIO_SIMILARITY_THRESHOLD);
});
