import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AudioTrack } from '../models/audio-track.model';
import { AudioTrackService } from './audio-track.service';

describe('AudioTrackService discovery and upload', () => {
  let service: AudioTrackService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        AudioTrackService,
      ],
    });
    service = TestBed.inject(AudioTrackService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests recent/search results with pagination parameters', () => {
    service.discover('guitar', 2, 10).subscribe();

    const request = http.expectOne('/api/audio-tracks/discover?q=guitar&page=2&limit=10');
    expect(request.request.method).toBe('GET');
    request.flush({ items: [], page: 2, limit: 10, total: 0, pages: 1 });
  });

  it('collects and de-duplicates every page of search results for playback queues', () => {
    const tracks: AudioTrack[] = [
      {
        id: 'track-1',
        title: 'First',
        originalName: 'first.mp3',
        mimeType: 'audio/mpeg',
        size: 10,
        createdAt: '2024-01-01T00:00:00.000Z',
      },
      {
        id: 'track-2',
        title: 'Second',
        originalName: 'second.mp3',
        mimeType: 'audio/mpeg',
        size: 10,
        createdAt: '2024-01-01T00:00:00.000Z',
      },
    ];
    let result: AudioTrack[] = [];

    service.discoverAll('guitar').subscribe((items) => {
      result = items;
    });

    http
      .expectOne('/api/audio-tracks/discover?q=guitar&page=1&limit=20')
      .flush({
        items: [tracks[0]],
        page: 1,
        limit: 20,
        total: 3,
        pages: 2,
      });
    http
      .expectOne('/api/audio-tracks/discover?q=guitar&page=2&limit=20')
      .flush({
        items: [tracks[1], tracks[0]],
        page: 2,
        limit: 20,
        total: 3,
        pages: 2,
      });

    expect(result).toEqual(tracks);
  });

  it('collects every page of the user library for playback queues', () => {
    const track: AudioTrack = {
      id: 'track-1',
      title: 'Library track',
      originalName: 'library.mp3',
      mimeType: 'audio/mpeg',
      size: 10,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    let result: AudioTrack[] = [];

    service.listAll().subscribe((items) => {
      result = items;
    });

    http
      .expectOne('/api/audio-tracks?page=1&limit=20')
      .flush({
        items: [track],
        page: 1,
        limit: 20,
        total: 21,
        pages: 2,
      });
    http
      .expectOne('/api/audio-tracks?page=2&limit=20')
      .flush({
        items: [{ ...track, id: 'track-2' }],
        page: 2,
        limit: 20,
        total: 21,
        pages: 2,
      });

    expect(result.map((item) => item.id)).toEqual(['track-1', 'track-2']);
  });

  it('sends the audio and title with an upload', () => {
    const file = new File(['audio'], 'demo.mp3', { type: 'audio/mpeg' });

    service.upload(file, 'Demo').subscribe();

    const request = http.expectOne('/api/audio-tracks');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.get('title')).toBe('Demo');
    request.flush(
      {
        id: 'track-1',
        title: 'Demo',
        originalName: 'demo.mp3',
        mimeType: 'audio/mpeg',
        size: 5,
        createdAt: '2024-01-01T00:00:00.000Z',
        reusedExisting: false,
      },
      { status: 201, statusText: 'Created' },
    );
  });
});
