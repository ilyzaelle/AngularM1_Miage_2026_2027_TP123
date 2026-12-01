import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlaylistService } from './playlist.service';

describe('PlaylistService', () => {
  let service: PlaylistService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        PlaylistService,
      ],
    });
    service = TestBed.inject(PlaylistService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('creates a playlist with the initial track and visibility', () => {
    service.create('Practice', 'public', 'track-1').subscribe();

    const request = http.expectOne('/api/playlists');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      name: 'Practice',
      visibility: 'public',
      audioTrackId: 'track-1',
    });
    request.flush({});
  });

  it('imports a playlist through the snapshot-copy endpoint', () => {
    service.importPublic('playlist-1').subscribe();

    const request = http.expectOne('/api/playlists/playlist-1/import');
    expect(request.request.method).toBe('POST');
    request.flush({ playlist: {}, audioTracks: [] });
  });

  it('updates and manages playlist track references through their endpoints', () => {
    service.update('playlist-1', { name: 'Rehearsal', visibility: 'public' }).subscribe();
    const update = http.expectOne('/api/playlists/playlist-1');
    expect(update.request.method).toBe('PUT');
    expect(update.request.body).toEqual({
      name: 'Rehearsal',
      visibility: 'public',
    });
    update.flush({});

    service.addAudioTrack('playlist-1', 'track-1').subscribe();
    const add = http.expectOne('/api/playlists/playlist-1/audio-tracks');
    expect(add.request.method).toBe('POST');
    expect(add.request.body).toEqual({ audioTrackId: 'track-1' });
    add.flush({});

    service.removeAudioTrack('playlist-1', 'track-1').subscribe();
    const remove = http.expectOne('/api/playlists/playlist-1/audio-tracks/track-1');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
  });
});
