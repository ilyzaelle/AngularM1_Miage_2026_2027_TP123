import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PublicProfileSearchResult } from '../../shared/models/playlist.model';
import { AudioTrackService } from '../../shared/services/audio-track.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { SearchResultsPageComponent } from './search-results-page';

describe('SearchResultsPageComponent', () => {
  let fixture: ComponentFixture<SearchResultsPageComponent>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let playlistService: {
    searchProfiles: ReturnType<typeof vi.fn>;
    discover: ReturnType<typeof vi.fn>;
    listMine: ReturnType<typeof vi.fn>;
    addAudioTrack: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  let audioTrackService: {
    discover: ReturnType<typeof vi.fn>;
    discoverAll: ReturnType<typeof vi.fn>;
  };
  let player: {
    currentAudioTrack: ReturnType<typeof signal<AudioTrack | null>>;
    isPlaying: ReturnType<typeof signal<boolean>>;
    isTransitioning: ReturnType<typeof signal<boolean>>;
    playFromQueue: ReturnType<typeof vi.fn>;
    playNext: ReturnType<typeof vi.fn>;
    enqueue: ReturnType<typeof vi.fn>;
  };

  const profile: PublicProfileSearchResult = {
    id: 'profile-1',
    name: 'Guitarist',
    createdAt: '2024-01-01T00:00:00.000Z',
  };
  const playlist: Playlist = {
    id: 'playlist-1',
    ownerId: 'owner-1',
    ownerName: 'Guitarist',
    name: 'Practice Set',
    visibility: 'public',
    audioTrackIds: ['track-1'],
    audioTrackCount: 1,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };
  const track: AudioTrack = {
    id: 'track-1',
    title: 'Guitar Study',
    originalName: 'study.mp3',
    mimeType: 'audio/mpeg',
    size: 1024,
    createdAt: '2024-01-01T00:00:00.000Z',
  };
  const page = <T>(items: T[]) => ({
    items,
    page: 1,
    limit: 10,
    total: items.length,
    pages: 1,
  });

  beforeEach(async () => {
    queryParams = new BehaviorSubject(convertToParamMap({ q: 'guitar' }));
    playlistService = {
      searchProfiles: vi.fn().mockReturnValue(of(page([profile]))),
      discover: vi.fn().mockReturnValue(of(page([playlist]))),
      listMine: vi.fn().mockReturnValue(of([playlist])),
      addAudioTrack: vi.fn().mockReturnValue(of(playlist)),
      create: vi.fn().mockReturnValue(of(playlist)),
    };
    audioTrackService = {
      discover: vi.fn().mockReturnValue(of(page([track, { ...track }]))),
      discoverAll: vi.fn().mockReturnValue(of([track])),
    };
    player = {
      currentAudioTrack: signal<AudioTrack | null>(null),
      isPlaying: signal(false),
      isTransitioning: signal(false),
      playFromQueue: vi.fn(),
      playNext: vi.fn(),
      enqueue: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [SearchResultsPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: queryParams.asObservable() },
        },
        { provide: PlaylistService, useValue: playlistService },
        { provide: AudioTrackService, useValue: audioTrackService },
        { provide: PlayerService, useValue: player },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SearchResultsPageComponent);
    fixture.detectChanges();
  });

  it('loads and groups profile, playlist, and track results in order', () => {
    expect(playlistService.searchProfiles).toHaveBeenCalledWith('guitar', 1, 10);
    expect(playlistService.discover).toHaveBeenCalledWith('guitar', 1, 10);
    expect(audioTrackService.discover).toHaveBeenCalledWith('guitar', 1, 10);

    const headings = fixture.nativeElement.querySelectorAll(
      '.result-section h2',
    ) as NodeListOf<HTMLHeadingElement>;
    expect(Array.from(headings).map((heading) => heading.textContent?.trim())).toEqual([
      'Profils',
      'Playlists',
      'Morceaux',
    ]);
    expect(fixture.nativeElement.textContent).toContain('Guitarist');
    expect(fixture.nativeElement.textContent).toContain('Practice Set');
    expect(fixture.nativeElement.textContent).toContain('Guitar Study');
    expect(
      fixture.nativeElement.querySelectorAll('app-audio-track-row'),
    ).toHaveLength(1);
  });

  it('opens the selected profile or playlist and plays tracks in the result queue', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const component = fixture.componentInstance;

    component.openProfile(profile);
    expect(navigate).toHaveBeenLastCalledWith(['/profiles', 'profile-1']);

    component.openPlaylist(playlist);
    expect(navigate).toHaveBeenLastCalledWith(['/playlists', 'playlist-1']);

    component.playTrack(track);
    expect(audioTrackService.discoverAll).toHaveBeenCalledWith('guitar');
    expect(player.playFromQueue).toHaveBeenCalledWith(track, [track]);
  });

  it('builds the playback queue from all search pages, not only the visible page', () => {
    const secondTrack: AudioTrack = {
      ...track,
      id: 'track-2',
      title: 'Second Study',
    };
    audioTrackService.discover.mockReturnValue(
      of({ ...page([secondTrack]), page: 2, total: 11, pages: 2 }),
    );
    audioTrackService.discoverAll.mockReturnValue(of([track, secondTrack]));
    queryParams.next(
      convertToParamMap({ q: 'guitar', tracksPage: '2' }),
    );
    const component = fixture.componentInstance;
    expect(component.tracks()).toEqual([secondTrack]);

    component.playTrack(secondTrack);

    expect(player.playFromQueue).toHaveBeenCalledWith(secondTrack, [
      track,
      secondTrack,
    ]);
  });

  it('loads personal playlists and exposes play-next, enqueue, and playlist actions', () => {
    const component = fixture.componentInstance;
    expect(playlistService.listMine).toHaveBeenCalledOnce();
    expect(component.myPlaylists()).toEqual([playlist]);

    const menuButton = fixture.nativeElement.querySelector(
      '[aria-label="Options pour Guitar Study"]',
    ) as HTMLButtonElement;
    menuButton.click();
    fixture.detectChanges();

    const actions = Array.from(
      fixture.nativeElement.querySelectorAll('.context-menu .menu-item'),
    ) as HTMLButtonElement[];
    expect(actions.map((button) => button.textContent?.trim())).toEqual([
      'Lire maintenant',
      'Ajouter à la file',
      'Ajouter à une playlist',
    ]);

    actions[0].click();
    expect(player.playNext).toHaveBeenCalledWith(track);

    menuButton.click();
    fixture.detectChanges();
    const queueAction = fixture.nativeElement.querySelectorAll(
      '.context-menu .menu-item',
    )[1] as HTMLButtonElement;
    queueAction.click();
    expect(player.enqueue).toHaveBeenCalledWith(track);

    menuButton.click();
    fixture.detectChanges();
    const playlistAction = fixture.nativeElement.querySelectorAll(
      '.context-menu .menu-item',
    )[2] as HTMLButtonElement;
    playlistAction.click();
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('.playlist-submenu .menu-item')
      .click();

    expect(playlistService.addAudioTrack).toHaveBeenCalledWith('playlist-1', 'track-1');
  });

  it('creates a playlist from a search result and adds the selected track', () => {
    const menuButton = fixture.nativeElement.querySelector(
      '[aria-label="Options pour Guitar Study"]',
    ) as HTMLButtonElement;
    menuButton.click();
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('.context-menu .menu-item')[2].click();
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('.playlist-submenu button:last-child')
      .click();
    fixture.detectChanges();

    const nameInput = fixture.nativeElement.querySelector(
      '.playlist-dialog input',
    ) as HTMLInputElement;
    nameInput.value = 'Search picks';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('.playlist-dialog')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(playlistService.create).toHaveBeenCalledWith(
      'Search picks',
      'private',
      'track-1',
    );
    expect(fixture.nativeElement.textContent).toContain(
      'Playlist créée et « Guitar Study » ajouté.',
    );
  });

  it('labels the search menu action to play next while a track is playing', () => {
    player.currentAudioTrack.set(track);
    player.isPlaying.set(true);
    fixture.detectChanges();

    fixture.nativeElement
      .querySelector('[aria-label="Options pour Guitar Study"]')
      .click();
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('.context-menu .menu-item').textContent,
    ).toContain('Lire ensuite');
  });

  it('paginates profiles independently of playlists and tracks', () => {
    playlistService.searchProfiles.mockImplementation(
      (_query: string, pageNumber: number) =>
        of({ ...page([profile]), page: pageNumber, total: 25, pages: 3 }),
    );
    queryParams.next(convertToParamMap({ q: 'guitar-again' }));
    const component = fixture.componentInstance;
    const playlistCalls = playlistService.discover.mock.calls.length;
    const trackCalls = audioTrackService.discover.mock.calls.length;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.loadProfilesPage(2);
    queryParams.next(
      convertToParamMap({ q: 'guitar-again', profilesPage: '2' }),
    );

    expect(navigate).toHaveBeenCalledWith([], {
      relativeTo: TestBed.inject(ActivatedRoute),
      queryParams: { profilesPage: 2 },
      queryParamsHandling: 'merge',
    });
    expect(playlistService.searchProfiles).toHaveBeenLastCalledWith('guitar-again', 2, 10);
    expect(playlistService.discover).toHaveBeenCalledTimes(playlistCalls);
    expect(audioTrackService.discover).toHaveBeenCalledTimes(trackCalls);
    expect(component.profilePage()).toBe(2);
    expect(component.profilePageCount()).toBe(3);
    expect(component.profileTotal()).toBe(25);
  });

  it('paginates playlists and tracks independently', () => {
    playlistService.discover.mockImplementation(
      (_query: string, pageNumber: number) =>
        of({ ...page([playlist]), page: pageNumber, total: 25, pages: 3 }),
    );
    audioTrackService.discover.mockImplementation(
      (_query: string, pageNumber: number) =>
        of({ ...page([track]), page: pageNumber, total: 25, pages: 3 }),
    );
    queryParams.next(convertToParamMap({ q: 'guitar-again' }));
    const component = fixture.componentInstance;
    const profileCalls = playlistService.searchProfiles.mock.calls.length;
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.loadPlaylistsPage(2);
    component.loadTracksPage(2);
    queryParams.next(
      convertToParamMap({
        q: 'guitar-again',
        playlistsPage: '2',
        tracksPage: '2',
      }),
    );

    expect(navigate).toHaveBeenCalledTimes(2);
    expect(playlistService.discover).toHaveBeenLastCalledWith('guitar-again', 2, 10);
    expect(audioTrackService.discover).toHaveBeenLastCalledWith('guitar-again', 2, 10);
    expect(playlistService.searchProfiles).toHaveBeenCalledTimes(profileCalls);
    expect(component.playlistPage()).toBe(2);
    expect(component.trackPage()).toBe(2);
  });
});
