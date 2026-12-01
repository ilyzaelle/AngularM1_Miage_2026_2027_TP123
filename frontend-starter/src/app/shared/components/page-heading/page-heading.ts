import { Component, input } from '@angular/core';

@Component({
  selector: 'app-page-heading',
  templateUrl: './page-heading.html',
  styleUrl: './page-heading.css',
})
export class PageHeadingComponent {
  readonly firstLine = input.required<string>();
  readonly secondLine = input.required<string>();
  readonly thirdLine = input.required<string>();
}
