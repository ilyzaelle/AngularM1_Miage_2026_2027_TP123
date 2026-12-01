import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    visibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
      required: true,
    },
    audioTrackIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "AudioTrack",
      },
    ],
  },
  { timestamps: true },
);

schema.index({ ownerId: 1, updatedAt: -1 });
schema.index({ visibility: 1, updatedAt: -1 });

schema.methods.toPublic = function (ownerName = null) {
  const ownerId = this.ownerId?._id ?? this.ownerId;
  const audioTrackIds = this.audioTrackIds.map((audioTrack) =>
    String(audioTrack?._id ?? audioTrack),
  );
  return {
    id: this.id,
    ownerId: String(ownerId),
    ownerName,
    name: this.name,
    visibility: this.visibility,
    audioTrackIds,
    audioTrackCount: audioTrackIds.length,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Playlist = mongoose.model("Playlist", schema);

export async function migrateLegacyAudioTrackReferences(
  collection = Playlist.collection,
) {
  const result = await collection.updateMany(
    {
      audioTrackIds: { $exists: false },
      trackIds: { $exists: true },
    },
    { $rename: { trackIds: "audioTrackIds" } },
  );
  console.info(
    `[migration] Références audio migrées : ${result.modifiedCount}`,
  );
  return result.modifiedCount;
}
