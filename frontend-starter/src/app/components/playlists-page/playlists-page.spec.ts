import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { PlaylistsPageComponent } from './playlists-page';

describe('PlaylistsPageComponent', () => {
  let fixture: ComponentFixture<PlaylistsPageComponent>;
  let component: PlaylistsPageComponent;
  let playlistsService: {
    listMine: ReturnType<typeof vi.fn>;
    discover: ReturnType<typeof vi.fn>;
    searchProfiles: ReturnType<typeof vi.fn>;
    publicProfile: ReturnType<typeof vi.fn>;
    detail: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    addAudioTrack: ReturnType<typeof vi.fn>;
    removeAudioTrack: ReturnType<typeof vi.fn>;
    importPublic: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    playlistsService = {
      listMine: vi.fn().mockReturnValue(of([])),
      discover: vi.fn().mockReturnValue(
        of({ items: [], page: 1, limit: 10, total: 0, pages: 1 }),
      ),
      searchProfiles: vi.fn().mockReturnValue(
        of({ items: [], page: 1, limit: 10, total: 0, pages: 1 }),
      ),
      publicProfile: vi.fn(),
      detail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      addAudioTrack: vi.fn(),
      removeAudioTrack: vi.fn(),
      importPublic: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [PlaylistsPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              id: 'user-1',
              name: 'Alice',
              email: 'alice@example.com',
              createdAt: '2024-01-01T00:00:00.000Z',
              libraryVisibility: 'private',
              chladniQuality: 'high',
              chladniGrainPreset: 'kitchen-salt',
              chladniGrainDensity: 4,
              chladniEquation: 'canvas',
            }),
          },
        },
        { provide: PlaylistService, useValue: playlistsService },
        {
          provide: PlayerService,
          useValue: {
            setPlaylist: vi.fn(),
            play: vi.fn(),
            playQueue: vi.fn(),
            playFromQueue: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PlaylistsPageComponent);
    component = fixture.componentInstance;
  });

  it('loads public playlists and profiles without a local search field', () => {
    playlistsService.discover.mockClear();
    playlistsService.searchProfiles.mockClear();

    component.loadDiscovery();

    expect(playlistsService.discover).toHaveBeenCalledWith();
    expect(playlistsService.searchProfiles).toHaveBeenCalledWith();
  });

  it('creates a new playlist with the selected track in one operation', () => {
    const playlist = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private',
      audioTrackIds: ['track-1'],
      audioTrackCount: 1,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.create.mockReturnValue(of(playlist));
    playlistsService.detail.mockReturnValue(of({ ...playlist, audioTracks: [] }));
    component.startCreateWithAudioTrack({
      id: 'track-1',
      title: 'Etude',
      originalName: 'etude.mp3',
      mimeType: 'audio/mpeg',
      size: 20,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    component.createName.setValue('Practice');

    component.submitCreate();

    expect(playlistsService.create).toHaveBeenCalledWith(
      'Practice',
      'private',
      'track-1',
    );
    expect(component.showCreateForm()).toBe(false);
  });

  it('imports a public playlist as a separate user-owned copy', () => {
    const playlist = {
      id: 'public-playlist',
      ownerId: 'source-user',
      ownerName: 'Source',
      name: 'Setlist',
      visibility: 'public' as const,
      audioTrackIds: [],
      audioTrackCount: 0,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.importPublic.mockReturnValue(
      of({ playlist: { ...playlist, id: 'copy-1', ownerId: 'user-1' }, audioTracks: [] }),
    );

    component.importPlaylist(playlist);

    expect(playlistsService.importPublic).toHaveBeenCalledWith('public-playlist');
    expect(component.success()).toContain('copié(s)');
  });

  it('opens a playlist and displays its returned audio tracks', () => {
    const track = {
      id: 'track-1',
      title: 'Etude',
      originalName: 'etude.mp3',
      mimeType: 'audio/mpeg',
      size: 20,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    const detail = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private' as const,
      audioTrackIds: ['track-1'],
      audioTrackCount: 1,
      audioTracks: [track],
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.detail.mockReturnValue(of(detail));

    component.openPlaylist('playlist-1');

    expect(playlistsService.detail).toHaveBeenCalledWith('playlist-1');
    expect(component.selectedPlaylist()?.audioTracks).toEqual([track]);
  });

  it('updates both playlist name and visibility', () => {
    const playlist = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private' as const,
      audioTrackIds: [],
      audioTrackCount: 0,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.update.mockReturnValue(of(playlist));
    component.startEdit(playlist);
    component.editName.setValue('Rehearsal');
    component.editVisibility.setValue('public');

    component.saveEdit(playlist);

    expect(playlistsService.update).toHaveBeenCalledWith('playlist-1', {
      name: 'Rehearsal',
      visibility: 'public',
    });
  });

  it('adds a shared track to a selected personal playlist', () => {
    const track = {
      id: 'shared-track',
      title: 'Etude',
      originalName: 'etude.mp3',
      mimeType: 'audio/mpeg',
      size: 20,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.addAudioTrack.mockReturnValue(of({}));

    component.addAudioTrackToPlaylist(track, 'playlist-1');

    expect(playlistsService.addAudioTrack).toHaveBeenCalledWith(
      'playlist-1',
      'shared-track',
    );
    expect(component.success()).toContain('Etude');
  });

  it('removes a playlist reference without deleting its audio track', () => {
    const playlist = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private' as const,
      audioTrackIds: ['track-1'],
      audioTrackCount: 1,
      audioTracks: [],
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    const track = {
      id: 'track-1',
      title: 'Etude',
      originalName: 'etude.mp3',
      mimeType: 'audio/mpeg',
      size: 20,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    playlistsService.removeAudioTrack.mockReturnValue(of(undefined));
    playlistsService.detail.mockReturnValue(of(playlist));

    component.removeAudioTrack(playlist, track);

    expect(playlistsService.removeAudioTrack).toHaveBeenCalledWith(
      'playlist-1',
      'track-1',
    );
    expect(component.success()).toContain('retiré');
  });

  it('deletes only the selected playlist after confirmation', () => {
    const playlist = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private' as const,
      audioTrackIds: [],
      audioTrackCount: 0,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    playlistsService.delete.mockReturnValue(of(undefined));

    component.deletePlaylist(playlist);

    expect(playlistsService.delete).toHaveBeenCalledWith('playlist-1');
    confirm.mockRestore();
  });

  it('starts a playlist in order or shuffled according to the selected action', () => {
    const player = TestBed.inject(PlayerService);
    const audioTracks = [
      {
        id: 'track-1',
        title: 'Etude',
        originalName: 'etude.mp3',
        mimeType: 'audio/mpeg',
        size: 20,
        createdAt: '2024-01-01T00:00:00.000Z',
      },
    ];

    component.playPlaylist(audioTracks);
    component.playPlaylist(audioTracks, true);

    expect(player.playQueue).toHaveBeenNthCalledWith(1, audioTracks, false);
    expect(player.playQueue).toHaveBeenNthCalledWith(2, audioTracks, true);
  });

  it('keeps the card and detail menus for the same playlist separate', () => {
    const playlist = {
      id: 'playlist-1',
      ownerId: 'user-1',
      ownerName: null,
      name: 'Practice',
      visibility: 'private' as const,
      audioTrackIds: [],
      audioTrackCount: 0,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };

    component.togglePlaylistMenu(playlist, 'card');
    expect(component.playlistMenuId()).toBe('card:playlist-1');

    component.togglePlaylistMenu(playlist, 'detail');
    expect(component.playlistMenuId()).toBe('detail:playlist-1');

    component.togglePlaylistMenu(playlist, 'detail');
    expect(component.playlistMenuId()).toBeNull();
  });

  it('asks the player to queue a selected track and only the following audio tracks', () => {
    const player = TestBed.inject(PlayerService);
    const audioTracks = [
      {
        id: 'track-1',
        title: 'First',
        originalName: 'first.mp3',
        mimeType: 'audio/mpeg',
        size: 20,
        createdAt: '2024-01-01T00:00:00.000Z',
      },
      {
        id: 'track-2',
        title: 'Second',
        originalName: 'second.mp3',
        mimeType: 'audio/mpeg',
        size: 20,
        createdAt: '2024-01-01T00:00:00.000Z',
      },
    ];

    component.playAudioTrackFromPlaylist(audioTracks[1], audioTracks);

    expect(player.playFromQueue).toHaveBeenCalledWith(audioTracks[1], audioTracks);
  });
});
