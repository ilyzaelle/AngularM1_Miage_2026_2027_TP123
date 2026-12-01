import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Page } from '../models/page.model';
import {
  Playlist,
  PlaylistDetail,
  PlaylistImport,
  PlaylistVisibility,
  PublicProfile,
  PublicProfileSearchResult,
} from '../models/playlist.model';

@Injectable({ providedIn: 'root' })
export class PlaylistService {
  private readonly http = inject(HttpClient);

  listMine() {
    return this.http.get<Playlist[]>('/api/playlists');
  }

  discover(query = '', page = 1, limit = 10) {
    return this.http.get<Page<Playlist>>('/api/playlists/discover', {
      params: { q: query, page, limit },
    });
  }

  searchProfiles(query = '', page = 1, limit = 10) {
    return this.http.get<Page<PublicProfileSearchResult>>('/api/users/discover', {
      params: { q: query, page, limit },
    });
  }

  publicProfile(id: string, page = 1, limit = 10) {
    return this.http.get<PublicProfile>(`/api/users/${id}/public`, {
      params: { page, limit },
    });
  }

  detail(id: string) {
    return this.http.get<PlaylistDetail>(`/api/playlists/${id}`);
  }

  create(name: string, visibility: PlaylistVisibility, audioTrackId?: string) {
    return this.http.post<Playlist>('/api/playlists', {
      name,
      visibility,
      ...(audioTrackId ? { audioTrackId } : {}),
    });
  }

  update(id: string, changes: { name?: string; visibility?: PlaylistVisibility }) {
    return this.http.put<Playlist>(`/api/playlists/${id}`, changes);
  }

  delete(id: string) {
    return this.http.delete<void>(`/api/playlists/${id}`);
  }

  addAudioTrack(playlistId: string, audioTrackId: string) {
    return this.http.post<Playlist>(`/api/playlists/${playlistId}/audio-tracks`, {
      audioTrackId,
    });
  }

  removeAudioTrack(playlistId: string, audioTrackId: string) {
    return this.http.delete<void>(
      `/api/playlists/${playlistId}/audio-tracks/${audioTrackId}`,
    );
  }

  importPublic(id: string) {
    return this.http.post<PlaylistImport>(`/api/playlists/${id}/import`, {});
  }
}
