import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PublicProfile } from '../../shared/models/playlist.model';
import { NavigationHistoryService } from '../../shared/services/navigation-history.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { PublicProfilePageComponent } from './public-profile-page';

describe('PublicProfilePageComponent', () => {
  let fixture: ComponentFixture<PublicProfilePageComponent>;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let playlistService: {
    publicProfile: ReturnType<typeof vi.fn>;
    listMine: ReturnType<typeof vi.fn>;
    addAudioTrack: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let player: {
    currentAudioTrack: ReturnType<typeof signal<AudioTrack | null>>;
    playFromQueue: ReturnType<typeof vi.fn>;
  };

  const track: AudioTrack = {
    id: 'track-1',
    title: 'Public song',
    originalName: 'public.mp3',
    mimeType: 'audio/mpeg',
    size: 1200,
    createdAt: '2024-01-01T00:00:00.000Z',
  };
  const playlist: Playlist = {
    id: 'playlist-1',
    ownerId: 'profile-1',
    ownerName: 'Public musician',
    name: 'Public set',
    visibility: 'public',
    audioTrackIds: ['track-1'],
    audioTrackCount: 1,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
  const profile: PublicProfile = {
    user: {
      id: 'profile-1',
      name: 'Public musician',
      createdAt: '2024-01-01T00:00:00.000Z',
    },
    audioTracks: { items: [track], page: 1, limit: 10, total: 25, pages: 3 },
    playlists: [playlist],
  };

  beforeEach(async () => {
    routeParams = new BehaviorSubject(convertToParamMap({ id: 'profile-1' }));
    playlistService = {
      publicProfile: vi.fn().mockReturnValue(of(profile)),
      listMine: vi.fn().mockReturnValue(of([])),
      addAudioTrack: vi.fn().mockReturnValue(of(playlist)),
      create: vi.fn().mockReturnValue(of(playlist)),
    };
    player = {
      currentAudioTrack: signal<AudioTrack | null>(null),
      playFromQueue: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [PublicProfilePageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: routeParams.asObservable() } },
        { provide: PlaylistService, useValue: playlistService },
        { provide: PlayerService, useValue: player },
        { provide: NavigationHistoryService, useValue: { canGoBack: signal(false), goBack: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PublicProfilePageComponent);
    fixture.detectChanges();
  });

  it('loads the complete public profile and links its playlists', () => {
    expect(playlistService.publicProfile).toHaveBeenCalledWith('profile-1', 1, 10);
    expect(fixture.nativeElement.textContent).toContain('Public musician');
    expect(fixture.nativeElement.textContent).toContain('Public set');
    expect(fixture.nativeElement.textContent).toContain('Public song');
  });

  it('loads another track page and plays a selected track', () => {
    const component = fixture.componentInstance;

    component.changeTrackPage(2);
    expect(playlistService.publicProfile).toHaveBeenLastCalledWith('profile-1', 2, 10);

    component.playTrack(track);
    expect(player.playFromQueue).toHaveBeenCalledWith(track, [track]);

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    component.openPlaylist(playlist);
    expect(navigate).toHaveBeenCalledWith(['/playlists', 'playlist-1']);
  });
});
