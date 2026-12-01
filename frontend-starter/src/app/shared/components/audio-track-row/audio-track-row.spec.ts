import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioTrack } from '../../models/audio-track.model';
import { AudioTrackRowComponent } from './audio-track-row';

describe('AudioTrackRowComponent', () => {
  let fixture: ComponentFixture<AudioTrackRowComponent>;
  let component: AudioTrackRowComponent;

  const track: AudioTrack = {
    id: 'track-1',
    title: 'Etude',
    originalName: 'etude.mp3',
    mimeType: 'audio/mpeg',
    size: 1024,
    createdAt: '2024-01-01T00:00:00.000Z',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AudioTrackRowComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(AudioTrackRowComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('track', track);
    fixture.detectChanges();
  });

  it('renders consistent track metadata and emits playback requests', () => {
    const play = vi.fn();
    component.play.subscribe(play);

    expect(fixture.nativeElement.textContent).toContain('Etude');
    expect(fixture.nativeElement.textContent).toContain('etude.mp3');
    expect(fixture.nativeElement.textContent).toContain('1,00 Ko');

    fixture.nativeElement.querySelector('.track-row').click();

    expect(play).toHaveBeenCalledWith(track);
  });

  it('formats file sizes in Ko and switches to Mo when appropriate', () => {
    fixture.componentRef.setInput('track', { ...track, size: 1536 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('1,50 Ko');

    fixture.componentRef.setInput('track', {
      ...track,
      size: 1.5 * 1024 * 1024,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('1,50 Mo');
  });

  it('uses the library row layout and whole-row playback by default', () => {
    const play = vi.fn();
    component.play.subscribe(play);

    expect(fixture.nativeElement.querySelector('.track-icon')).toBeNull();
    expect(fixture.nativeElement.querySelector('.track-copy b').textContent).toContain('Etude');

    fixture.nativeElement.querySelector('.track-row').click();

    expect(play).toHaveBeenCalledWith(track);
  });

  it('emits selected playlist actions from its shared menu', () => {
    const addToPlaylist = vi.fn();
    component.addToPlaylist.subscribe(addToPlaylist);
    fixture.componentRef.setInput('canAddToPlaylist', true);
    fixture.componentRef.setInput('playlists', [
      {
        id: 'playlist-1',
        ownerId: 'user-1',
        ownerName: null,
        name: 'Practice',
        visibility: 'private',
        audioTrackIds: [],
        audioTrackCount: 0,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
      },
    ]);
    fixture.detectChanges();

    const menuButton = fixture.nativeElement.querySelector(
      '[aria-label="Options pour Etude"]',
    ) as HTMLButtonElement;
    menuButton.click();
    fixture.detectChanges();
    const addButton = fixture.nativeElement.querySelector(
      '.context-menu button',
    ) as HTMLButtonElement;
    addButton.click();
    fixture.detectChanges();
    const playlistButton = fixture.nativeElement.querySelector(
      '.playlist-submenu button',
    ) as HTMLButtonElement;
    playlistButton.click();

    expect(addToPlaylist).toHaveBeenCalledWith({
      track,
      playlistId: 'playlist-1',
    });
  });

  it('emits play-next and enqueue actions from the track menu', () => {
    const playNext = vi.fn();
    const addToQueue = vi.fn();
    component.playNext.subscribe(playNext);
    component.addToQueue.subscribe(addToQueue);
    fixture.componentRef.setInput('canPlayNext', true);
    fixture.componentRef.setInput('canAddToQueue', true);
    fixture.detectChanges();

    fixture.nativeElement
      .querySelector('[aria-label="Options pour Etude"]')
      .click();
    fixture.detectChanges();
    const actions = fixture.nativeElement.querySelectorAll(
      '.context-menu .menu-item',
    ) as NodeListOf<HTMLButtonElement>;
    actions[0].click();
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('[aria-label="Options pour Etude"]')
      .click();
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('.context-menu .menu-item')[1].click();

    expect(playNext).toHaveBeenCalledWith(track);
    expect(addToQueue).toHaveBeenCalledWith(track);
  });

  it('emits rename requests with the track and trimmed title', () => {
    const rename = vi.fn();
    component.rename.subscribe(rename);
    fixture.componentRef.setInput('canRename', true);
    fixture.detectChanges();

    fixture.nativeElement
      .querySelector('[aria-label="Options pour Etude"]')
      .click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.context-menu button').click();
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector(
      '.edit-track input',
    ) as HTMLInputElement;
    input.value = '  Rehearsal  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.edit-actions .mini').click();

    expect(rename).toHaveBeenCalledWith({ track, title: 'Rehearsal' });
  });
});
