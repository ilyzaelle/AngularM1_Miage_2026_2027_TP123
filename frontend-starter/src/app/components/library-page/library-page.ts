import { HttpEventType } from '@angular/common/http';
import { Component, HostListener, inject, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { Playlist, PlaylistVisibility } from '../../shared/models/playlist.model';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { AudioTrackRowComponent } from '../../shared/components/audio-track-row/audio-track-row';
import { PageHeadingComponent } from '../../shared/components/page-heading/page-heading';
import { PlayerService } from '../../shared/services/player.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { AudioTrackService } from '../../shared/services/audio-track.service';

@Component({
  imports: [
    FormsModule,
    ReactiveFormsModule,
    AudioTrackRowComponent,
    PageHeadingComponent,
  ],
  templateUrl: './library-page.html',
  styleUrl: './library-page.css',
})
export class LibraryPageComponent {
  private readonly service = inject(AudioTrackService);
  private readonly playlistService = inject(PlaylistService);
  readonly player = inject(PlayerService);
  private playQueueRequestId = 0;
  private loadRequestId = 0;

  readonly audioTracks = signal<AudioTrack[]>([]);
  readonly discoveryAudioTracks = signal<AudioTrack[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly discoveryPage = signal(1);
  readonly discoveryPages = signal(1);
  readonly loading = signal(false);
  readonly discoveryLoading = signal(false);
  readonly queueLoading = signal(false);
  readonly discoveryError = signal('');
  readonly playlists = signal<Playlist[]>([]);
  readonly createPlaylistAudioTrack = signal<AudioTrack | null>(null);
  readonly playlistError = signal('');
  readonly playlistSuccess = signal('');
  readonly uploading = signal(false);
  readonly uploadProgress = signal(0);
  readonly error = signal('');
  readonly success = signal('');
  readonly deletingId = signal<string | null>(null);
  readonly title = new FormControl('', { nonNullable: true });
  readonly newPlaylistName = new FormControl('', { nonNullable: true });
  readonly newPlaylistVisibility = new FormControl<PlaylistVisibility>(
    'private',
    { nonNullable: true },
  );
  file?: File;

  constructor() {
    this.load();
    this.loadDiscovery();
    this.loadPlaylists();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.player.isFullscreen()) {
      this.player.closeFullscreen();
    }
  }

  choose(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0];
    console.debug('[LibraryPage] Fichier sélectionné', this.file?.name);
    this.error.set('');
  }

  load(): void {
    const requestId = ++this.loadRequestId;
    this.loading.set(true);
    this.error.set('');
    this.success.set('');

    this.service.list(this.page()).subscribe({
      next: (response) => {
        if (requestId !== this.loadRequestId) return;
        console.debug('[LibraryPage] Pistes chargées', response.items.length);
        this.audioTracks.set(response.items);
        this.player.setPlaylist(response.items);
        this.pages.set(response.pages);
        this.loading.set(false);
      },
      error: (error) => {
        if (requestId !== this.loadRequestId) return;
        console.error('[LibraryPage] Chargement impossible', error);
        this.error.set('Impossible de charger la bibliothèque audio.');
        this.loading.set(false);
      },
    });
  }

  go(page: number): void {
    if (page < 1 || page > this.pages()) return;
    this.page.set(page);
    this.load();
  }

  loadDiscovery(page = this.discoveryPage()): void {
    this.discoveryLoading.set(true);
    this.discoveryError.set('');

    this.service.discover('', page).subscribe({
      next: (response) => {
        this.discoveryAudioTracks.set(response.items);
        this.discoveryPage.set(response.page);
        this.discoveryPages.set(response.pages);
        this.discoveryLoading.set(false);
      },
      error: (error) => {
        console.error('[LibraryPage] Découverte impossible', error);
        this.discoveryError.set('Impossible de charger les pistes publiques.');
        this.discoveryLoading.set(false);
      },
    });
  }

  goDiscovery(page: number): void {
    if (page < 1 || page > this.discoveryPages()) return;
    this.discoveryPage.set(page);
    this.loadDiscovery(page);
  }

  loadPlaylists(): void {
    this.playlistService.listMine().subscribe({
      next: (playlists) => this.playlists.set(playlists),
      error: (error) => {
        console.error('[LibraryPage] Playlists personnelles impossibles à charger', error);
        this.playlistError.set('Impossible de charger vos playlists.');
      },
    });
  }

  addToPlaylist(track: AudioTrack, playlistId: string): void {
    this.playlistService.addAudioTrack(playlistId, track.id).subscribe({
      next: () => {
        this.playlistSuccess.set(`« ${track.title} » ajouté à la playlist.`);
      },
      error: (error) => {
        console.error('[LibraryPage] Ajout à la playlist impossible', error);
        this.playlistError.set('Impossible d’ajouter ce morceau à la playlist.');
      },
    });
  }

  startPlaylistFromAudioTrack(track: AudioTrack): void {
    this.createPlaylistAudioTrack.set(track);
    this.newPlaylistName.setValue('');
    this.newPlaylistVisibility.setValue('private');
    this.playlistError.set('');
  }

  cancelPlaylistCreation(): void {
    this.createPlaylistAudioTrack.set(null);
    this.newPlaylistName.setValue('');
    this.playlistError.set('');
  }

  createPlaylistWithAudioTrack(): void {
    const name = this.newPlaylistName.value.trim();
    if (!name) {
      this.playlistError.set('Donnez un nom à la playlist.');
      return;
    }

    const track = this.createPlaylistAudioTrack();
    this.playlistService
      .create(name, this.newPlaylistVisibility.value, track?.id)
      .subscribe({
        next: () => {
          this.playlistSuccess.set(
            track
              ? `Playlist créée et « ${track.title} » ajouté.`
              : 'Playlist créée.',
          );
          this.createPlaylistAudioTrack.set(null);
          this.newPlaylistName.setValue('');
          this.loadPlaylists();
        },
        error: (error) => {
          console.error('[LibraryPage] Création de playlist impossible', error);
          this.playlistError.set('Impossible de créer cette playlist.');
        },
      });
  }

  upload(fileInput?: HTMLInputElement): void {
    if (!this.file) {
      this.error.set('Choisissez d’abord un fichier audio.');
      return;
    }

    if (this.uploading()) return;

    const cleanTitle = (this.title.value || this.file.name).trim();
    this.error.set('');
    this.success.set('');
    this.uploading.set(true);
    this.uploadProgress.set(0);

    this.service.upload(this.file, cleanTitle).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          const percent = Math.round((event.loaded / event.total) * 100);
          this.uploadProgress.set(percent);
          return;
        }

        if (event.type === HttpEventType.Response && event.body) {
          const track = event.body;
          console.debug('[LibraryPage] Piste envoyée', track.id);
          this.title.setValue('');
          this.file = undefined;
          if (fileInput) fileInput.value = '';
          this.uploadProgress.set(100);
          this.uploading.set(false);
          this.page.set(1);
          this.load();
          this.loadDiscovery(1);
          this.success.set(
            track.reusedExisting
              ? 'Cette piste était déjà présente : la source existante a été ajoutée à votre bibliothèque.'
              : 'Piste envoyée avec succès.',
          );
        }
      },
      error: (error) => {
        console.error('[LibraryPage] Envoi impossible', error);
        this.error.set('L’envoi du fichier a échoué. Vérifiez le fichier et réessayez.');
        this.uploading.set(false);
        this.uploadProgress.set(0);
      },
    });
  }

  play(track: AudioTrack): void {
    this.preparePlaybackQueue(track, this.service.listAll(), 'bibliothèque');
  }

  playDiscovery(track: AudioTrack): void {
    this.preparePlaybackQueue(track, this.service.discoverAll(), 'découverte');
  }

  private preparePlaybackQueue(
    track: AudioTrack,
    tracks: Observable<AudioTrack[]>,
    source: string,
  ): void {
    const requestId = ++this.playQueueRequestId;
    this.queueLoading.set(true);
    this.error.set('');
    tracks.subscribe({
      next: (allTracks) => {
        if (requestId !== this.playQueueRequestId) return;
        this.queueLoading.set(false);
        if (!allTracks.some((candidate) => candidate.id === track.id)) {
          this.error.set('Le morceau sélectionné ne figure plus dans la liste.');
          return;
        }
        this.player.setPlaylist(allTracks, true);
        this.player.play(track);
      },
      error: (error) => {
        if (requestId !== this.playQueueRequestId) return;
        console.error(`[LibraryPage] Préparation de la file (${source}) impossible`, error);
        this.queueLoading.set(false);
        this.error.set('Impossible de préparer la file complète des morceaux.');
      },
    });
  }

  togglePlayback(): void {
    this.player.togglePlayback();
  }

  previousAudioTrack(): void {
    this.player.previousAudioTrack();
  }

  nextAudioTrack(): void {
    this.player.nextAudioTrack();
  }

  toggleShuffle(): void {
    this.player.toggleShuffle();
  }

  toggleLoop(): void {
    this.player.toggleLoop();
  }

  toggleFullscreen(): void {
    this.player.toggleFullscreen();
  }

  closeFullscreen(): void {
    this.player.closeFullscreen();
  }

  onTimeUpdate(): void {}

  onLoadedMetadata(): void {}

  onVolumeChange(value: number): void {
    this.player.setVolume(value);
  }

  onSeek(value: number): void {
    this.player.seek(value);
  }

  sliderPercent(value: number, max: number): number {
    return this.player.sliderPercent(value, max);
  }

  formatTime(value: number): string {
    return this.player.formatTime(value);
  }

  onEnded(): void {
    this.player.onEnded();
  }

  saveTrackTitle(event: { track: AudioTrack; title: string }): void {
    const title = event.title.trim();
    if (!title || title === event.track.title) return;

    this.service.update(event.track.id, title).subscribe({
      next: () => {
        const current = this.player.currentAudioTrack();
        if (current?.id === event.track.id) {
          this.player.currentAudioTrack.set({ ...current, title });
        }
        console.debug('[LibraryPage] Titre mis à jour', event.track.id);
        this.load();
        this.loadDiscovery();
        this.success.set('Titre mis à jour.');
      },
      error: (error) => {
        console.error('[LibraryPage] Renommage impossible', error);
        this.error.set(error.error?.message ?? 'Impossible de renommer cette piste.');
      },
    });
  }

  stopPropagation(event: Event): void {
    event.stopPropagation();
  }

  deleteAudioTrack(id: string): void {
    if (this.deletingId() === id) return;
    const confirmed = window.confirm('Voulez-vous vraiment supprimer cette piste ?');
    if (!confirmed) return;

    this.deletingId.set(id);
    this.error.set('');
    this.success.set('');

    this.service.delete(id).subscribe({
      next: () => {
        console.debug('[LibraryPage] Piste supprimée', id);
        this.deletingId.set(null);
        this.load();
        this.loadDiscovery();
        this.success.set('Piste supprimée avec succès.');
      },
      error: (error) => {
        console.error('[LibraryPage] Suppression impossible', error);
        this.error.set(error.error?.message ?? 'Impossible de supprimer cette piste.');
        this.deletingId.set(null);
      },
    });
  }
}
