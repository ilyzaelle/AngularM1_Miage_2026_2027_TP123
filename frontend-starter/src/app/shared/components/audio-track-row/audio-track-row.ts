import { DatePipe } from '@angular/common';
import { Component, input, output, signal } from '@angular/core';
import { AudioTrack } from '../../models/audio-track.model';
import { Playlist } from '../../models/playlist.model';

const FILE_SIZE_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

@Component({
  selector: 'app-audio-track-row',
  imports: [DatePipe],
  templateUrl: './audio-track-row.html',
  styleUrl: './audio-track-row.css',
})
export class AudioTrackRowComponent {
  readonly track = input.required<AudioTrack>();
  readonly current = input(false);
  readonly showDate = input(false);
  readonly playlists = input<Playlist[]>([]);
  readonly canRename = input(false);
  readonly canDelete = input(false);
  readonly canRemove = input(false);
  readonly canPlayNext = input(false);
  readonly canAddToQueue = input(false);
  readonly canAddToPlaylist = input(false);
  readonly playNextLabel = input('Lire ensuite');

  readonly play = output<AudioTrack>();
  readonly rename = output<{ track: AudioTrack; title: string }>();
  readonly delete = output<AudioTrack>();
  readonly remove = output<AudioTrack>();
  readonly playNext = output<AudioTrack>();
  readonly addToQueue = output<AudioTrack>();
  readonly addToPlaylist = output<{ track: AudioTrack; playlistId: string }>();
  readonly createPlaylist = output<AudioTrack>();

  readonly menuOpen = signal(false);
  readonly addingToPlaylist = signal(false);
  readonly editing = signal(false);
  readonly editedTitle = signal('');
  readonly renameError = signal('');

  formatFileSize(size: number): string {
    const megabyte = 1024 * 1024;
    const isMegabyte = size >= megabyte;
    const value = isMegabyte ? size / megabyte : size / 1024;
    const unit = isMegabyte ? 'Mo' : 'Ko';

    return `${FILE_SIZE_FORMATTER.format(value)} ${unit}`;
  }

  toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    this.addingToPlaylist.set(false);
  }

  requestPlayNext(): void {
    this.playNext.emit(this.track());
    this.menuOpen.set(false);
  }

  requestAddToQueue(): void {
    this.addToQueue.emit(this.track());
    this.menuOpen.set(false);
  }

  startRename(): void {
    this.editedTitle.set(this.track().title);
    this.renameError.set('');
    this.editing.set(true);
    this.menuOpen.set(false);
  }

  saveRename(): void {
    const title = this.editedTitle().trim();
    if (!title) {
      this.renameError.set('Le titre ne peut pas être vide.');
      return;
    }
    this.rename.emit({ track: this.track(), title });
    this.editing.set(false);
  }

  cancelRename(): void {
    this.editing.set(false);
    this.renameError.set('');
  }

  selectPlaylist(playlistId: string): void {
    this.addToPlaylist.emit({ track: this.track(), playlistId });
    this.menuOpen.set(false);
    this.addingToPlaylist.set(false);
  }

  createPlaylistForTrack(): void {
    this.createPlaylist.emit(this.track());
    this.menuOpen.set(false);
    this.addingToPlaylist.set(false);
  }

  requestPlay(): void {
    if (!this.editing()) this.play.emit(this.track());
  }
}
