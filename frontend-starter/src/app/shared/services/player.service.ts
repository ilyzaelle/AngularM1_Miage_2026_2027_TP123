import { computed, inject, Injectable, signal } from '@angular/core';

import { AudioTrack } from '../models/audio-track.model';
import { AudioTrackService } from './audio-track.service';

@Injectable({ providedIn: 'root' })
export class PlayerService {
  private readonly audioTrackService = inject(AudioTrackService);
  private audioContext: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private readonly equalizerNodes: BiquadFilterNode[] = [];

  readonly audioTracks = signal<AudioTrack[]>([]);
  readonly queueMode = signal<'repeat' | 'once'>('repeat');
  readonly currentAudioTrack = signal<AudioTrack | null>(null);
  readonly upcomingTracks = computed(() => {
    const tracks = this.audioTracks();
    const currentIndex = this.currentTrackIndex();
    return currentIndex < 0 ? tracks : tracks.slice(currentIndex + 1);
  });
  readonly audioUrl = signal('');
  readonly isPlaying = signal(false);
  readonly isShuffle = signal(false);
  readonly isLoop = signal(false);
  readonly isFullscreen = signal(false);
  readonly visualizationMode = signal<
    'cover' | 'chladni' | 'timbre' | 'oscilloscope'
  >('cover');
  readonly audioAnalyser = signal<AnalyserNode | null>(null);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly volume = signal(0.8);
  readonly isTransitioning = signal(false);
  readonly eqFrequencies = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
  readonly eqGains = signal<number[]>(Array(10).fill(0));
  private readonly currentQueueIndex = signal(-1);

  setPlaylist(audioTracks: AudioTrack[], replaceQueue = false): void {
    const current = this.currentAudioTrack();
    if (current && this.queueMode() === 'once' && !replaceQueue) {
      const refreshedAudioTrack = audioTracks.find((track) => track.id === current.id);
      if (refreshedAudioTrack) {
        this.currentAudioTrack.set(refreshedAudioTrack);
      }
      return;
    }

    this.audioTracks.set(audioTracks);
    this.queueMode.set('repeat');

    if (!current) {
      this.currentQueueIndex.set(-1);
      return;
    }

    const currentIndex = audioTracks.findIndex((track) => track.id === current.id);
    const refreshedAudioTrack = audioTracks[currentIndex];
    if (refreshedAudioTrack) {
      this.currentQueueIndex.set(currentIndex);
      this.currentAudioTrack.set(refreshedAudioTrack);
    } else {
      this.currentQueueIndex.set(-1);
    }
  }

  playQueue(audioTracks: AudioTrack[], shuffle = false): void {
    if (audioTracks.length === 0) return;

    const queue = shuffle ? this.shuffleTracks(audioTracks) : [...audioTracks];

    this.audioTracks.set(queue);
    this.queueMode.set('once');
    this.currentQueueIndex.set(0);
    this.isShuffle.set(shuffle);
    this.isLoop.set(false);
    if (this.currentAudioTrack()?.id !== queue[0].id || !this.isPlaying()) {
      this.play(queue[0]);
    }
  }

  playFromQueue(track: AudioTrack, playlist: AudioTrack[]): void {
    const startIndex = playlist.findIndex((item) => item.id === track.id);
    if (startIndex < 0) return;

    this.audioTracks.set(playlist.slice(startIndex));
    this.queueMode.set('once');
    this.currentQueueIndex.set(0);
    this.isShuffle.set(false);
    this.isLoop.set(false);
    this.play(track);
  }

  setVolume(value: number): void {
    this.volume.set(value);
    const audio = this.getAudioElement();
    if (audio) {
      audio.volume = this.gainNode ? 1 : value;
    }
    if (this.gainNode) {
      this.gainNode.gain.value = value;
    }
  }

  setEqGains(gains: number[]): void {
    if (
      gains.length !== this.eqFrequencies.length ||
      gains.some((gain) => !Number.isFinite(gain) || gain < -12 || gain > 12)
    ) {
      throw new Error('Les gains EQ doivent contenir dix valeurs entre -12 et 12 dB.');
    }

    this.eqGains.set([...gains]);
    this.equalizerNodes.forEach((node, index) => {
      node.gain.value = gains[index];
    });
  }

  setEqGain(index: number, value: number): void {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.eqFrequencies.length ||
      !Number.isFinite(value) ||
      value < -12 ||
      value > 12
    ) {
      throw new Error('Réglage EQ invalide.');
    }

