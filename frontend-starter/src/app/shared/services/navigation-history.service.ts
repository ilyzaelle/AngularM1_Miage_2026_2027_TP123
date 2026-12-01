import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

interface StoredNavigationHistory {
  entries: string[];
  index: number;
}

const HISTORY_STORAGE_KEY = 'armonics.navigation-history';
const MAX_HISTORY_ENTRIES = 20;

@Injectable({ providedIn: 'root' })
export class NavigationHistoryService {
  private readonly router = inject(Router);
  private pendingIndex: number | null = null;

  readonly entries = signal<string[]>([]);
  readonly currentIndex = signal(-1);
  readonly canGoBack = computed(() => {
    const entries = this.entries();
    const currentIndex = this.currentIndex();
    if (!this.isPublicDetailPage(entries[currentIndex])) return false;

    for (let index = currentIndex - 1; index >= 0; index -= 1) {
      const url = entries[index];
      if (this.isSearchPage(url)) return true;
      if (!this.isPublicDetailPage(url)) return false;
    }

    return false;
  });

  constructor() {
    this.restore();
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => this.recordNavigation(event.urlAfterRedirects));
  }

  goBack(): void {
    if (!this.canGoBack()) return;

    const targetIndex = this.currentIndex() - 1;
    this.pendingIndex = targetIndex;
    void this.router
      .navigateByUrl(this.entries()[targetIndex], { replaceUrl: true })
      .then((navigated) => {
        if (!navigated) this.pendingIndex = null;
      })
      .catch((error: unknown) => {
        this.pendingIndex = null;
        console.error('[NavigationHistory] Retour impossible', error);
      });
  }

  private recordNavigation(url: string): void {
    if (this.pendingIndex !== null) {
      this.currentIndex.set(this.pendingIndex);
      this.pendingIndex = null;
      this.persist();
      return;
    }

    const navigation = this.router.getCurrentNavigation();
    if (navigation?.trigger === 'popstate') {
      const entries = this.entries();
      const index = entries
        .slice(0, this.currentIndex())
        .lastIndexOf(url);
      const nextIndex =
        index >= 0 ? index : entries.indexOf(url, this.currentIndex() + 1);
      if (nextIndex >= 0) {
        this.currentIndex.set(nextIndex);
        this.persist();
        return;
      }
    }

    const entries = this.entries();
    const currentIndex = this.currentIndex();
    if (entries[currentIndex] === url) return;

    const nextEntries = [...entries.slice(0, currentIndex + 1), url].slice(
      -MAX_HISTORY_ENTRIES,
    );
    this.entries.set(nextEntries);
    this.currentIndex.set(nextEntries.length - 1);
    this.persist();
  }

  private isSearchPage(url: string | undefined): boolean {
    return url?.split(/[?#]/, 1)[0] === '/search';
  }

  private isPublicDetailPage(url: string | undefined): boolean {
    const path = url?.split(/[?#]/, 1)[0] ?? '';
    return /^\/(profiles|playlists)\/[^/]+$/.test(path);
  }

  private restore(): void {
    try {
      const stored = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!stored) return;

      const parsed: unknown = JSON.parse(stored);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('entries' in parsed) ||
        !Array.isArray(parsed.entries) ||
        !('index' in parsed) ||
        typeof parsed.index !== 'number'
      ) {
        console.error('[NavigationHistory] Historique local invalide');
        return;
      }

      const validEntries = parsed.entries.filter(
        (entry): entry is string =>
          typeof entry === 'string' && entry.startsWith('/') && !entry.startsWith('//'),
      );
      const start = Math.max(0, validEntries.length - MAX_HISTORY_ENTRIES);
      const entries = validEntries.slice(start);
      const index = Math.min(
        entries.length - 1,
        Math.max(-1, Math.trunc(parsed.index) - start),
      );
      this.entries.set(entries);
      this.currentIndex.set(index);
    } catch (error) {
      console.error('[NavigationHistory] Lecture de l’historique impossible', error);
    }
  }

  private persist(): void {
    try {
      const value: StoredNavigationHistory = {
        entries: this.entries(),
        index: this.currentIndex(),
      };
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(value));
    } catch (error) {
      console.error('[NavigationHistory] Enregistrement de l’historique impossible', error);
    }
  }
}
