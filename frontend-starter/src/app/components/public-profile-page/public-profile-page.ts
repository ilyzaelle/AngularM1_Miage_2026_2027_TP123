import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { Playlist, PlaylistVisibility, PublicProfile } from '../../shared/models/playlist.model';
import { AudioTrackRowComponent } from '../../shared/components/audio-track-row/audio-track-row';
import { NavigationHistoryService } from '../../shared/services/navigation-history.service';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';

@Component({
  imports: [ReactiveFormsModule, AudioTrackRowComponent],
  templateUrl: './public-profile-page.html',
  styleUrl: './public-profile-page.css',
})
export class PublicProfilePageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly playlistService = inject(PlaylistService);
  readonly history = inject(NavigationHistoryService);
  readonly player = inject(PlayerService);

  readonly profile = signal<PublicProfile | null>(null);
  readonly myPlaylists = signal<Playlist[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly playlistError = signal('');
  readonly status = signal('');
  readonly creatingPlaylist = signal(false);
  readonly selectedTrack = signal<AudioTrack | null>(null);
  readonly playlistName = new FormControl('', { nonNullable: true });
  readonly playlistVisibility = new FormControl<PlaylistVisibility>('private', {
    nonNullable: true,
  });

  private profileId = '';
  private requestId = 0;

  constructor() {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((id) => {
        this.profileId = id;
        this.loadProfile(1);
      });

    this.loadMyPlaylists();
  }

  loadProfile(page: number): void {
    if (!this.profileId) return;
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.error.set('');
    this.playlistService.publicProfile(this.profileId, page, 10).subscribe({
      next: (profile) => {
        if (requestId !== this.requestId) return;
        this.profile.set(profile);
        this.loading.set(false);
      },
      error: (error) => {
        if (requestId !== this.requestId) return;
        console.error('[PublicProfilePage] Chargement du profil impossible', error);
        this.error.set('Ce profil public est introuvable ou n’est plus accessible.');
        this.loading.set(false);
      },
    });
  }

  loadMyPlaylists(): void {
    this.playlistService.listMine().subscribe({
      next: (playlists) => this.myPlaylists.set(playlists),
      error: (error) => {
        console.error('[PublicProfilePage] Chargement de vos playlists impossible', error);
        this.playlistError.set('Impossible de charger vos playlists.');
      },
    });
  }

  openPlaylist(playlist: Playlist): void {
    void this.router.navigate(['/playlists', playlist.id]);
  }

  playTrack(track: AudioTrack): void {
    this.player.playFromQueue(track, this.profile()?.audioTracks.items ?? []);
  }

  addTrackToPlaylist(track: AudioTrack, playlistId: string): void {
    this.playlistService.addAudioTrack(playlistId, track.id).subscribe({
      next: () => this.status.set('Morceau ajouté à la playlist.'),
      error: (error) => {
        console.error('[PublicProfilePage] Ajout à la playlist impossible', error);
        this.playlistError.set('Impossible d’ajouter ce morceau à la playlist.');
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
        console.error('[PublicProfilePage] Création de playlist impossible', error);
        this.playlistError.set('Impossible de créer la playlist.');
      },
    });
  }

  changeTrackPage(page: number): void {
    if (page < 1 || page > (this.profile()?.audioTracks.pages ?? 1)) return;
    this.loadProfile(page);
  }
}
