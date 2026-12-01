import { Component, inject, signal } from '@angular/core';
import { AudioTrack } from '../../models/audio-track.model';
import { PlayerService } from '../../services/player.service';

@Component({
  selector: 'app-player-queue',
  templateUrl: './player-queue.html',
  styleUrl: './player-queue.css',
})
export class PlayerQueueComponent {
  readonly player = inject(PlayerService);
  readonly isOpen = signal(false);
  readonly draggingIndex = signal<number | null>(null);
  readonly dropTargetIndex = signal<number | null>(null);

  toggle(): void {
    this.isOpen.update((open) => !open);
  }

  playTrack(track: AudioTrack): void {
    this.player.play(track);
    this.isOpen.set(false);
  }

  removeTrack(index: number): void {
    this.player.removeQueuedTrack(index);
  }

  startDrag(event: DragEvent, index: number): void {
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
    this.draggingIndex.set(index);
    this.dropTargetIndex.set(null);
  }

  allowDrop(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  previewDrop(event: DragEvent, index: number): void {
    this.allowDrop(event);
    const sourceIndex = this.draggingIndex();
    if (sourceIndex === null) return;

    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const insertAfter = event.clientY >= bounds.top + bounds.height / 2;
    const targetSlot = index + Number(insertAfter);
    const targetIndex = targetSlot > sourceIndex ? targetSlot - 1 : targetSlot;
    this.dropTargetIndex.set(targetIndex === sourceIndex ? null : targetSlot);
  }

  dropTrack(event: DragEvent): void {
    event.preventDefault();
    const sourceValue = event.dataTransfer?.getData('text/plain');
    const sourceIndex = sourceValue ? Number(sourceValue) : Number.NaN;
    const targetSlot = this.dropTargetIndex();
    if (Number.isInteger(sourceIndex) && targetSlot !== null) {
      const targetIndex = targetSlot > sourceIndex ? targetSlot - 1 : targetSlot;
      this.player.moveQueuedTrack(sourceIndex, targetIndex);
    }
    this.endDrag();
  }

  endDrag(): void {
    this.draggingIndex.set(null);
    this.dropTargetIndex.set(null);
  }
}
