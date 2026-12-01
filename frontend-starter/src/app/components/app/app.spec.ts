import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { User } from '../../shared/models/user.model';
import { AuthService } from '../../shared/services/auth.service';
import { PlayerService } from '../../shared/services/player.service';
import { AudioTrackService } from '../../shared/services/audio-track.service';
import { AppComponent } from './app';

describe('AppComponent equalizer', () => {
  let authService: {
    currentUser: ReturnType<typeof signal<User | null>>;
    token: ReturnType<typeof signal<string | null>>;
    profile: ReturnType<typeof vi.fn>;
    updateEqGains: ReturnType<typeof vi.fn>;
    clearSession: ReturnType<typeof vi.fn>;
  };
  let component: AppComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<AppComponent>>;
  let player: PlayerService;

  const user: User = {
    id: 'user-1',
    name: 'Alice',
    email: 'alice@example.com',
    createdAt: '2024-01-01T00:00:00.000Z',
    libraryVisibility: 'private',
    chladniQuality: 'high',
    chladniGrainPreset: 'kitchen-salt',
    chladniGrainDensity: 4,
    chladniEquation: 'canvas',
    eqGains: Array(10).fill(0),
  };

  beforeEach(async () => {
    authService = {
      currentUser: signal<User | null>(null),
      token: signal<string | null>(null),
      profile: vi.fn(),
      updateEqGains: vi.fn(),
      clearSession: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authService },
        { provide: AudioTrackService, useValue: { audio: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    player = TestBed.inject(PlayerService);
    vi.spyOn(player, 'prepareAudioAnalysis').mockResolvedValue();
  });

  it('links the ARMONICS logo to the library', () => {
    fixture.detectChanges();

    const logoLink = fixture.nativeElement.querySelector(
      'a.brand',
    ) as HTMLAnchorElement;

    expect(logoLink).not.toBeNull();
    expect(logoLink.getAttribute('href')).toBe('/library');
    expect(logoLink.getAttribute('aria-label')).toBe(
      'Aller à la bibliothèque',
    );
  });

  it('forces full volume and hides volume controls on mobile', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 375,
    });

    try {
      player.setVolume(0.35);
      player.currentAudioTrack.set({
        id: 'track-1',
        title: 'Backing track',
        originalName: 'backing.mp3',
        mimeType: 'audio/mpeg',
        size: 123,
        createdAt: '2024-01-01T00:00:00.000Z',
      });
      fixture.detectChanges();
      component.onWindowResize();
      fixture.detectChanges();

      expect(player.volume()).toBe(1);
      expect(component.isMobile()).toBe(true);
      expect(fixture.nativeElement.querySelector('.player-right .volume-wrap')).toBeNull();

      component.onVolumeChange(0.2);
      expect(player.volume()).toBe(1);

      player.isFullscreen.set(true);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.fullscreen-volume')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: originalWidth,
      });
      component.onWindowResize();
    }
  });

  it('collapses and expands the equalizer in fullscreen', () => {
    player.currentAudioTrack.set({
      id: 'track-1',
      title: 'Backing track',
      originalName: 'backing.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    player.isFullscreen.set(true);
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector(
      '.equalizer-toggle',
    ) as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(
      fixture.nativeElement.querySelector('.equalizer-plot'),
    ).not.toBeNull();

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(
      fixture.nativeElement.querySelector('.equalizer-plot'),
    ).toBeNull();

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(
      fixture.nativeElement.querySelector('.equalizer-plot'),
    ).not.toBeNull();
  });

  it('renders ten gain sliders and updates the response curve as gains change', () => {
    player.currentAudioTrack.set({
      id: 'track-1',
      title: 'Backing track',
      originalName: 'backing.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    player.isFullscreen.set(true);
    fixture.detectChanges();

    const sliders = fixture.nativeElement.querySelectorAll(
      '.equalizer-band input[type="range"]',
    ) as NodeListOf<HTMLInputElement>;
    expect(sliders).toHaveLength(10);
    expect(sliders[0].min).toBe('-12');
    expect(sliders[0].max).toBe('12');
    expect(sliders[0].step).toBe('0.1');
    const curve = fixture.nativeElement.querySelector('.equalizer-curve');
    const bands = fixture.nativeElement.querySelector('.equalizer-bands');
    expect(getComputedStyle(curve).zIndex).toBe('0');
    expect(getComputedStyle(bands).zIndex).toBe('1');
    expect(getComputedStyle(sliders[0]).backgroundColor).toBe(
      'rgba(0, 0, 0, 0)',
    );
    const plotBounds = fixture.nativeElement
      .querySelector('.equalizer-plot')
      .getBoundingClientRect();
    sliders.forEach((slider, index) => {
      const bounds = slider.getBoundingClientRect();
      const curveReferenceX =
        plotBounds.left + plotBounds.width * ((index + 0.5) / sliders.length);
      expect(
        Math.abs(bounds.left + bounds.width / 2 - curveReferenceX),
      ).toBeLessThan(1);
    });
    const initialCurve = fixture.nativeElement
      .querySelector('.equalizer-curve-line')
      .getAttribute('d');
    expect(initialCurve).toContain(' C ');

    sliders[3].value = '0.1';
    sliders[3].dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(player.eqGains()[3]).toBe(0.1);
    expect(
      fixture.nativeElement
        .querySelector('.equalizer-curve-line')
        .getAttribute('d'),
    ).not.toBe(initialCurve);

    authService.currentUser.set({
      ...user,
      eqGains: [0, 0, 0, 0.1, ...Array(6).fill(0)],
    });
    authService.updateEqGains.mockReturnValue(of(user));
    fixture.detectChanges();
    sliders[3].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();
    expect(player.eqGains()[3]).toBe(0);
    expect(authService.updateEqGains).toHaveBeenCalledWith(
      Array(10).fill(0),
    );
  });

  it('lets the user type and save a gain from its displayed value', () => {
    authService.currentUser.set(user);
    authService.updateEqGains.mockReturnValue(
      of({ ...user, eqGains: [2.3, ...Array(9).fill(0)] }),
    );
    player.currentAudioTrack.set({
      id: 'track-1',
      title: 'Backing track',
      originalName: 'backing.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    player.isFullscreen.set(true);
    fixture.detectChanges();
    const valueInput = fixture.nativeElement.querySelector(
      '.equalizer-gain input',
    ) as HTMLInputElement;
    valueInput.value = '2.3';
    valueInput.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();

    expect(player.eqGains()[0]).toBe(2.3);
    expect(authService.updateEqGains).toHaveBeenCalledWith([
      2.3,
      ...Array(9).fill(0),
    ]);
  });

  it('keeps the Chladni settings menu below the fullscreen panel top', () => {
    player.currentAudioTrack.set({
      id: 'track-1',
      title: 'Backing track',
      originalName: 'backing.mp3',
      mimeType: 'audio/mpeg',
      size: 123,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    player.isFullscreen.set(true);
    player.visualizationMode.set('chladni');
    component.visualizationMenuOpen.set(true);
    fixture.detectChanges();

    const panelTop = (
      fixture.nativeElement.querySelector('.fullscreen-panel') as HTMLElement
    ).getBoundingClientRect().top;
    const menuTop = (
      fixture.nativeElement.querySelector('.chladni-menu') as HTMLElement
    ).getBoundingClientRect().top;

    expect(menuTop).toBeGreaterThanOrEqual(panelTop);
  });

  it('saves the current band gains to the authenticated profile', () => {
    authService.currentUser.set(user);
    authService.updateEqGains.mockReturnValue(
      of({ ...user, eqGains: [-3, ...Array(9).fill(0)] }),
    );
    fixture.detectChanges();
    player.setEqGain(0, -3);

    component.saveEqGains();

    expect(authService.updateEqGains).toHaveBeenCalledWith([
      -3,
      ...Array(9).fill(0),
    ]);
    expect(component.eqSaving()).toBe(false);
  });

  it('shows the API error detail when saving profile gains fails', () => {
    authService.currentUser.set(user);
    authService.updateEqGains.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { message: 'Données EQ invalides' },
          }),
      ),
    );
    fixture.detectChanges();

    component.saveEqGains();

    expect(component.eqError()).toBe('Données EQ invalides');
  });
});
