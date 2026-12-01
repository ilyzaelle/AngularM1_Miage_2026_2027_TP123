/** Audio track metadata returned by the API. */
export interface AudioTrack {
  id: string;
  title: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface AudioTrackUploadResponse extends AudioTrack {
  reusedExisting: boolean;
}
