import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PlaylistDetail } from '../../shared/models/playlist.model';
import { AuthService } from '../../shared/services/auth.service';
import { NavigationHistoryService } from '../../shared/services/navigation-history.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { PublicPlaylistPageComponent } from './public-playlist-page';

describe('PublicPlaylistPageComponent', () => {
  let fixture: ComponentFixture<PublicPlaylistPageComponent>;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let playlistService: {
    detail: ReturnType<typeof vi.fn>;
    listMine: ReturnType<typeof vi.fn>;
    importPublic: ReturnType<typeof vi.fn>;
  };
  let player: {
    currentAudioTrack: ReturnType<typeof signal<AudioTrack | null>>;
    playQueue: ReturnType<typeof vi.fn>;
    playFromQueue: ReturnType<typeof vi.fn>;
  };

  const track: AudioTrack = {
    id: 'track-1',
    title: 'Song in playlist',
    originalName: 'song.mp3',
    mimeType: 'audio/mpeg',
    size: 1024,
    createdAt: '2024-01-01T00:00:00.000Z',
  };
  const playlist: PlaylistDetail = {
    id: 'playlist-1',
    ownerId: 'owner-1',
    ownerName: 'Musician',
    name: 'Complete playlist',
    visibility: 'public',
    audioTrackIds: ['track-1'],
    audioTrackCount: 1,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    audioTracks: [track],
  };

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({ id: 'playlist-1' }));
    playlistService = {
      detail: vi.fn().mockReturnValue(of(playlist)),
      listMine: vi.fn().mockReturnValue(of([] as Playlist[])),
      importPublic: vi.fn().mockReturnValue(of({ playlist, audioTracks: [track] })),
    };
    player = {
      currentAudioTrack: signal<AudioTrack | null>(null),
      playQueue: vi.fn(),
      playFromQueue: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [PublicPlaylistPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: routeParams.asObservable() } },
        { provide: PlaylistService, useValue: playlistService },
        { provide: PlayerService, useValue: player },
        { provide: AuthService, useValue: { currentUser: signal({ id: 'viewer' }) } },
        { provide: NavigationHistoryService, useValue: { canGoBack: signal(false), goBack: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PublicPlaylistPageComponent);
    fixture.detectChanges();
  });

  it('loads and displays a full playlist and its tracks', () => {
    expect(playlistService.detail).toHaveBeenCalledWith('playlist-1');
    expect(fixture.nativeElement.textContent).toContain('Complete playlist');
    expect(fixture.nativeElement.textContent).toContain('Musician');
    expect(fixture.nativeElement.textContent).toContain('Song in playlist');
  });

  it('plays the playlist in order or shuffled', () => {
    const component = fixture.componentInstance;

    component.playPlaylist();
    component.playPlaylist(true);

    expect(player.playQueue).toHaveBeenNthCalledWith(1, [track], false);
    expect(player.playQueue).toHaveBeenNthCalledWith(2, [track], true);
  });

  it('navigates to the full owner profile page', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture.componentInstance.openOwnerProfile(playlist);

    expect(navigate).toHaveBeenCalledWith(['/profiles', 'owner-1']);
  });
});
