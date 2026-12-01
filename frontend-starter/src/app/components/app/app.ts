import {
  AfterViewChecked,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { EMPTY, Subject, catchError, concatMap, finalize } from 'rxjs';
import { AuthService } from '../../shared/services/auth.service';
import {
  ChladniEquation,
  ChladniQuality,
} from '../../shared/models/user.model';
import { PlayerService } from '../../shared/services/player.service';
import { ChladniVisualComponent } from '../chladni-visual/chladni-visual';
import { OscilloscopeVisualComponent } from '../oscilloscope-visual/oscilloscope-visual';
import { TimbreVisualComponent } from '../timbre-visual/timbre-visual';
import { GlobalSearchComponent } from '../../shared/components/global-search/global-search';
import { PlayerQueueComponent } from '../../shared/components/player-queue/player-queue';
import { NavigationHistoryService } from '../../shared/services/navigation-history.service';

@Component({
  selector: 'app-root',
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ChladniVisualComponent,
    OscilloscopeVisualComponent,
    TimbreVisualComponent,
    GlobalSearchComponent,
    PlayerQueueComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class AppComponent implements OnInit, AfterViewChecked {
  readonly auth = inject(AuthService);
  readonly player = inject(PlayerService);
  readonly navigationHistory = inject(NavigationHistoryService);
  private readonly router = inject(Router);

  @ViewChild('metaTitle') private metaTitleEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('metaSubtitle') private metaSubtitleEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('fullscreenTitle') private fullscreenTitleEl?: ElementRef<HTMLSpanElement>;
  @ViewChild('fullscreenSubtitle') private fullscreenSubtitleEl?: ElementRef<HTMLSpanElement>;

  readonly profileLabel = computed(() => this.auth.currentUser()?.name ?? 'Profil');
  readonly playerVisible = computed(() => !!this.player.currentAudioTrack());
  readonly isMobile = signal(
    typeof window !== 'undefined' && window.innerWidth <= 720,
  );
  readonly titleOverflow = signal(false);
  readonly subtitleOverflow = signal(false);
  readonly fullscreenTitleOverflow = signal(false);
  readonly fullscreenSubtitleOverflow = signal(false);
  readonly visualizationLoading = signal(false);
  readonly visualizationMenuOpen = signal(false);
  readonly visualizationError = signal('');
  readonly chladniSettingsSaving = signal(false);
  readonly eqSaving = signal(false);
  readonly eqError = signal('');
  readonly equalizerOpen = signal(true);
  readonly eqCurvePath = computed(() => {
    const gains = this.player.eqGains();
    const points = gains.map((gain, index) => ({
      x: this.eqCurvePointX(index),
      y: this.eqCurvePointY(gain),
    }));
    const segments = points.slice(0, -1).map((current, index) => {
      const previous = points[Math.max(0, index - 1)];
      const next = points[index + 1];
      const following = points[Math.min(points.length - 1, index + 2)];
      const isFirstSegment = index === 0;
      const isLastSegment = index === points.length - 2;
      const control1X = isFirstSegment
        ? current.x + (next.x - current.x) / 3
        : current.x + (next.x - previous.x) / 6;
      const control1Y = isFirstSegment
        ? current.y
        : this.clampCurveY(current.y + (next.y - previous.y) / 6);
      const control2X = isLastSegment
        ? next.x - (next.x - current.x) / 3
        : next.x - (following.x - current.x) / 6;
      const control2Y = isLastSegment
        ? next.y
        : this.clampCurveY(next.y - (following.y - current.y) / 6);
      return `C ${control1X.toFixed(1)} ${control1Y.toFixed(1)} ${control2X.toFixed(1)} ${control2Y.toFixed(1)} ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    });
    const firstY = points[0].y;
    const lastY = points[points.length - 1].y;
    return [
      `M 0 ${firstY.toFixed(1)}`,
      `L ${points[0].x.toFixed(1)} ${firstY.toFixed(1)}`,
      ...segments,
      `L 600 ${lastY.toFixed(1)}`,
    ].join(' ');
  });
  readonly eqCurveArea = computed(
    () => `${this.eqCurvePath()} L 600 84 L 0 84 Z`,
  );
  private readonly eqGainSaves = new Subject<number[]>();
  readonly chladniQualities: readonly ChladniQuality[] = [
    'minimal',
    'low',
    'high',
    'ultra',
  ];
  readonly chladniQualityLabels: Record<ChladniQuality, string> = {
    minimal: 'Minimal',
    low: 'Faible',
    high: 'Élevée',
    ultra: 'Ultra',
  };
  readonly chladniQualityIndex = computed(() =>
    this.chladniQualities.indexOf(
      this.auth.currentUser()?.chladniQuality ?? 'high',
    ),
  );
  readonly chladniQualityLabel = computed(
    () =>
      this.chladniQualityLabels[
        this.chladniQualities[this.chladniQualityIndex()]
      ],
  );
  readonly chladniQualityProgress = computed(
    () => `${(this.chladniQualityIndex() / (this.chladniQualities.length - 1)) * 100}%`,
  );
  readonly chladniGrainDensity = computed(
    () => this.auth.currentUser()?.chladniGrainDensity ?? 4,
  );
  readonly chladniGrainDensityProgress = computed(
    () => `${((this.chladniGrainDensity() - 1) / 7) * 100}%`,
  );
  readonly chladniSymmetryEnabled = computed(
    () => this.auth.currentUser()?.chladniEquation === 'quarter',
  );

  constructor() {
    this.eqGainSaves
      .pipe(
        concatMap((gains) => {
          this.eqSaving.set(true);
          this.eqError.set('');
          return this.auth.updateEqGains(gains).pipe(
            catchError((error) => {
              console.error('[AppComponent] Enregistrement des gains EQ impossible', error);
              this.eqError.set(this.eqSaveErrorMessage(error));
              return EMPTY;
            }),
            finalize(() => this.eqSaving.set(false)),
          );
        }),
      )
      .subscribe();

    effect(() => {
      const gains = this.auth.currentUser()?.eqGains ?? Array(10).fill(0);
      this.player.setEqGains(gains);

      if (
        this.player.currentAudioTrack() &&
        gains.some((gain) => gain !== 0) &&
        !this.player.audioAnalyser()
      ) {
        void this.player.prepareAudioAnalysis().catch((error) => {
          console.error('[AppComponent] Activation de l’égaliseur impossible', error);
          this.eqError.set(
            'Impossible d’activer l’égaliseur audio dans ce navigateur.',
          );
        });
      }
    });
  }

  ngOnInit(): void {
    this.updateMobileVolume();

    if (this.auth.token() && !this.auth.currentUser()) {
      this.auth.profile().subscribe();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateMobileVolume();
  }

  private updateMobileVolume(): void {
    const isMobile = window.innerWidth <= 720;
    this.isMobile.set(isMobile);
    if (isMobile && this.player.volume() !== 1) {
      this.player.setVolume(1);
    }
  }

  ngAfterViewChecked(): void {
    this.updateOverflowState();
  }

  private updateOverflowState(): void {
    this.titleOverflow.set(this.isOverflowing(this.metaTitleEl?.nativeElement));
    this.subtitleOverflow.set(this.isOverflowing(this.metaSubtitleEl?.nativeElement));
    this.fullscreenTitleOverflow.set(this.isOverflowing(this.fullscreenTitleEl?.nativeElement));
    this.fullscreenSubtitleOverflow.set(this.isOverflowing(this.fullscreenSubtitleEl?.nativeElement));
  }

  private isOverflowing(element?: HTMLElement): boolean {
    if (!element) {
      return false;
    }

    const overflow = element.scrollWidth - element.clientWidth;
    return overflow > 2;
  }

  logout(): void {
    this.auth.clearSession();
    this.player.resetPlayback();
    void this.router.navigateByUrl('/login');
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

  toggleEqualizer(): void {
    this.equalizerOpen.update((isOpen) => !isOpen);
  }

  toggleVisualizationMenu(): void {
    this.visualizationMenuOpen.update((isOpen) => !isOpen);
  }

  async selectVisualizationMode(
    mode: 'cover' | 'chladni' | 'timbre' | 'oscilloscope',
  ): Promise<void> {
    this.visualizationError.set('');
    this.visualizationMenuOpen.set(false);

    if (mode === 'chladni' && !this.auth.currentUser()) {
      this.visualizationError.set(
        'Chargez votre profil pour utiliser le mode Chladni.',
      );
      return;
    }

    if (mode === 'cover') {
      this.player.visualizationMode.set(mode);
      return;
    }

    this.visualizationLoading.set(true);
    try {
      await this.player.prepareAudioAnalysis();
      this.player.visualizationMode.set(mode);
    } catch (error) {
      console.error(
        `[AppComponent] Activation du mode ${mode} impossible`,
        error,
      );
      this.visualizationError.set(
        'Impossible d’activer la visualisation audio dans ce navigateur.',
      );
    } finally {
      this.visualizationLoading.set(false);
    }
  }

  onChladniQualityChange(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    const index = Math.min(
      this.chladniQualities.length - 1,
      Math.max(0, Math.round(input.valueAsNumber)),
    );
    this.saveChladniPreferences({ quality: this.chladniQualities[index] });
  }

  onChladniGrainDensityChange(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    const density = Math.min(8, Math.max(1, Math.round(input.valueAsNumber)));
    this.saveChladniPreferences({ grainDensity: density });
  }

  onChladniSymmetryChange(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    const equation: ChladniEquation = input.checked ? 'quarter' : 'canvas';
    this.saveChladniPreferences({ equation });
  }

  private saveChladniPreferences(
    changes: {
      quality?: ChladniQuality;
      grainDensity?: number;
      equation?: ChladniEquation;
    },
  ): void {
    const user = this.auth.currentUser();
    if (!user) {
      this.visualizationError.set('Connectez-vous pour enregistrer les paramètres Chladni.');
      return;
    }

    this.visualizationError.set('');
    this.chladniSettingsSaving.set(true);
    this.auth
      .update(
        user.name,
        changes.quality ?? user.chladniQuality,
        user.chladniGrainPreset,
        changes.equation ?? user.chladniEquation,
        changes.grainDensity ?? user.chladniGrainDensity,
      )
      .subscribe({
        next: () => this.chladniSettingsSaving.set(false),
        error: (error) => {
          console.error('[AppComponent] Enregistrement des paramètres Chladni impossible', error);
          this.visualizationError.set('Impossible d’enregistrer les paramètres Chladni.');
          this.chladniSettingsSaving.set(false);
        },
      });
  }

  onSeek(value: number): void {
    this.player.seek(value);
  }

  onVolumeChange(value: number): void {
    this.player.setVolume(this.isMobile() ? 1 : value);
  }

  onEqGainInput(index: number, event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    this.eqError.set('');
    this.player.setEqGain(index, input.valueAsNumber);
    this.prepareEqAudio();
  }

  onEqGainManualChange(index: number, event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }

    if (
      !input.value ||
      !input.validity.valid ||
      !Number.isFinite(input.valueAsNumber)
    ) {
      input.value = this.formatEqGain(this.player.eqGains()[index]);
      this.eqError.set('Saisissez une valeur entre −12 et +12 dB par pas de 0,1 dB.');
      return;
    }

    this.eqError.set('');
    this.player.setEqGain(index, input.valueAsNumber);
    this.prepareEqAudio();
    this.saveEqGains();
  }

  resetEqBand(index: number): void {
    this.eqError.set('');
    this.player.setEqGain(index, 0);
    this.saveEqGains();
  }

  private prepareEqAudio(): void {
    void this.player.prepareAudioAnalysis().catch((error) => {
      console.error('[AppComponent] Activation de l’égaliseur impossible', error);
      this.eqError.set(
        'Impossible d’activer l’égaliseur audio dans ce navigateur.',
      );
    });
  }

  saveEqGains(): void {
    if (!this.auth.currentUser()) {
      this.eqError.set('Connectez-vous pour enregistrer vos réglages EQ.');
      return;
    }

    this.eqGainSaves.next([...this.player.eqGains()]);
  }

  formatEqFrequency(frequency: number): string {
    return frequency >= 1000 ? `${frequency / 1000}k` : String(frequency);
  }

  eqCurvePointX(index: number): number {
    return ((index + 0.5) / this.player.eqFrequencies.length) * 600;
  }

  eqCurvePointY(gain: number): number {
    return 12 + ((12 - gain) / 24) * 144;
  }

  private clampCurveY(value: number): number {
    return Math.max(12, Math.min(156, value));
  }

  formatEqGain(gain: number): string {
    return gain.toFixed(1);
  }

  private eqSaveErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const body: unknown = error.error;
      if (
        typeof body === 'object' &&
        body !== null &&
        'message' in body &&
        typeof body.message === 'string'
      ) {
        return body.message;
      }

      if (error.status === 0) {
        return 'Le serveur est inaccessible. Vérifiez la connexion puis réessayez.';
      }

      return `Échec de l’enregistrement des réglages EQ (HTTP ${error.status}).`;
    }

    return 'Une erreur inattendue a empêché l’enregistrement des réglages EQ.';
  }

  onTimeUpdate(): void {
    this.player.updateTime();
  }

  onLoadedMetadata(): void {
    this.player.updateMetadata();
  }

  onEnded(): void {
    this.player.onEnded();
  }

  sliderPercent(value: number, max: number): number {
    return this.player.sliderPercent(value, max);
  }

  formatTime(value: number): string {
    return this.player.formatTime(value);
  }
}
