import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ModalHostComponent } from '../modal-host.component';
import { GalleryPage } from './gallery.page';
import { FEATURED, MEMORIES } from './memories';

describe('Rückblick', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([])] });
  });

  it('covers the entire photo set once and links the highlights to the right originals', () => {
    expect(MEMORIES).toHaveLength(1065);
    expect(new Set(MEMORIES.map((m) => m.file)).size).toBe(1065);
    expect(FEATURED.map(({ title, index }) => [title, MEMORIES[index].id])).toEqual([
      ['Reportage', '5-95'],
      ['Eröffnungstanz', '1-192'],
      ['Mitternachtseinlage', '4-245'],
    ]);
    for (const photo of FEATURED) {
      expect(MEMORIES[photo.index].file).toBe(photo.file);
      expect(MEMORIES[photo.index].preview).toBe(photo.preview);
    }
  });

  it('shows only one page of previews and resets the page when changing albums', () => {
    const fixture = TestBed.createComponent(GalleryPage);
    const gallery = fixture.componentInstance;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.gallery-grid img')).toHaveLength(24);
    const grid: HTMLElement = fixture.nativeElement.querySelector('.gallery-grid');
    expect(gallery.pageCount()).toBe(45);
    gallery.page.set(44);
    fixture.detectChanges();
    expect(grid.querySelector('.photo-pages')).not.toBeNull();
    expect(grid.nextElementSibling?.classList.contains('faq')).toBe(true);
    expect(gallery.visible()).toHaveLength(9);
    expect(gallery.visible().at(-1)).toBe(MEMORIES.at(-1));
    gallery.selectAlbum('Klassenfotos');
    expect(gallery.page()).toBe(0);
    expect(gallery.pageCount()).toBe(1);
    expect(gallery.visible()).toHaveLength(21);
  });

  it('syncs both navigations and focuses the new photos only when paging from below', () => {
    const fixture = TestBed.createComponent(GalleryPage);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const grid = root.querySelector<HTMLElement>('.gallery-grid')!;
    let scrolls = 0;
    grid.scrollIntoView = () => scrolls++;
    const [top, bottom] = root.querySelectorAll('nav.photo-pages');
    expect(top.getAttribute('aria-label')).not.toBe(bottom.getAttribute('aria-label'));
    const [prev, next] = bottom.querySelectorAll('button');
    const pagePickers = root.querySelectorAll<HTMLInputElement>('.photo-pages input[type=number]');
    expect(prev.disabled).toBe(true);
    top.querySelectorAll('button')[1].click();
    fixture.detectChanges();
    expect(pagePickers[1].value).toBe('2');
    expect(scrolls).toBe(0);
    pagePickers[1].focus();
    pagePickers[1].value = '4';
    pagePickers[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(pagePickers[0].value).toBe('2');
    pagePickers[1].value = '45';
    pagePickers[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(pagePickers[0].value).toBe('45');
    expect(next.disabled).toBe(true);
    expect(prev.disabled).toBe(false);
    expect(scrolls).toBe(1);
    expect(document.activeElement).toBe(grid.querySelector('.gallery-photo'));
    prev.click();
    fixture.detectChanges();
    expect(pagePickers[0].value).toBe('44');

    fixture.componentInstance.selectAlbum('Reportage');
    fixture.detectChanges();
    next.click();
    fixture.detectChanges();
    expect(pagePickers[0].max).toBe('8');
    expect(pagePickers[1].value).toBe('2');
    expect(grid.querySelector('img')?.alt).toBe('Reportage, Foto 25');
  });

  it('commits typed numbers on blur, resets invalid input and avoids a double step', () => {
    const fixture = TestBed.createComponent(GalleryPage);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const [top, bottom] = root.querySelectorAll<HTMLInputElement>('.photo-pages input');
    expect(top.min).toBe('1');
    expect(top.max).toBe('45');
    expect(top.step).toBe('1');
    expect(top.inputMode).toBe('numeric');
    expect(root.querySelectorAll('.photo-pages select')).toHaveLength(1);
    top.value = '12';
    top.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(bottom.value).toBe('12');
    for (const invalid of ['', '0', '-1', '46', '3.5']) {
      top.value = invalid;
      top.dispatchEvent(new Event('blur'));
      expect(top.value).toBe('12');
    }
    top.value = '33';
    const next = root.querySelectorAll<HTMLButtonElement>('.photo-pages button')[1];
    next.dispatchEvent(new Event('pointerdown'));
    top.dispatchEvent(new Event('blur'));
    next.click();
    fixture.detectChanges();
    expect(bottom.value).toBe('13');
    fixture.componentInstance.selectAlbum('Klassenfotos');
    fixture.detectChanges();
    expect(top.value).toBe('1');
    expect(bottom.disabled).toBe(true);
  });

  it('keeps every album and page in order when arranging each row', () => {
    const gallery = TestBed.createComponent(GalleryPage).componentInstance;
    for (const album of ['', ...gallery.albums.map((item) => item.title)]) {
      gallery.selectAlbum(album);
      const pages = Array.from({ length: gallery.pageCount() }, (_, i) => i);
      const ids = pages.flatMap((page) => {
        gallery.page.set(page);
        return gallery
          .groups()
          .flatMap((group) => group.rows.flatMap((row) => row.photos.map((photo) => photo.id)));
      });
      expect(ids).toEqual(gallery.filtered().map((photo) => photo.id));
    }
  });

  it('reserves the original image proportions and labels each album only once', () => {
    const fixture = TestBed.createComponent(GalleryPage);
    fixture.detectChanges();
    const grid: HTMLElement = fixture.nativeElement.querySelector('.gallery-grid');
    expect(grid.querySelectorAll('h2')).toHaveLength(1);
    expect(grid.querySelectorAll('.memory-caption')).toHaveLength(0);
    const images = grid.querySelectorAll('img');
    expect(images[0].width).toBe(600);
    expect(images[0].height).toBe(400);
    expect(images[17].height).toBe(900);
    expect(images[17].srcset).toContain(MEMORIES[17].file + ' 1600w');
    fixture.componentInstance.page.set(11);
    fixture.detectChanges();
    expect([...grid.querySelectorAll('h2')].map((heading) => heading.textContent)).toEqual([
      'Eröffnung & Auftanzen',
      'Klassenfotos',
      'Klassenvorstellung',
    ]);
    grid.querySelectorAll('button')[2].click();
    expect(fixture.componentInstance.modal.state()).toMatchObject({ kind: 'memory', index: 266 });
    fixture.componentInstance.modal.close();
  });

  it('wraps within an album or across the whole gallery, depending on the filter', () => {
    const host = TestBed.createComponent(ModalHostComponent).componentInstance;
    const first = MEMORIES.find((m) => m.title === 'Klassenfotos')!;
    host.modal.open({ kind: 'memory', index: first.index, albumOnly: true });
    host.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(host.modal.state()).toMatchObject({ index: first.index + 20 });
    host.stepPhoto(1);
    expect(host.modal.state()).toMatchObject({ index: first.index });
    host.modal.open({ kind: 'memory', index: 0 });
    host.stepPhoto(-1);
    expect(host.modal.state()).toMatchObject({ index: MEMORIES.length - 1 });
    host.modal.close();
  });
});
