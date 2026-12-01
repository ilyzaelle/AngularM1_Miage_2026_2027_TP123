import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NavigationHistoryService } from './navigation-history.service';

describe('NavigationHistoryService', () => {
  let events: Subject<NavigationEnd>;
  let router: {
    events: Subject<NavigationEnd>;
    getCurrentNavigation: ReturnType<typeof vi.fn>;
    navigateByUrl: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorage.clear();
    events = new Subject<NavigationEnd>();
    router = {
      events,
      getCurrentNavigation: vi.fn().mockReturnValue(null),
      navigateByUrl: vi.fn().mockResolvedValue(true),
    };
    TestBed.configureTestingModule({
      providers: [
        NavigationHistoryService,
        { provide: Router, useValue: router },
      ],
    });
  });

  it('persists at most 20 visits, keeping repeated pages as separate visits', () => {
    const history = TestBed.inject(NavigationHistoryService);
    const visits = ['/library', '/search?q=first', '/library'];
    for (let index = 3; index < 23; index += 1) {
      visits.push(`/page/${index}`);
    }

    visits.forEach((url, index) => {
      events.next(new NavigationEnd(index, url, url));
    });

    expect(history.entries()).toHaveLength(20);
    expect(history.entries()[0]).toBe('/page/3');
    expect(history.entries().at(-1)).toBe('/page/22');
    expect(history.canGoBack()).toBe(false);
    expect(JSON.parse(localStorage.getItem('armonics.navigation-history') ?? '{}')).toEqual({
      entries: history.entries(),
      index: 19,
    });
  });

  it('only enables back while following public details opened from search', () => {
    const history = TestBed.inject(NavigationHistoryService);

    events.next(new NavigationEnd(1, '/search?q=music', '/search?q=music'));
    expect(history.canGoBack()).toBe(false);

    events.next(new NavigationEnd(2, '/profiles/abc', '/profiles/abc'));
    expect(history.canGoBack()).toBe(true);

    events.next(new NavigationEnd(3, '/playlists/123', '/playlists/123'));
    expect(history.canGoBack()).toBe(true);

    events.next(new NavigationEnd(4, '/search?q=music', '/search?q=music'));
    expect(history.canGoBack()).toBe(false);

    events.next(new NavigationEnd(5, '/library', '/library'));
    events.next(new NavigationEnd(6, '/playlists/123', '/playlists/123'));
    expect(history.canGoBack()).toBe(false);
  });

  it('uses the saved visit list when going back', () => {
    const history = TestBed.inject(NavigationHistoryService);
    events.next(new NavigationEnd(1, '/search?q=first', '/search?q=first'));
    events.next(new NavigationEnd(2, '/profiles/abc', '/profiles/abc'));

    history.goBack();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/search?q=first', {
      replaceUrl: true,
    });
    events.next(new NavigationEnd(3, '/search?q=first', '/search?q=first'));
    expect(history.currentIndex()).toBe(0);
    expect(history.entries()).toEqual(['/search?q=first', '/profiles/abc']);
  });
});
