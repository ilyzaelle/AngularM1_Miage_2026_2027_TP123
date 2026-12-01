import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PublicProfileSearchResult } from '../../shared/models/playlist.model';
import { AudioTrackRowComponent } from '../../shared/components/audio-track-row/audio-track-row';
import { AudioTrackService } from '../../shared/services/audio-track.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';

interface SearchRouteState {
  query: string;
  profilesPage: number;
  playlistsPage: number;
  tracksPage: number;
}

function routePage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

@Component({
  imports: [AudioTrackRowComponent],
  templateUrl: './search-results-page.html',
  styleUrl: './search-results-page.css',
})
export class SearchResultsPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly playlistService = inject(PlaylistService);
  private readonly audioTrackService = inject(AudioTrackService);
  readonly player = inject(PlayerService);

  readonly query = signal('');
  readonly profiles = signal<PublicProfileSearchResult[]>([]);
  readonly playlists = signal<Playlist[]>([]);
  readonly myPlaylists = signal<Playlist[]>([]);
  readonly tracks = signal<AudioTrack[]>([]);
  readonly errors = signal({ profiles: '', playlists: '', tracks: '' });
  readonly profilesLoading = signal(false);
  readonly playlistsLoading = signal(false);
  readonly tracksLoading = signal(false);
  readonly profilePage = signal(1);
  readonly playlistPage = signal(1);
  readonly trackPage = signal(1);
  readonly profilePageCount = signal(1);
  readonly playlistPageCount = signal(1);
  readonly trackPageCount = signal(1);
  readonly profileTotal = signal(0);
  readonly playlistTotal = signal(0);
  readonly trackTotal = signal(0);
  readonly playNextLabel = computed(() =>
    this.player.currentAudioTrack() &&
    (this.player.isPlaying() || this.player.isTransitioning())
      ? 'Lire ensuite'
      : 'Lire maintenant',
  );
  readonly queueLoading = signal(false);
  readonly queueError = signal('');
  readonly playlistActionError = signal('');
  readonly playlistActionSuccess = signal('');
  readonly creatingPlaylistTrack = signal<AudioTrack | null>(null);
  readonly newPlaylistName = signal('');

  private queryVersion = 0;
  private profileRequestId = 0;
  private playlistRequestId = 0;
  private trackRequestId = 0;
  private queueRequestId = 0;

  constructor() {
    this.loadMyPlaylists();

    this.route.queryParamMap
      .pipe(
        map(
          (params): SearchRouteState => ({
            query: params.get('q')?.trim() ?? '',
            profilesPage: routePage(params.get('profilesPage')),
            playlistsPage: routePage(params.get('playlistsPage')),
            tracksPage: routePage(params.get('tracksPage')),
          }),
        ),
        distinctUntilChanged(
          (previous, current) =>
            previous.query === current.query &&
            previous.profilesPage === current.profilesPage &&
            previous.playlistsPage === current.playlistsPage &&
            previous.tracksPage === current.tracksPage,
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => this.applyRouteState(state));
  }

  loadProfilesPage(page: number): void {
    if (!this.query() || page < 1 || page > this.profilePageCount()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { profilesPage: page },
      queryParamsHandling: 'merge',
    });
  }

  loadPlaylistsPage(page: number): void {
    if (!this.query() || page < 1 || page > this.playlistPageCount()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { playlistsPage: page },
      queryParamsHandling: 'merge',
    });
  }

  loadTracksPage(page: number): void {
    if (!this.query() || page < 1 || page > this.trackPageCount()) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tracksPage: page },
      queryParamsHandling: 'merge',
    });
  }

  openProfile(profile: PublicProfileSearchResult): void {
    void this.router.navigate(['/profiles', profile.id]);
  }

  openPlaylist(playlist: Playlist): void {
    void this.router.navigate(['/playlists', playlist.id]);
  }

  playTrack(track: AudioTrack): void {
    const query = this.query();
    const queryVersion = this.queryVersion;
    const requestId = ++this.queueRequestId;
    this.queueLoading.set(true);
    this.queueError.set('');
    this.audioTrackService.discoverAll(query).subscribe({
      next: (tracks) => {
        if (queryVersion !== this.queryVersion || requestId !== this.queueRequestId) return;
        this.queueLoading.set(false);
        if (!tracks.some((candidate) => candidate.id === track.id)) {
          this.queueError.set('Ce morceau ne figure plus dans les résultats de recherche.');
          return;
        }
        this.player.playFromQueue(track, tracks);
      },
      error: (error) => {
        if (queryVersion !== this.queryVersion || requestId !== this.queueRequestId) return;
        console.error('[SearchResultsPage] Chargement de la file de recherche impossible', error);
        this.queueLoading.set(false);
        this.queueError.set('Impossible de préparer la file complète des résultats.');
      },
    });
  }

  playNextTrack(track: AudioTrack): void {
    this.player.playNext(track);
  }

  addTrackToQueue(track: AudioTrack): void {
    this.player.enqueue(track);
  }

  addTrackToPlaylist(track: AudioTrack, playlistId: string): void {
    this.playlistActionError.set('');
    this.playlistActionSuccess.set('');
    this.playlistService.addAudioTrack(playlistId, track.id).subscribe({
      next: () => {
        this.playlistActionSuccess.set(`« ${track.title} » ajouté à la playlist.`);
        this.loadMyPlaylists();
      },
      error: (error) => {
        console.error('[SearchResultsPage] Ajout à la playlist impossible', error);
        this.playlistActionError.set('Impossible d’ajouter ce morceau à la playlist.');
      },
    });
  }

  startPlaylistCreation(track: AudioTrack): void {
    this.playlistActionError.set('');
    this.newPlaylistName.set('');
    this.creatingPlaylistTrack.set(track);
  }

  cancelPlaylistCreation(): void {
    this.creatingPlaylistTrack.set(null);
    this.newPlaylistName.set('');
  }

  createPlaylistWithTrack(): void {
    const name = this.newPlaylistName().trim();
    const track = this.creatingPlaylistTrack();
    if (!name || !track) {
      this.playlistActionError.set('Donnez un nom à la playlist.');
      return;
    }

    this.playlistActionError.set('');
    this.playlistService.create(name, 'private', track.id).subscribe({
      next: (playlist) => {
        this.myPlaylists.update((playlists) => [...playlists, playlist]);
        this.playlistActionSuccess.set(`Playlist créée et « ${track.title} » ajouté.`);
        this.cancelPlaylistCreation();
      },
      error: (error) => {
        console.error('[SearchResultsPage] Création de playlist impossible', error);
        this.playlistActionError.set('Impossible de créer cette playlist.');
      },
    });
  }

  private loadMyPlaylists(): void {
    this.playlistService.listMine().subscribe({
      next: (playlists) => this.myPlaylists.set(playlists),
      error: (error) => {
        console.error('[SearchResultsPage] Chargement des playlists impossible', error);
        this.playlistActionError.set('Impossible de charger vos playlists.');
      },
    });
  }

  private applyRouteState(state: SearchRouteState): void {
    const queryChanged = state.query !== this.query();
    const profilesPageChanged = state.profilesPage !== this.profilePage();
    const playlistsPageChanged = state.playlistsPage !== this.playlistPage();
    const tracksPageChanged = state.tracksPage !== this.trackPage();

    this.query.set(state.query);
    this.profilePage.set(state.profilesPage);
    this.playlistPage.set(state.playlistsPage);
    this.trackPage.set(state.tracksPage);

    if (queryChanged) {
      this.queryVersion += 1;
      this.queueRequestId += 1;
      this.queueLoading.set(false);
      this.queueError.set('');
      this.profiles.set([]);
      this.playlists.set([]);
      this.tracks.set([]);
      this.errors.set({ profiles: '', playlists: '', tracks: '' });
      this.profilePageCount.set(1);
      this.playlistPageCount.set(1);
      this.trackPageCount.set(1);
      this.profileTotal.set(0);
      this.playlistTotal.set(0);
      this.trackTotal.set(0);
    }

    if (!state.query) {
      this.profilesLoading.set(false);
      this.playlistsLoading.set(false);
      this.tracksLoading.set(false);
      return;
    }

    if (queryChanged || profilesPageChanged) {
      this.fetchProfilesPage(state.profilesPage);
    }
    if (queryChanged || playlistsPageChanged) {
      this.fetchPlaylistsPage(state.playlistsPage);
    }
    if (queryChanged || tracksPageChanged) {
      this.fetchTracksPage(state.tracksPage);
    }
  }

  private fetchProfilesPage(page: number): void {
    const queryVersion = this.queryVersion;
    const requestId = ++this.profileRequestId;
    this.profilesLoading.set(true);
    this.errors.update((current) => ({ ...current, profiles: '' }));
    this.playlistService.searchProfiles(this.query(), page, 10).subscribe({
      next: (response) => {
        if (queryVersion !== this.queryVersion || requestId !== this.profileRequestId) return;
        this.profiles.set(response.items);
        this.profilePage.set(response.page);
        this.profilePageCount.set(Math.max(response.pages, 1));
        this.profileTotal.set(response.total);
        this.profilesLoading.set(false);
      },
      error: (error) => {
        if (queryVersion !== this.queryVersion || requestId !== this.profileRequestId) return;
        console.error('[SearchResultsPage] Recherche de profils impossible', error);
        this.errors.update((current) => ({
          ...current,
          profiles: 'Impossible de charger les profils.',
        }));
        this.profilesLoading.set(false);
      },
    });
  }

  private fetchPlaylistsPage(page: number): void {
    const queryVersion = this.queryVersion;
    const requestId = ++this.playlistRequestId;
    this.playlistsLoading.set(true);
    this.errors.update((current) => ({ ...current, playlists: '' }));
    this.playlistService.discover(this.query(), page, 10).subscribe({
      next: (response) => {
        if (queryVersion !== this.queryVersion || requestId !== this.playlistRequestId) return;
        this.playlists.set(response.items);
        this.playlistPage.set(response.page);
        this.playlistPageCount.set(Math.max(response.pages, 1));
        this.playlistTotal.set(response.total);
        this.playlistsLoading.set(false);
      },
      error: (error) => {
        if (queryVersion !== this.queryVersion || requestId !== this.playlistRequestId) return;
        console.error('[SearchResultsPage] Recherche de playlists impossible', error);
        this.errors.update((current) => ({
          ...current,
          playlists: 'Impossible de charger les playlists.',
        }));
        this.playlistsLoading.set(false);
      },
    });
  }

  private fetchTracksPage(page: number): void {
    const queryVersion = this.queryVersion;
    const requestId = ++this.trackRequestId;
    this.tracksLoading.set(true);
    this.errors.update((current) => ({ ...current, tracks: '' }));
    this.audioTrackService.discover(this.query(), page, 10).subscribe({
      next: (response) => {
        if (queryVersion !== this.queryVersion || requestId !== this.trackRequestId) return;
        this.tracks.set(
          response.items.filter(
            (track, index, tracks) =>
              tracks.findIndex((candidate) => candidate.id === track.id) === index,
          ),
        );
        this.trackPage.set(response.page);
        this.trackPageCount.set(Math.max(response.pages, 1));
        this.trackTotal.set(response.total);
        this.tracksLoading.set(false);
      },
      error: (error) => {
        if (queryVersion !== this.queryVersion || requestId !== this.trackRequestId) return;
        console.error('[SearchResultsPage] Recherche de morceaux impossible', error);
        this.errors.update((current) => ({
          ...current,
          tracks: 'Impossible de charger les morceaux.',
        }));
        this.tracksLoading.set(false);
      },
    });
  }
}
