import { Page } from './page.model';
import { AudioTrack } from './audio-track.model';

export type PlaylistVisibility = 'private' | 'public';

export interface Playlist {
  id: string;
  ownerId: string | null;
  ownerName: string | null;
  name: string;
  visibility: PlaylistVisibility;
  audioTrackIds: string[];
  audioTrackCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistDetail extends Playlist {
  audioTracks: AudioTrack[];
}

export interface PublicProfile {
  user: {
    id: string;
    name: string;
    createdAt: string;
  };
  audioTracks: Page<AudioTrack>;
  playlists: Playlist[];
}

export interface PlaylistImport {
  playlist: Playlist;
  audioTracks: AudioTrack[];
}

export interface PublicProfileSearchResult {
  id: string;
  name: string;
  createdAt: string;
}
