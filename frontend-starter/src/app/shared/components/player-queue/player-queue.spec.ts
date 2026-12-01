import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioTrack } from '../../models/audio-track.model';
import { PlayerService } from '../../services/player.service';
import { PlayerQueueComponent } from './player-queue';

describe('PlayerQueueComponent', () => {
  let fixture: ComponentFixture<PlayerQueueComponent>;
  let player: {
    upcomingTracks: ReturnType<typeof signal<AudioTrack[]>>;
    play: ReturnType<typeof vi.fn>;
    moveQueuedTrack: ReturnType<typeof vi.fn>;
    removeQueuedTrack: ReturnType<typeof vi.fn>;
  };

  const tracks: AudioTrack[] = [
    {
      id: 'track-1',
      title: 'First',
      originalName: 'first.mp3',
      mimeType: 'audio/mpeg',
      size: 1024,
      createdAt: '2024-01-01T00:00:00.000Z',
    },
    {
      id: 'track-2',
      title: 'Second',
      originalName: 'second.mp3',
      mimeType: 'audio/mpeg',
      size: 2048,
      createdAt: '2024-01-01T00:00:00.000Z',
    },
  ];

  beforeEach(async () => {
    player = {
      upcomingTracks: signal(tracks),
      play: vi.fn(),
      moveQueuedTrack: vi.fn(),
      removeQueuedTrack: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [PlayerQueueComponent],
      providers: [{ provide: PlayerService, useValue: player }],
    }).compileComponents();
    fixture = TestBed.createComponent(PlayerQueueComponent);
    fixture.detectChanges();
  });

  it('opens the upcoming list and offers playback and removal actions', () => {
    const toggle = fixture.nativeElement.querySelector(
      '.queue-toggle',
    ) as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('2 morceau(x) à venir');
    expect(fixture.nativeElement.textContent).toContain('First');
    expect(fixture.nativeElement.textContent).toContain('Second');

    expect(
      fixture.nativeElement.querySelector('[aria-label^="Déplacer"]'),
    ).toBeNull();
    fixture.nativeElement
      .querySelector('[aria-label="Retirer First de la file"]')
      .click();
    fixture.nativeElement.querySelector('.queue-track').click();

    expect(player.removeQueuedTrack).toHaveBeenCalledWith(0);
    expect(player.play).toHaveBeenCalledWith(tracks[0]);
  });

  it('moves a dragged item to the drop target', () => {
    fixture.nativeElement.querySelector('.queue-toggle').click();
    fixture.detectChanges();
    const startEvent = {
      dataTransfer: {
        setData: vi.fn(),
        effectAllowed: '',
      },
    } as unknown as DragEvent;
    const dragOverEvent = {
      preventDefault: vi.fn(),
      currentTarget: {
        getBoundingClientRect: () => ({ top: 10, height: 20 }),
      },
      clientY: 29,
      dataTransfer: { dropEffect: '' },
    } as unknown as DragEvent;
    const dropEvent = {
      preventDefault: vi.fn(),
      dataTransfer: {
        getData: vi.fn().mockReturnValue('0'),
      },
    } as unknown as DragEvent;

    fixture.componentInstance.startDrag(startEvent, 0);
    expect(fixture.componentInstance.draggingIndex()).toBe(0);
    fixture.componentInstance.previewDrop(dragOverEvent, 1);
    fixture.detectChanges();
    expect(fixture.componentInstance.dropTargetIndex()).toBe(2);
    const preview = fixture.nativeElement.querySelector(
      '.queue-drop-preview',
    ) as HTMLLIElement;
    expect(preview.previousElementSibling?.textContent).toContain('Second');
    fixture.componentInstance.dropTrack(dropEvent);

    expect(dropEvent.preventDefault).toHaveBeenCalledOnce();
    expect(player.moveQueuedTrack).toHaveBeenCalledWith(0, 1);
    expect(fixture.componentInstance.dropTargetIndex()).toBeNull();
  });
});
