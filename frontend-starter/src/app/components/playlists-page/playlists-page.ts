import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../shared/services/auth.service';
import { PlaylistService } from '../../shared/services/playlist.service';
import { PlayerService } from '../../shared/services/player.service';
import {
  Playlist,
  PlaylistDetail,
  PlaylistVisibility,
  PublicProfile,
  PublicProfileSearchResult,
} from '../../shared/models/playlist.model';
import { AudioTrack } from '../../shared/models/audio-track.model';
import { AudioTrackRowComponent } from '../../shared/components/audio-track-row/audio-track-row';
import { PageHeadingComponent } from '../../shared/components/page-heading/page-heading';

@Component({
  imports: [
    DatePipe,
    FormsModule,
    ReactiveFormsModule,
    AudioTrackRowComponent,
    PageHeadingComponent,
  ],
  templateUrl: './playlists-page.html',
  styleUrl: './playlists-page.css',
})
export class PlaylistsPageComponent {
  readonly auth = inject(AuthService);
  private readonly playlistsService = inject(PlaylistService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly player = inject(PlayerService);

  readonly section = signal<'mine' | 'discover'>('mine');
  readonly myPlaylists = signal<Playlist[]>([]);
  readonly publicPlaylists = signal<Playlist[]>([]);
  readonly profiles = signal<PublicProfileSearchResult[]>([]);
  readonly selectedPlaylist = signal<PlaylistDetail | null>(null);
  readonly selectedProfile = signal<PublicProfile | null>(null);
  readonly playlistMenuId = signal<string | null>(null);
  readonly editingPlaylistId = signal<string | null>(null);
  readonly audioTrackToAdd = signal<AudioTrack | null>(null);
  readonly showCreateForm = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  readonly createName = new FormControl('', { nonNullable: true });
  readonly createVisibility = new FormControl<PlaylistVisibility>('private', {
    nonNullable: true,
  });
  readonly editName = new FormControl('', { nonNullable: true });
  readonly editVisibility = new FormControl<PlaylistVisibility>('private', {
    nonNullable: true,
  });

  constructor() {
    this.loadMine();
    this.loadDiscovery();
    this.route.queryParamMap.subscribe((params) => {
      const profileId = params.get('profile');
      const playlistId = params.get('playlist');
      if (profileId) {
        this.section.set('discover');
        this.openProfile(profileId);
      } else if (playlistId) {
        this.section.set('discover');
        this.openPlaylist(playlistId);
      }
    });
  }

  loadMine(): void {
    this.playlistsService.listMine().subscribe({
      next: (playlists) => this.myPlaylists.set(playlists),
      error: (error) => {
        console.error('[PlaylistsPage] Chargement des playlists impossible', error);
        this.error.set('Impossible de charger vos playlists.');
      },
    });
  }

  showSection(section: 'mine' | 'discover'): void {
    this.section.set(section);
    this.error.set('');
    if (section === 'discover') this.loadDiscovery();
  }

  loadDiscovery(): void {
    this.loading.set(true);
    this.error.set('');
    let completed = 0;
    const finish = () => {
      completed += 1;
      if (completed === 2) this.loading.set(false);
    };

    this.playlistsService.discover().subscribe({
      next: (response) => {
        this.publicPlaylists.set(response.items);
        finish();
      },
      error: (error) => {
        console.error('[PlaylistsPage] Recherche de playlists impossible', error);
        this.error.set('Impossible de rechercher les playlists publiques.');
        finish();
      },
    });

    this.playlistsService.searchProfiles().subscribe({
      next: (response) => {
        this.profiles.set(response.items);
        finish();
      },
      error: (error) => {
        console.error('[PlaylistsPage] Recherche de profils impossible', error);
        this.error.set('Impossible de rechercher les profils publics.');
        finish();
      },
    });
  }

  openPlaylist(id: string): void {
    this.error.set('');
    this.selectedProfile.set(null);
    this.playlistsService.detail(id).subscribe({
      next: (playlist) => this.selectedPlaylist.set(playlist),
      error: (error) => {
        console.error('[PlaylistsPage] Ouverture de playlist impossible', error);
        this.error.set('Cette playlist n’est plus accessible.');
      },
    });
  }

  closePlaylist(): void {
    this.selectedPlaylist.set(null);
    this.editingPlaylistId.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { playlist: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  openProfile(id: string): void {
    this.error.set('');
    this.selectedPlaylist.set(null);
    this.playlistsService.publicProfile(id).subscribe({
      next: (profile) => this.selectedProfile.set(profile),
      error: (error) => {
        console.error('[PlaylistsPage] Ouverture de profil impossible', error);
        this.error.set('Ce profil n’est plus public.');
      },
    });
  }

  closeProfile(): void {
    this.selectedProfile.set(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { profile: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  isMine(playlist: Playlist): boolean {
    return playlist.ownerId === this.auth.currentUser()?.id;
  }

  togglePlaylistMenu(
    playlist: Playlist,
    location: 'card' | 'detail' = 'card',
  ): void {
    const menuId = `${location}:${playlist.id}`;
    this.playlistMenuId.set(
      this.playlistMenuId() === menuId ? null : menuId,
    );
  }

  startEdit(playlist: Playlist): void {
    this.playlistMenuId.set(null);
    this.editingPlaylistId.set(playlist.id);
    this.editName.setValue(playlist.name);
    this.editVisibility.setValue(playlist.visibility);
  }

  cancelEdit(): void {
    this.editingPlaylistId.set(null);
  }

  saveEdit(playlist: Playlist): void {
    const name = this.editName.value.trim();
    if (!name) {
      this.error.set('Le nom de la playlist ne peut pas être vide.');
      return;
    }

    this.playlistsService
      .update(playlist.id, { name, visibility: this.editVisibility.value })
      .subscribe({
        next: () => {
          this.editingPlaylistId.set(null);
          this.success.set('Playlist mise à jour.');
          this.loadMine();
          if (this.selectedPlaylist()?.id === playlist.id) {
            this.openPlaylist(playlist.id);
          }
          this.loadDiscovery();
        },
        error: (error) => {
          console.error('[PlaylistsPage] Mise à jour impossible', error);
          this.error.set('Impossible de modifier cette playlist.');
        },
      });
  }

  deletePlaylist(playlist: Playlist): void {
    if (!window.confirm(`Supprimer la playlist « ${playlist.name} » ?`)) return;

    this.playlistsService.delete(playlist.id).subscribe({
      next: () => {
        this.playlistMenuId.set(null);
        if (this.selectedPlaylist()?.id === playlist.id) {
          this.selectedPlaylist.set(null);
        }
        this.success.set('Playlist supprimée. Les fichiers restent dans la bibliothèque.');
        this.loadMine();
        this.loadDiscovery();
      },
      error: (error) => {
        console.error('[PlaylistsPage] Suppression impossible', error);
        this.error.set('Impossible de supprimer cette playlist.');
      },
    });
  }

  startCreate(): void {
    this.audioTrackToAdd.set(null);
    this.createName.setValue('');
    this.createVisibility.setValue('private');
    this.error.set('');
    this.showCreateForm.set(true);
  }

  createPlaylist(): void {
    const name = this.createName.value.trim();
    if (!name) {
      this.error.set('Donnez un nom à la playlist.');
      return;
    }

    this.playlistsService
      .create(name, this.createVisibility.value)
      .subscribe({
        next: (playlist) => {
          this.showCreateForm.set(false);
          this.createName.setValue('');
          this.createVisibility.setValue('private');
          this.success.set('Playlist créée.');
          this.loadMine();
          this.openPlaylist(playlist.id);
        },
        error: (error) => {
          console.error('[PlaylistsPage] Création impossible', error);
          this.error.set('Impossible de créer cette playlist.');
        },
      });
  }

  importPlaylist(playlist: Playlist): void {
    this.playlistsService.importPublic(playlist.id).subscribe({
      next: (result) => {
        this.success.set(
          `Playlist importée avec ${result.audioTracks.length} morceau(x) copié(s).`,
        );
        this.loadMine();
        this.selectedPlaylist.set(null);
      },
      error: (error) => {
        console.error('[PlaylistsPage] Import impossible', error);
        this.error.set('Impossible d’importer cette playlist.');
      },
    });
  }

  startCreateWithAudioTrack(track: AudioTrack): void {
    this.audioTrackToAdd.set(track);
    this.createName.setValue('');
    this.createVisibility.setValue('private');
    this.error.set('');
    this.showCreateForm.set(true);
  }

  submitCreate(): void {
    if (this.audioTrackToAdd()) {
      this.createPlaylistWithAudioTrack();
    } else {
      this.createPlaylist();
    }
  }

  addAudioTrackToPlaylist(track: AudioTrack, playlistId: string): void {
    this.playlistsService.addAudioTrack(playlistId, track.id).subscribe({
      next: () => {
        this.audioTrackToAdd.set(null);
        this.success.set(`« ${track.title} » ajouté à la playlist.`);
        if (this.selectedPlaylist()?.id === playlistId) {
          this.openPlaylist(playlistId);
        }
      },
      error: (error) => {
        console.error('[PlaylistsPage] Ajout de piste impossible', error);
        this.error.set('Impossible d’ajouter ce morceau à la playlist.');
      },
    });
  }

  createPlaylistWithAudioTrack(): void {
    const name = this.createName.value.trim();
    const track = this.audioTrackToAdd();
    if (!name || !track) {
      this.error.set('Donnez un nom à la playlist.');
      return;
    }
    this.playlistsService
      .create(name, this.createVisibility.value, track.id)
      .subscribe({
        next: (playlist) => {
          this.showCreateForm.set(false);
          this.audioTrackToAdd.set(null);
          this.createName.setValue('');
          this.createVisibility.setValue('private');
          this.success.set('Playlist créée et morceau ajouté.');
          this.loadMine();
          this.openPlaylist(playlist.id);
        },
        error: (error) => {
          console.error('[PlaylistsPage] Création avec morceau impossible', error);
          this.error.set('Impossible de créer la playlist et d’ajouter ce morceau.');
        },
      });
  }

  cancelCreate(): void {
    this.showCreateForm.set(false);
    this.createName.setValue('');
    this.createVisibility.setValue('private');
    this.audioTrackToAdd.set(null);
    this.error.set('');
  }

  removeAudioTrack(playlist: PlaylistDetail, track: AudioTrack): void {
    this.playlistsService.removeAudioTrack(playlist.id, track.id).subscribe({
      next: () => {
        this.success.set('Morceau retiré de la playlist.');
        this.openPlaylist(playlist.id);
        this.loadMine();
      },
      error: (error) => {
        console.error('[PlaylistsPage] Retrait de piste impossible', error);
        this.error.set('Impossible de retirer ce morceau.');
      },
    });
  }

  playAudioTrack(track: AudioTrack, audioTracks: AudioTrack[]): void {
    this.player.playFromQueue(track, audioTracks);
  }

  playPlaylist(audioTracks: AudioTrack[], shuffle = false): void {
    this.player.playQueue(audioTracks, shuffle);
  }

  playAudioTrackFromPlaylist(track: AudioTrack, audioTracks: AudioTrack[]): void {
    this.player.playFromQueue(track, audioTracks);
  }
}
