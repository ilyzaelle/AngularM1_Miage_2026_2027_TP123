import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PageHeadingComponent } from './page-heading';

describe('PageHeadingComponent', () => {
  let fixture: ComponentFixture<PageHeadingComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PageHeadingComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(PageHeadingComponent);
    fixture.componentRef.setInput('firstLine', 'MA BIBLIOTHÈQUE');
    fixture.componentRef.setInput('secondLine', 'Bibliothèque');
    fixture.componentRef.setInput('thirdLine', 'Importez et écoutez vos morceaux.');
    fixture.detectChanges();
  });

  it('renders the three heading lines in order', () => {
    const heading = fixture.nativeElement.querySelector('.page-heading');
    expect(heading.children[0].textContent).toContain('MA BIBLIOTHÈQUE');
    expect(heading.children[1].textContent).toContain('Bibliothèque');
    expect(heading.children[2].textContent).toContain('Importez et écoutez vos morceaux.');
  });
});
