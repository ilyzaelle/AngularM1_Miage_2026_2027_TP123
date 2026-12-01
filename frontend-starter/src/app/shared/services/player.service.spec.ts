import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlayerService } from './player.service';
import { AudioTrackService } from './audio-track.service';

describe('PlayerService equalizer', () => {
  let player: PlayerService;
  let audio: HTMLAudioElement;
  let filters: BiquadFilterNode[];
  let source: MediaElementAudioSourceNode;
  let analyser: AnalyserNode;
  let gain: GainNode;
  let destination: AudioNode;
  let context: AudioContext;

  beforeEach(() => {
    audio = document.createElement('audio');
    audio.dataset['player'] = 'app';
    document.body.appendChild(audio);

    source = { connect: vi.fn() } as unknown as MediaElementAudioSourceNode;
    analyser = {
      connect: vi.fn(),
      fftSize: 0,
      smoothingTimeConstant: 0,
    } as unknown as AnalyserNode;
    gain = {
      connect: vi.fn(),
      gain: { value: 0 },
    } as unknown as GainNode;
    destination = {} as AudioNode;
    filters = Array.from({ length: 10 }, () => ({
      connect: vi.fn(),
      type: 'lowpass',
      frequency: { value: 0 },
      Q: { value: 0 },
      gain: { value: 0 },
    }) as unknown as BiquadFilterNode);
    let filterIndex = 0;
    context = {
      currentTime: 0,
      destination,
      createMediaElementSource: vi.fn(() => source),
      createAnalyser: vi.fn(() => analyser),
      createGain: vi.fn(() => gain),
      createBiquadFilter: vi.fn(() => filters[filterIndex++]),
      resume: vi.fn().mockResolvedValue(undefined),
    } as unknown as AudioContext;

    class AudioContextMock {
      constructor() {
        return context as unknown as AudioContextMock;
      }
    }
    vi.stubGlobal('AudioContext', AudioContextMock);

    TestBed.configureTestingModule({
      providers: [{ provide: AudioTrackService, useValue: {} }],
    });
    player = TestBed.inject(PlayerService);
  });

  afterEach(() => {
    audio.remove();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('connects ten peaking filters and updates their gains in real time', async () => {
    const gains = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    player.setEqGains(gains);

    await player.prepareAudioAnalysis();

    expect(context.createBiquadFilter).toHaveBeenCalledTimes(10);
    expect(filters.map((filter) => filter.frequency.value)).toEqual([
      32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
    ]);
    expect(filters.every((filter) => filter.type === 'peaking')).toBe(true);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(analyser.connect).toHaveBeenCalledWith(filters[0]);
    expect(filters[9].connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(destination);

    player.setEqGain(4, -6);
    expect(filters[4].gain.value).toBe(-6);
  });
});

describe('PlayerService playlist queue', () => {
  let player: PlayerService;

  const audioTracks = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
    { id: 'c', title: 'C' },
  ].map((track) => ({
    ...track,
    originalName: `${track.id}.mp3`,
    mimeType: 'audio/mpeg',
    size: 10,
    createdAt: '2024-01-01T00:00:00.000Z',
  }));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AudioTrackService, useValue: {} }],
    });
    player = TestBed.inject(PlayerService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('starts a playlist in order and advances without wrapping or repeating', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});

    player.playQueue(audioTracks);

    expect(player.audioTracks().map((track) => track.id)).toEqual(['a', 'b', 'c']);
    expect(player.queueMode()).toBe('once');
    expect(play).toHaveBeenCalledWith(audioTracks[0]);

    player.currentAudioTrack.set(audioTracks[0]);
    player.nextAudioTrack();
    expect(play).toHaveBeenLastCalledWith(audioTracks[1]);

    player.currentAudioTrack.set(audioTracks[2]);
    player.isPlaying.set(true);
    player.nextAudioTrack();
    expect(play).toHaveBeenCalledTimes(2);
    expect(player.isPlaying()).toBe(false);
  });

  it('shuffles the full queue once and disables repeat', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    player.isLoop.set(true);

    player.playQueue(audioTracks, true);

    const queueIds = player.audioTracks().map((track) => track.id);
    expect(queueIds).toHaveLength(3);
    expect(new Set(queueIds)).toEqual(new Set(['a', 'b', 'c']));
    expect(queueIds).not.toEqual(['a', 'b', 'c']);
    expect(play).toHaveBeenCalledWith(player.audioTracks()[0]);
    expect(player.isShuffle()).toBe(true);
    expect(player.isLoop()).toBe(false);
    expect(player.queueMode()).toBe('once');
  });

  it('does not repeat the playlist when the last shuffled track ends', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    player.playQueue(audioTracks, true);
    player.currentAudioTrack.set(player.audioTracks()[2]);
    player.isLoop.set(true);
    player.isPlaying.set(true);

    player.onEnded();

    expect(play).toHaveBeenCalledTimes(1);
    expect(player.isPlaying()).toBe(false);
  });

  it('queues only the selected playlist track and those after it', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});

    player.playFromQueue(audioTracks[1], audioTracks);

    expect(player.audioTracks().map((track) => track.id)).toEqual(['b', 'c']);
    expect(player.queueMode()).toBe('once');
    expect(play).toHaveBeenCalledWith(audioTracks[1]);
  });

  it('keeps the current track pinned while ordering, queuing, and removing upcoming tracks', () => {
    vi.spyOn(player, 'play').mockImplementation(() => {});
    player.playQueue(audioTracks);
    player.currentAudioTrack.set(audioTracks[0]);
    player.isPlaying.set(true);

    player.playNext(audioTracks[2]);
    expect(player.audioTracks().map((track) => track.id)).toEqual(['a', 'c', 'b']);
    expect(player.upcomingTracks().map((track) => track.id)).toEqual(['c', 'b']);

    player.moveQueuedTrack(1, 0);
    expect(player.audioTracks().map((track) => track.id)).toEqual(['a', 'b', 'c']);

    player.enqueue({ ...audioTracks[0], id: 'd', title: 'D' });
    expect(player.audioTracks().map((track) => track.id)).toEqual(['a', 'b', 'c', 'd']);

    player.removeQueuedTrack(0);
    expect(player.currentAudioTrack()?.id).toBe('a');
    expect(player.upcomingTracks().map((track) => track.id)).toEqual(['c', 'd']);
  });

  it('starts an idle queue with the requested track and ignores invalid queue indexes', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    const queuedTrack = { ...audioTracks[0], id: 'd', title: 'D' };

    player.enqueue(queuedTrack);

    expect(player.audioTracks().map((track) => track.id)).toEqual(['d']);
    expect(player.currentAudioTrack()).toBeNull();
    expect(play).toHaveBeenCalledWith(queuedTrack);

    player.currentAudioTrack.set(queuedTrack);
    player.removeQueuedTrack(-1);
    player.moveQueuedTrack(0, 1);
    expect(player.audioTracks().map((track) => track.id)).toEqual(['d']);
  });

  it('plays a requested next track immediately when the current track is inactive', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    player.currentAudioTrack.set(audioTracks[0]);
    player.audioTracks.set(audioTracks);

    const requestedTrack = { ...audioTracks[2], id: 'd', title: 'D' };
    player.playNext(requestedTrack);

    expect(player.audioTracks().map((track) => track.id)).toEqual(['d']);
    expect(play).toHaveBeenCalledWith(requestedTrack);
  });

  it('preserves an active one-time queue when the library refreshes its playlist', () => {
    vi.spyOn(player, 'play').mockImplementation(() => {});
    player.playQueue(audioTracks);
    player.currentAudioTrack.set(audioTracks[0]);
    player.isPlaying.set(true);
    player.enqueue({ ...audioTracks[0], id: 'd', title: 'D' });

    player.setPlaylist(audioTracks.map((track) => ({ ...track, title: `${track.title} updated` })));

    expect(player.audioTracks().map((track) => track.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(player.currentAudioTrack()?.title).toBe('A updated');
    expect(player.queueMode()).toBe('once');
  });

  it('updates the visible upcoming order when shuffle is enabled and plays that order', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    player.setPlaylist(audioTracks);
    player.currentAudioTrack.set(audioTracks[0]);
    player.isPlaying.set(true);

    player.toggleShuffle();

    expect(player.isShuffle()).toBe(true);
    expect(player.currentAudioTrack()?.id).toBe('a');
    expect(player.upcomingTracks().map((track) => track.id)).toEqual([
      'c',
      'b',
    ]);

    player.nextAudioTrack();
    expect(play).toHaveBeenCalledWith(player.upcomingTracks()[0]);
  });

  it('does not restart tracks when the shuffled queue reaches its end', () => {
    const play = vi.spyOn(player, 'play').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    player.setPlaylist(audioTracks);
    player.currentAudioTrack.set(audioTracks[0]);
    player.isPlaying.set(true);
    player.isLoop.set(true);

    player.toggleShuffle();
    expect(player.isLoop()).toBe(false);
    expect(new Set(player.audioTracks().map((track) => track.id)).size).toBe(3);

    player.currentAudioTrack.set(player.audioTracks()[2]);
    player.onEnded();

    expect(play).not.toHaveBeenCalled();
    expect(player.isPlaying()).toBe(false);
  });
});
