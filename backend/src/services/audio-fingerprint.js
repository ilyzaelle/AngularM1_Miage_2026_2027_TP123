import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import decode from "@audio/decode";
import { Fingerprinter, matchFingerprints } from "rusty-chromaprint-wasm";

export const AUDIO_SIMILARITY_THRESHOLD = 95;

const CHROMAPRINT_BITS_PER_FRAME = 32;
const CHROMAPRINT_FRAME_SECONDS = 0.1238;
const MIN_MATCH_COVERAGE = 0.8;
const MIN_MATCH_DURATION_SECONDS = 5;

async function getAudioFormat(filePath, mimeType) {
  switch (mimeType) {
    case "audio/mpeg":
      return "mp3";
    case "audio/wav":
    case "audio/x-wav":
      return "wav";
    case "audio/mp4":
    case "audio/x-m4a":
      return "m4a";
    case "audio/ogg": {
      const file = await open(filePath, "r");
      try {
        const header = Buffer.alloc(64 * 1024);
        const { bytesRead } = await file.read(header, 0, header.length, 0);
        const signature = header.subarray(0, bytesRead).toString("latin1");
        if (signature.includes("OpusHead")) return "opus";
        if (signature.includes("vorbis")) return "oga";
        throw new Error("Codec OGG non pris en charge");
      } finally {
        await file.close();
      }
    }
    default:
      throw new Error(`Type audio non pris en charge pour l’empreinte : ${mimeType}`);
  }
}

export async function fingerprintAudioFile(filePath, mimeType) {
  const format = await getAudioFormat(filePath, mimeType);
  const fingerprinter = new Fingerprinter();
  let sampleRate;
  let sampleCount = 0;

  try {
    for await (const audio of decode(createReadStream(filePath), format)) {
      if (!audio.channelData.length) continue;

      if (sampleRate === undefined) {
        sampleRate = audio.sampleRate;
        fingerprinter.start(sampleRate, 1);
      } else if (sampleRate !== audio.sampleRate) {
        throw new Error("Le taux d’échantillonnage audio a changé pendant le décodage");
      }

      const length = Math.min(...audio.channelData.map((channel) => channel.length));
      const monoSamples = new Int16Array(length);
      for (let index = 0; index < length; index += 1) {
        let sample = 0;
        for (const channel of audio.channelData) {
          sample += channel[index];
        }
        sample /= audio.channelData.length;
        monoSamples[index] = Math.round(
          Math.max(-1, Math.min(1, sample)) * 32767,
        );
      }

      fingerprinter.consume(monoSamples);
      sampleCount += length;
    }

    if (!sampleCount) {
      throw new Error("Le fichier audio ne contient aucun échantillon décodable");
    }

    fingerprinter.finish();
    const fingerprint = fingerprinter.getFingerprint();
    if (!fingerprint.length) {
      throw new Error("Impossible de calculer l’empreinte du fichier audio");
    }
    return Array.from(fingerprint);
  } finally {
    fingerprinter.free();
  }
}

export function getAudioSimilarityPercent(firstFingerprint, secondFingerprint) {
  if (!firstFingerprint.length || !secondFingerprint.length) return null;

  const result = matchFingerprints(
    Uint32Array.from(firstFingerprint),
    Uint32Array.from(secondFingerprint),
  );
  const shortestDuration =
    Math.min(firstFingerprint.length, secondFingerprint.length) *
    CHROMAPRINT_FRAME_SECONDS;
  const requiredDuration = Math.min(
    shortestDuration,
    Math.max(MIN_MATCH_DURATION_SECONDS, shortestDuration * MIN_MATCH_COVERAGE),
  );
  let highestSimilarity = null;

  try {
    for (const segment of result.segments) {
      try {
        if (segment.duration < requiredDuration) continue;

        const similarity =
          (1 - segment.score / CHROMAPRINT_BITS_PER_FRAME) * 100;
        if (highestSimilarity === null || similarity > highestSimilarity) {
          highestSimilarity = similarity;
        }
      } finally {
        segment.free();
      }
    }
  } finally {
    result.free();
  }

  return highestSimilarity;
}
