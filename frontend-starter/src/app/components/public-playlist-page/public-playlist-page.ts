import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PlaylistDetail, PlaylistVisibility } from '../../shared/models/playlist.model';
import { AudioTrackRowComponent } from '../../shared/components/audio-track-row/audio-track-row';
import { AuthService } from '../../shared/services/auth.service';
import { NavigationHistoryService } from '../../shared/services/navigation-history.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';

@Component({
  imports: [ReactiveFormsModule, AudioTrackRowComponent],
  templateUrl: './public-playlist-page.html',
  styleUrl: './public-playlist-page.css',
})
export class PublicPlaylistPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly playlistService = inject(PlaylistService);
  readonly auth = inject(AuthService);
  readonly history = inject(NavigationHistoryService);
  readonly player = inject(PlayerService);

  readonly playlist = signal<PlaylistDetail | null>(null);
  readonly myPlaylists = signal<Playlist[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly status = signal('');
  readonly creatingPlaylist = signal(false);
  readonly selectedTrack = signal<AudioTrack | null>(null);
  readonly playlistName = new FormControl('', { nonNullable: true });
  readonly playlistVisibility = new FormControl<PlaylistVisibility>('private', {
    nonNullable: true,
  });

  private playlistId = '';
  private requestId = 0;

  constructor() {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        this.playlistId = id;
        this.loadPlaylist();
      });

    this.loadMyPlaylists();
  }

  loadPlaylist(): void {
    if (!this.playlistId) return;
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    this.playlistService.detail(this.playlistId).subscribe({
      next: (playlist) => {
        if (requestId !== this.requestId) return;
        this.playlist.set(playlist);
        this.loading.set(false);
      },
      error: (error) => {
        if (requestId !== this.requestId) return;
        console.error('[PublicPlaylistPage] Chargement de la playlist impossible', error);
        this.error.set('Cette playlist est introuvable ou n’est plus accessible.');
        this.loading.set(false);
      },
    });
  }

  loadMyPlaylists(): void {
    this.playlistService.listMine().subscribe({
      next: (playlists) => this.myPlaylists.set(playlists),
      error: (error) => {
        console.error('[PublicPlaylistPage] Chargement de vos playlists impossible', error);
        this.error.set('Impossible de charger vos playlists personnelles.');
      },
    });
  }

  isMine(playlist: PlaylistDetail): boolean {
    return playlist.ownerId === this.auth.currentUser()?.id;
  }

  openOwnerProfile(playlist: PlaylistDetail): void {
    if (!playlist.ownerId) return;
    void this.router.navigate(['/profiles', playlist.ownerId]);
  }

  playPlaylist(shuffle = false): void {
    const tracks = this.playlist()?.audioTracks ?? [];
    if (tracks.length) this.player.playQueue(tracks, shuffle);
  }

  playTrack(track: AudioTrack): void {
    this.player.playFromQueue(track, this.playlist()?.audioTracks ?? []);
  }

  addTrackToPlaylist(track: AudioTrack, playlistId: string): void {
    this.playlistService.addAudioTrack(playlistId, track.id).subscribe({
      next: () => this.status.set('Morceau ajouté à votre playlist.'),
      error: (error) => {
        console.error('[PublicPlaylistPage] Ajout du morceau impossible', error);
        this.error.set('Impossible d’ajouter ce morceau à votre playlist.');
      },
    });
  }

  startPlaylistFromTrack(track: AudioTrack): void {
    this.selectedTrack.set(track);
    this.playlistName.setValue('');
    this.playlistVisibility.setValue('private');
    this.creatingPlaylist.set(true);
  }

  createPlaylist(): void {
    const name = this.playlistName.value.trim();
    const track = this.selectedTrack();
    if (!name || !track) return;

    this.playlistService.create(name, this.playlistVisibility.value, track.id).subscribe({
      next: () => {
        this.creatingPlaylist.set(false);
        this.selectedTrack.set(null);
        this.status.set('Playlist créée avec le morceau.');
        this.loadMyPlaylists();
      },
      error: (error) => {
        console.error('[PublicPlaylistPage] Création de playlist impossible', error);
        this.error.set('Impossible de créer la playlist.');
      },
    });
  }

  importPlaylist(playlist: PlaylistDetail): void {
    this.playlistService.importPublic(playlist.id).subscribe({
      next: () => this.status.set('Playlist importée dans votre bibliothèque.'),
      error: (error) => {
        console.error('[PublicPlaylistPage] Import de playlist impossible', error);
        this.error.set('Impossible d’importer cette playlist.');
      },
    });
  }
}
