import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../shared/services/auth.service';
import { PlayerService } from '../../shared/services/player.service';
import { ProfilePageComponent } from './profile-page';

describe('ProfilePageComponent', () => {
  let fixture: ComponentFixture<ProfilePageComponent>;
  let component: ProfilePageComponent;
  let playerService: { resetPlayback: ReturnType<typeof vi.fn> };
  let authService: {
    currentUser: any;
    profile: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    clearSession: ReturnType<typeof vi.fn>;
  };
  let router: Router;

  beforeEach(async () => {
    authService = {
      currentUser: { value: null },
      profile: vi.fn(),
      update: vi.fn(),
      clearSession: vi.fn(),
    };
    playerService = { resetPlayback: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ProfilePageComponent, RouterModule.forRoot([])],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: PlayerService, useValue: playerService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfilePageComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load the profile on init', () => {
    authService.profile.mockReturnValue(
      of({ id: '1', name: 'Alice', email: 'alice@example.com', createdAt: '2024-01-01T00:00:00.000Z', libraryVisibility: 'private' }),
    );

    component.ngOnInit();

    expect(authService.profile).toHaveBeenCalled();
    expect(component.form.value.name).toBe('Alice');
    expect(Object.keys(component.form.controls)).toEqual(['name', 'libraryVisibility']);
  });

  it('should update the profile name and show a success message', () => {
    authService.update.mockReturnValue(
      of({ id: '1', name: 'Alicia', email: 'alice@example.com', createdAt: '2024-01-01T00:00:00.000Z', libraryVisibility: 'private' }),
    );

    component.form.patchValue({ name: 'Alicia' });
    component.save();

    expect(authService.update).toHaveBeenCalledWith(
      'Alicia',
      undefined,
      undefined,
      undefined,
      undefined,
      'private',
    );
    expect(component.success()).toBe('Votre profil a bien été mis à jour.');
  });

  it('should save the global library visibility preference', () => {
    authService.update.mockReturnValue(
      of({
        id: '1',
        name: 'Alice',
        email: 'alice@example.com',
        createdAt: '2024-01-01T00:00:00.000Z',
        libraryVisibility: 'public',
      }),
    );
    component.form.patchValue({ name: 'Alice', libraryVisibility: 'public' });

    component.save();

    expect(authService.update).toHaveBeenCalledWith(
      'Alice',
      undefined,
      undefined,
      undefined,
      undefined,
      'public',
    );
  });

  it('should clear session and redirect on profile load error', () => {
    authService.profile.mockReturnValue(throwError(() => new Error('boom')));

    component.load();

    expect(authService.clearSession).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('should log out and reset playback', () => {
    component.logout();

    expect(authService.clearSession).toHaveBeenCalled();
    expect(playerService.resetPlayback).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