    const gains = [...this.eqGains()];
    gains[index] = value;
    this.setEqGains(gains);
  }

  play(track: AudioTrack): void {
    const currentAudioTrack = this.currentAudioTrack();
    const tracks = this.audioTracks();
    const trackIndex = tracks.indexOf(track);
    const targetIndex =
      trackIndex >= 0 ? trackIndex : tracks.findIndex((item) => item.id === track.id);
    const sameAudioTrack =
      currentAudioTrack?.id === track.id &&
      !!this.audioUrl() &&
      this.currentTrackIndex() === targetIndex;

    if (sameAudioTrack) {
      this.togglePlayback();
      return;
    }

    this.currentQueueIndex.set(targetIndex);
    this.isTransitioning.set(true);
    this.currentAudioTrack.set(track);
    this.currentTime.set(0);
    this.duration.set(0);

    this.audioTrackService.audio(track.id).subscribe({
      next: (blob) => {
        const previousUrl = this.audioUrl();
        if (previousUrl) URL.revokeObjectURL(previousUrl);

        const nextUrl = URL.createObjectURL(blob);
        this.audioUrl.set(nextUrl);

        queueMicrotask(() => {
          const audio = this.getAudioElement();
          if (!audio) return;
          audio.volume = this.gainNode ? 1 : this.volume();
          audio.currentTime = 0;
          void audio.play();
          this.isTransitioning.set(false);
        });
      },
      error: (error) => {
        console.error('[PlayerService] Lecture impossible', error);
        this.isTransitioning.set(false);
      },
    });
  }

  togglePlayback(): void {
    const audio = this.getAudioElement();
    if (!audio || !this.currentAudioTrack()) return;

    if (audio.paused) {
      if (audio.ended) {
        audio.currentTime = 0;
        this.currentTime.set(0);
      }
      void audio.play();
      return;
    }

    audio.pause();
  }

  previousAudioTrack(): void {
    const current = this.currentAudioTrack();
    if (!current) return;

    const audio = this.getAudioElement();
    const elapsed = Number.isFinite(audio?.currentTime ?? this.currentTime()) ? (audio?.currentTime ?? this.currentTime()) : 0;
    const total = Number.isFinite(audio?.duration ?? this.duration()) ? (audio?.duration ?? this.duration()) : 0;

    if (total > 0 && elapsed > total * 0.01) {
      if (audio) {
        audio.currentTime = 0;
      }
      this.currentTime.set(0);
      return;
    }

    const index = this.currentTrackIndex();
    if (index <= 0) return;

    this.play(this.audioTracks()[index - 1]);
  }

  nextAudioTrack(): void {
    const current = this.currentAudioTrack();
    if (!current) return;

    const index = this.currentTrackIndex();
    const total = this.audioTracks().length;

    if (total === 0) return;

    if (this.queueMode() === 'once' || this.isShuffle()) {
      const nextAudioTrack = this.audioTracks()[index + 1];
      if (nextAudioTrack) {
        this.play(nextAudioTrack);
      } else {
        this.isPlaying.set(false);
      }
      return;
    }

    let nextIndex = index + 1;
    if (nextIndex >= total) {
      nextIndex = 0;
    }

    const nextAudioTrack = this.audioTracks()[nextIndex];
    if (nextAudioTrack) {
      this.play(nextAudioTrack);
    }
  }

  toggleShuffle(): void {
    const shouldShuffle = !this.isShuffle();
    this.isShuffle.set(shouldShuffle);
    if (!shouldShuffle) return;

    this.isLoop.set(false);
    const tracks = this.audioTracks();
    const currentIndex = this.currentTrackIndex();
    const queueStartIndex = currentIndex < 0 ? 0 : currentIndex + 1;
    const upcoming = this.shuffleTracks(tracks.slice(queueStartIndex));

    this.audioTracks.set([
      ...tracks.slice(0, queueStartIndex),
      ...upcoming,
    ]);
  }

  enqueue(track: AudioTrack): void {
    const current = this.currentAudioTrack();
    if (!current) {
      this.playQueue([track]);
      return;
    }

    const tracks = this.audioTracks();
    const currentIndex = this.currentTrackIndex();
    if (currentIndex < 0) {
      this.audioTracks.set([current, ...tracks, { ...track }]);
      this.currentQueueIndex.set(0);
    } else {
      const alreadyQueued = tracks
        .slice(currentIndex + 1)
        .some((queuedTrack) => queuedTrack.id === track.id);
      if (alreadyQueued) return;
      this.audioTracks.set([...tracks, { ...track }]);
    }

    this.queueMode.set('once');
  }

  playNext(track: AudioTrack): void {
    const current = this.currentAudioTrack();
    if (
      !current ||
      (!this.isPlaying() && !this.isTransitioning())
    ) {
      this.playQueue([track]);
      return;
    }

    const tracks = this.audioTracks();
    const currentIndex = this.currentTrackIndex();
    const prefix =
      currentIndex < 0 ? [current] : tracks.slice(0, currentIndex + 1);
    const upcoming = currentIndex < 0 ? tracks : tracks.slice(currentIndex + 1);
    const queuedIndex = upcoming.findIndex((queuedTrack) => queuedTrack.id === track.id);
    const queuedTrack =
      queuedIndex < 0 ? { ...track } : upcoming[queuedIndex];
    const remaining = upcoming.filter((_, index) => index !== queuedIndex);

    this.audioTracks.set([...prefix, queuedTrack, ...remaining]);
    this.currentQueueIndex.set(currentIndex < 0 ? 0 : currentIndex);
    this.queueMode.set('once');
  }

  removeQueuedTrack(index: number): void {
    const upcoming = this.upcomingTracks();
    if (!Number.isInteger(index) || index < 0 || index >= upcoming.length) return;

    const currentIndex = this.currentTrackIndex();
    const queueIndex = currentIndex < 0 ? index : currentIndex + 1 + index;
    this.audioTracks.update((tracks) =>
      tracks.filter((_, trackIndex) => trackIndex !== queueIndex),
    );
  }

  moveQueuedTrack(fromIndex: number, toIndex: number): void {
    const upcoming = this.upcomingTracks();
    if (
      !Number.isInteger(fromIndex) ||
      !Number.isInteger(toIndex) ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= upcoming.length ||
      toIndex >= upcoming.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const currentIndex = this.currentTrackIndex();
    const queueStartIndex = currentIndex < 0 ? 0 : currentIndex + 1;
    const queueIndex = queueStartIndex + fromIndex;
    const destinationIndex = queueStartIndex + toIndex;
    this.audioTracks.update((tracks) => {
      const reordered = [...tracks];
      const [movedTrack] = reordered.splice(queueIndex, 1);
      reordered.splice(destinationIndex, 0, movedTrack);
      return reordered;
    });
  }

  toggleLoop(): void {
    this.isLoop.set(!this.isLoop());
  }

  toggleFullscreen(): void {
    this.isFullscreen.set(!this.isFullscreen());
  }

  async prepareAudioAnalysis(): Promise<void> {
    if (!this.audioContext) {
      if (typeof window === 'undefined' || !window.AudioContext) {
        throw new Error('Web Audio API indisponible dans ce navigateur.');
      }

      const audio = this.getAudioElement();
      if (!audio) {
        throw new Error('Lecteur audio introuvable.');
      }

      const context = new window.AudioContext();
      const source = context.createMediaElementSource(audio);
      const analyser = context.createAnalyser();
      const gain = context.createGain();
      const filters = this.eqFrequencies.map((frequency, index) => {
        const filter = context.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1.4;
        filter.gain.value = this.eqGains()[index];
        return filter;
      });
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.08;
      gain.gain.value = this.volume();
      source.connect(analyser);
      let previousNode: AudioNode = analyser;
      for (const filter of filters) {
        previousNode.connect(filter);
        previousNode = filter;
      }
      previousNode.connect(gain);
      gain.connect(context.destination);
      audio.volume = 1;
      this.audioContext = context;
      this.gainNode = gain;
      this.equalizerNodes.push(...filters);
      this.audioAnalyser.set(analyser);
    }

    await this.audioContext.resume();
  }

  closeFullscreen(): void {
    this.isFullscreen.set(false);
  }

  updateTime(): void {
    const audio = this.getAudioElement();
    if (!audio) return;
    this.currentTime.set(audio.currentTime);
  }

  updateMetadata(): void {
    const audio = this.getAudioElement();
    if (!audio) return;
    this.duration.set(audio.duration || 0);
  }

  seek(value: number): void {
    const audio = this.getAudioElement();
    if (!audio) return;
    audio.currentTime = value;
    this.currentTime.set(value);
  }

  onEnded(): void {
    if (this.queueMode() === 'once') {
      this.nextAudioTrack();
      return;
    }

    if (this.isLoop()) {
      const audio = this.getAudioElement();
      if (audio) {
        audio.currentTime = 0;
        void audio.play();
      }
      return;
    }

    this.nextAudioTrack();
  }

  sliderPercent(value: number, max: number): number {
    if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) {
      return 0;
    }

    return Math.min(100, Math.max(0, (value / max) * 100));
  }

  formatTime(value: number): string {
    if (!Number.isFinite(value) || value <= 0) return '0:00';
    const minutes = Math.floor(value / 60);
    const seconds = Math.floor(value % 60)
      .toString()
      .padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  resetPlayback(): void {
    const previousUrl = this.audioUrl();
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    this.audioUrl.set('');
    this.currentAudioTrack.set(null);
    this.audioTracks.set([]);
    this.currentQueueIndex.set(-1);
    this.queueMode.set('repeat');
    this.isPlaying.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
    this.isTransitioning.set(false);
    this.visualizationMode.set('cover');
  }

  private getAudioElement(): HTMLAudioElement | null {
    return document.querySelector('audio[data-player="app"]') as HTMLAudioElement | null;
  }

  private currentTrackIndex(): number {
    const current = this.currentAudioTrack();
    if (!current) return -1;

    const tracks = this.audioTracks();
    const trackedIndex = this.currentQueueIndex();
    if (tracks[trackedIndex]?.id === current.id) return trackedIndex;

    return tracks.findIndex((track) => track.id === current.id);
  }

  private shuffleTracks(tracks: AudioTrack[]): AudioTrack[] {
    const shuffled = [...tracks];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[randomIndex]] = [
        shuffled[randomIndex],
        shuffled[index],
      ];
    }
    return shuffled;
  }
}
