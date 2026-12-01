import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Page } from '../models/page.model';
import {
  AudioTrack,
  AudioTrackUploadResponse,
} from '../models/audio-track.model';
import { EMPTY, expand, map, Observable, reduce } from 'rxjs';

/** Encapsulates HTTP operations for audio tracks. */
@Injectable({ providedIn: 'root' })
export class AudioTrackService {
  private readonly http = inject(HttpClient);

  list(page = 1, limit = 5) {
    return this.http.get<Page<AudioTrack>>('/api/audio-tracks', {
      params: { page, limit },
    });
  }

  listAll(): Observable<AudioTrack[]> {
    return this.collectAllPages((page, limit) => this.list(page, limit));
  }

  discover(query = '', page = 1, limit = 5) {
    return this.http.get<Page<AudioTrack>>('/api/audio-tracks/discover', {
      params: { q: query, page, limit },
    });
  }

  discoverAll(query = '') {
    return this.collectAllPages((page, limit) =>
      this.discover(query, page, limit),
    );
  }

  private collectAllPages(
    loadPage: (page: number, limit: number) => Observable<Page<AudioTrack>>,
  ): Observable<AudioTrack[]> {
    return loadPage(1, 20).pipe(
      expand((response) =>
        response.page < response.pages
          ? loadPage(response.page + 1, 20)
          : EMPTY,
      ),
      reduce(
        (tracks, response) => [...tracks, ...response.items],
        [] as AudioTrack[],
      ),
      map((tracks) => [...new Map(tracks.map((track) => [track.id, track])).values()]),
    );
  }

  upload(file: File, title: string) {
    const body = new FormData();
    body.append('audio', file);
    body.append('title', title);
    return this.http.post<AudioTrackUploadResponse>('/api/audio-tracks', body, {
      reportProgress: true,
      observe: 'events',
    });
  }

  audio(id: string) {
    return this.http.get(`/api/audio-tracks/${id}/audio`, {
      responseType: 'blob',
    });
  }

  update(id: string, title: string) {
    return this.http.put<AudioTrack>(`/api/audio-tracks/${id}`, { title });
  }

  delete(id: string) {
    return this.http.delete<void>(`/api/audio-tracks/${id}`);
  }
}
