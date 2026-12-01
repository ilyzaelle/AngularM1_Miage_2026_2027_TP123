import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpEventType } from '@angular/common/http';
import { ReactiveFormsModule } from '@angular/forms';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, Subject } from 'rxjs';

import { AudioTrack } from '../../shared/models/audio-track.model';
import { Page } from '../../shared/models/page.model';
import { AudioTrackService } from '../../shared/services/audio-track.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { LibraryPageComponent } from './library-page';

describe('LibraryPageComponent', () => {
  let fixture: ComponentFixture<LibraryPageComponent>;
  let component: LibraryPageComponent;
  let audioTrackService: {
    list: ReturnType<typeof vi.fn>;
    discover: ReturnType<typeof vi.fn>;
    listAll: ReturnType<typeof vi.fn>;
    discoverAll: ReturnType<typeof vi.fn>;
    upload: ReturnType<typeof vi.fn>;
    audio: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let playlistService: {
    listMine: ReturnType<typeof vi.fn>;
    addAudioTrack: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    audioTrackService = {
      list: vi.fn().mockReturnValue(
        of({ items: [], page: 1, limit: 5, total: 0, pages: 1 }),
      ),
      discover: vi.fn().mockReturnValue(
        of({ items: [], page: 1, limit: 5, total: 0, pages: 1 }),
      ),
      listAll: vi.fn().mockReturnValue(of([])),
      discoverAll: vi.fn().mockReturnValue(of([])),
      upload: vi.fn().mockReturnValue(of({ id: 't-1', title: 'Song', originalName: 'song.mp3', mimeType: 'audio/mpeg', size: 123, createdAt: '2024-01-01T00:00:00.000Z' })),
      audio: vi.fn(),
      update: vi.fn().mockReturnValue(of(undefined)),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    playlistService = {
      listMine: vi.fn().mockReturnValue(of([])),
      addAudioTrack: vi.fn().mockReturnValue(of(undefined)),
      create: vi.fn().mockReturnValue(
        of({
          id: 'p-1',
          ownerId: 'u-1',
          ownerName: null,
          name: 'Practice',
          visibility: 'private',
          audioTrackIds: ['t-1'],
          audioTrackCount: 1,
          createdAt: '2024-01-01T00:00:00.000Z',
          updatedAt: '2024-01-01T00:00:00.000Z',
        }),
      ),
    };

    await TestBed.configureTestingModule({
      imports: [ReactiveFormsModule, LibraryPageComponent],
      providers: [
        { provide: AudioTrackService, useValue: audioTrackService },
        { provide: PlaylistService, useValue: playlistService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LibraryPageComponent);
    component = fixture.componentInstance;
  });

  it('should load paginated audio tracks from the service', () => {
    const items = [
      { id: '1', title: 'Song 1', originalName: 'song1.mp3', mimeType: 'audio/mpeg', size: 123, createdAt: '2024-01-01T00:00:00.000Z' },
    ];
    audioTrackService.list.mockReturnValue(
      of({ items, page: 1, limit: 5, total: 1, pages: 1 }),
    );

    audioTrackService.list.mockClear();
    component.load();

    expect(audioTrackService.list).toHaveBeenCalledWith(1);
    expect(component.audioTracks()).toEqual(items);
  });

  it('keeps the latest page when an earlier page request resolves afterward', () => {
    const firstPageRequest = new Subject<Page<AudioTrack>>();
    const secondPageRequest = new Subject<Page<AudioTrack>>();
    const firstTrack = {
      id: 'page-1',
      title: 'Page one',
      originalName: 'page-one.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    const secondTrack = {
      ...firstTrack,
      id: 'page-2',
      title: 'Page two',
      originalName: 'page-two.mp3',
    };
    audioTrackService.list
      .mockReset()
      .mockReturnValueOnce(firstPageRequest)
      .mockReturnValueOnce(secondPageRequest);

    component.page.set(1);
    component.load();
    component.page.set(2);
    component.load();

    secondPageRequest.next({
      items: [secondTrack],
      page: 2,
      limit: 5,
      total: 20,
      pages: 4,
    });
    firstPageRequest.next({
      items: [firstTrack],
      page: 1,
      limit: 5,
      total: 20,
      pages: 4,
    });

    expect(audioTrackService.list).toHaveBeenNthCalledWith(1, 1);
    expect(audioTrackService.list).toHaveBeenNthCalledWith(2, 2);
    expect(component.audioTracks().map((track) => track.id)).toEqual(['page-2']);
    expect(component.loading()).toBe(false);
  });

  it('should load recently added public audio tracks without a local search field', () => {
    const items = [
      { id: 'public-1', title: 'Sonata', originalName: 'sonata.mp3', mimeType: 'audio/mpeg', size: 123, createdAt: '2024-01-01T00:00:00.000Z' },
    ];
    audioTrackService.discover.mockReturnValue(
      of({ items, page: 1, limit: 5, total: 1, pages: 1 }),
    );
    audioTrackService.discover.mockClear();

    component.loadDiscovery();

    expect(audioTrackService.discover).toHaveBeenCalledWith('', 1);
    expect(component.discoveryAudioTracks()).toEqual(items);
  });

  it('starts a library track with the full paginated library in the queue', () => {
    const firstTrack = {
      id: '1',
      title: 'First',
      originalName: 'first.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    const selectedTrack = {
      id: '2',
      title: 'Second',
      originalName: 'second.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    audioTrackService.listAll.mockReturnValue(of([firstTrack, selectedTrack]));
    component.audioTracks.set([selectedTrack]);
    const player = TestBed.inject(PlayerService);
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});

    component.play(selectedTrack);

    expect(audioTrackService.listAll).toHaveBeenCalledOnce();
    expect(player.audioTracks().map((track) => track.id)).toEqual(['1', '2']);
    expect(play).toHaveBeenCalledWith(selectedTrack);
  });

  it('starts a discovery track with all public result pages in the queue', () => {
    const selectedTrack = {
      id: 'public-2',
      title: 'Second public track',
      originalName: 'second.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    audioTrackService.discoverAll.mockReturnValue(of([selectedTrack]));
    const player = TestBed.inject(PlayerService);
    vi.spyOn(player, 'play').mockImplementation(() => {});

    component.playDiscovery(selectedTrack);

    expect(audioTrackService.discoverAll).toHaveBeenCalledWith();
    expect(player.audioTracks().map((track) => track.id)).toEqual(['public-2']);
  });

  it('should add a track to a selected playlist', () => {
    const track = {
      id: 'public-1',
      title: 'Sonata',
      originalName: 'sonata.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };

    component.addToPlaylist(track, 'playlist-1');

    expect(playlistService.addAudioTrack).toHaveBeenCalledWith(
      'playlist-1',
      'public-1',
    );
    expect(component.playlistSuccess()).toContain('Sonata');
  });

  it('should create a playlist with the selected track in one request', () => {
    const track = {
      id: 'track-1',
      title: 'Song',
      originalName: 'song.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    component.startPlaylistFromAudioTrack(track);
    component.newPlaylistName.setValue('Practice');

    component.createPlaylistWithAudioTrack();

    expect(playlistService.create).toHaveBeenCalledWith(
      'Practice',
      'private',
      'track-1',
    );
    expect(component.createPlaylistAudioTrack()).toBeNull();
  });

  it('should keep the playing track title in sync when the list refreshes', () => {
    const player = TestBed.inject(PlayerService);
    const currentAudioTrack = {
      id: '1',
      title: 'Ancien titre',
      originalName: 'old.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };

    player.currentAudioTrack.set(currentAudioTrack);
    player.setPlaylist([
      {
        ...currentAudioTrack,
        title: 'Nouveau titre',
      },
    ]);

    expect(player.currentAudioTrack()?.title).toBe('Nouveau titre');
  });

  it('should restart the current track at 00:00 when more than 1% has been played', () => {
    const player = TestBed.inject(PlayerService);
    const trackA = {
      id: '1',
      title: 'AudioTrack A',
      originalName: 'track-a.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    const trackB = {
      id: '2',
      title: 'AudioTrack B',
      originalName: 'track-b.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    };

    player.setPlaylist([trackA, trackB]);
    player.currentAudioTrack.set(trackB);
    player.duration.set(200);

    const audio = document.createElement('audio');
    audio.setAttribute('data-player', 'app');
    Object.defineProperty(audio, 'duration', { value: 200, configurable: true });
    audio.currentTime = 4;
    document.body.appendChild(audio);

    player.previousAudioTrack();

    expect(player.currentAudioTrack()?.id).toBe('2');
    expect(audio.currentTime).toBe(0);
    expect(player.currentTime()).toBe(0);

    audio.remove();
  });

  it('should upload a file through the service and reset the form', () => {
    const file = new File(['audio'], 'demo.mp3', { type: 'audio/mpeg' });
    component.file = file;
    component.title.setValue('Demo');
    audioTrackService.upload.mockReturnValue(
      of({
        type: HttpEventType.Response,
        body: {
          id: 't-1',
          title: 'Demo',
          originalName: 'demo.mp3',
          mimeType: 'audio/mpeg',
          size: 123,
          createdAt: '2024-01-01T00:00:00.000Z',
          reusedExisting: false,
        },
      }),
    );

    const fileInput = { value: 'C:\\fakepath\\demo.mp3' } as HTMLInputElement;
    component.upload(fileInput);

    expect(audioTrackService.upload).toHaveBeenCalledWith(file, 'Demo');
    expect(component.file).toBeUndefined();
    expect(component.title.value).toBe('');
    expect(fileInput.value).toBe('');
    expect(component.success()).toBe('Piste envoyée avec succès.');
  });

  it('should report when an existing audio file is reused', () => {
    const file = new File(['audio'], 'demo.mp3', { type: 'audio/mpeg' });
    component.file = file;
    component.title.setValue('Demo');
    audioTrackService.upload.mockReturnValue(
      of({
        type: HttpEventType.Response,
        body: {
          id: 't-1',
          title: 'Demo',
          originalName: 'demo.mp3',
          mimeType: 'audio/mpeg',
          size: 123,
          createdAt: '2024-01-01T00:00:00.000Z',
          reusedExisting: true,
        },
      }),
    );

    component.upload();

    expect(component.success()).toBe(
      'Cette piste était déjà présente : la source existante a été ajoutée à votre bibliothèque.',
    );
  });

  it('should expose upload progress and uploading state', () => {
    const file = new File(['audio'], 'demo.mp3', { type: 'audio/mpeg' });
    component.file = file;
    component.title.setValue('Demo');
    audioTrackService.upload.mockReturnValue(
      of({
        type: HttpEventType.UploadProgress,
        loaded: 50,
        total: 100,
      }),
    );

    component.upload();

    expect(component.uploading()).toBe(true);
    expect(component.uploadProgress()).toBe(50);
  });

  it('should compute the range fill percentage from the real value', () => {
    expect(component.sliderPercent(30, 100)).toBe(30);
    expect(component.sliderPercent(0.6, 1)).toBe(60);
    expect(component.sliderPercent(999, 0)).toBe(0);
  });

  it('should confirm before deleting a track', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    component.deleteAudioTrack('track-1');

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(audioTrackService.delete).toHaveBeenCalledWith('track-1');
  });

  it('should delete a track and reload the library', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    component.deleteAudioTrack('track-1');

    expect(audioTrackService.delete).toHaveBeenCalledWith('track-1');
    expect(audioTrackService.list).toHaveBeenCalled();
  });
});
