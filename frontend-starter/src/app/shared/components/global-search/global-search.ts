import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-global-search',
  templateUrl: './global-search.html',
  styleUrl: './global-search.css',
})
export class GlobalSearchComponent {
  private readonly router = inject(Router);
  readonly query = signal('');

  search(event: Event): void {
    event.preventDefault();
    const query = this.query().trim();
    if (!query) return;

    void this.router.navigate(['/search'], {
      queryParams: { q: query },
    });
  }
}
