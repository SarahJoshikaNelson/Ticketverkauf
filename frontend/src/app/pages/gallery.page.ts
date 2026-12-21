import { NgTemplateOutlet } from '@angular/common';
import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { ModalService } from '../core/modal.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { ALBUMS, MEMORIES, PHOTO_CREDIT } from './memories';
import { PREVIEW_HEIGHTS } from './preview-heights';

type Photo = (typeof MEMORIES)[number] & { height: number };

// Alternate large pairs and smaller sets. Tall photos share a row with more
// neighbours, using each photo's aspect ratio as its share of the row width.
function photoRows(photos: Photo[]) {
  const rows: { photos: Photo[]; landscapeTrio: boolean }[] = [];
  let start = 0;
  while (start < photos.length) {
    const pair = rows.length % 3 === 2 || photos.length - start === 4;
    const row = photos.slice(start, start + (pair ? 2 : 3));
    start += row.length;
    // Aim for the combined width of two landscape photos, allowing for rounding.
    let width = row.reduce((sum, photo) => sum + 600 / photo.height, 0);
    while (start < photos.length && (width < 2.9 || photos.length - start === 1)) {
      const next = photos[start++];
      row.push(next);
      width += 600 / next.height;
    }
    rows.push({ photos: row, landscapeTrio: row.length === 3 && row.every((m) => m.height < 600) });
  }
  return rows;
}

@Component({
  selector: 'ball-gallery-page',
  imports: [HeaderComponent, FooterComponent, NgTemplateOutlet],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="gallery" />
    <main class="container" id="main">
      <div class="page-head">
        <span class="eyebrow">Ein Blick in den Rückspiegel</span>
        <h1>Erinnerungen mit <span class="serif">Vollgas.</span></h1>
        <p>Maturaball der HTL Leonding am 6. März 2026 · Fotos von {{ photoCredit }}</p>
      </div>
      <!-- A button press discards unconfirmed input before blur, so it only changes one page. -->
      <ng-template #pagination let-target="target">
        <div>
          <button
            class="button light compact"
            [disabled]="!page()"
            (pointerdown)="picker.valueAsNumber = page() + 1"
            (click)="changePage(page() - 1, target)"
          >
            Zurück
          </button>
          <label>
            Seite
            <input
              #picker
              type="number"
              inputmode="numeric"
              min="1"
              [max]="pageCount()"
              step="1"
              [value]="page() + 1"
              [disabled]="pageCount() === 1"
              (focus)="picker.select()"
              (keydown.enter)="confirmPage(picker, target)"
              (blur)="confirmPage(picker, target)"
            />
            von {{ pageCount() }}
          </label>
          <button
            class="button light compact"
            [disabled]="page() + 1 >= pageCount()"
            (pointerdown)="picker.valueAsNumber = page() + 1"
            (click)="changePage(page() + 1, target)"
          >
            Weiter
          </button>
        </div>
      </ng-template>
      <nav class="photo-pages" aria-label="Fotoseiten oben">
        <label
          >Album
          <select #album (change)="selectAlbum(album.value)">
            <option value="">Alle Fotos ({{ memories.length }})</option>
            @for (item of albums; track item.id) {
              <option [value]="item.title">{{ item.title }} ({{ item.count }})</option>
            }
          </select>
        </label>
        <ng-container [ngTemplateOutlet]="pagination" />
      </nav>
      <div class="gallery-grid" #grid>
        @for (group of groups(); track group.title) {
          <section class="photo-album" [attr.aria-label]="group.title">
            @if (!selectedAlbum()) {
              <h2>{{ group.title }}</h2>
            }
            @for (row of group.rows; track row.photos[0].id) {
              <div class="photo-row" [class.landscape-trio]="row.landscapeTrio">
                @for (m of row.photos; track m.id) {
                  <button
                    class="gallery-photo"
                    [class.portrait]="m.height > 600"
                    [style.--photo-ratio]="600 / m.height"
                    (click)="
                      modal.open({ kind: 'memory', index: m.index, albumOnly: !!selectedAlbum() })
                    "
                    [attr.aria-label]="m.alt + ' öffnen'"
                  >
                    <img
                      [src]="m.preview"
                      [attr.srcset]="m.preview + ' 600w, ' + m.file + ' 1600w'"
                      sizes="auto, (max-width: 650px) 100vw, (max-width: 1280px) 50vw, 640px"
                      width="600"
                      [height]="m.height"
                      [alt]="m.alt"
                      loading="lazy"
                      decoding="async"
                    />
                  </button>
                }
              </div>
            }
          </section>
        }
        <nav class="photo-pages" aria-label="Fotoseiten unten">
          <ng-container
            [ngTemplateOutlet]="pagination"
            [ngTemplateOutletContext]="{ target: grid }"
          />
        </nav>
      </div>
      <section class="faq">
        <h2 style="font-size:2rem">Gut zu wissen.</h2>
        <details>
          <summary>Darf ich die Fotos weiterverwenden?</summary>
          <p>Bitte kläre die Nutzung vorab mit {{ photoCredit }} und den abgebildeten Personen.</p>
        </details>
        <details>
          <summary>Wie kann ich ein Foto entfernen lassen?</summary>
          <p>
            Schreib dem Ballkomitee über „Support per E-Mail“ unten auf der Seite. Gib bitte das
            Album und die Fotonummer an.
          </p>
        </details>
      </section>
    </main>
    <ball-footer />
  `,
})
export class GalleryPage {
  private readonly injector = inject(Injector);
  readonly modal = inject(ModalService);
  readonly photoCredit = PHOTO_CREDIT;
  readonly memories = MEMORIES;
  readonly albums = ALBUMS;
  readonly selectedAlbum = signal('');
  readonly pageSize = 24;
  readonly page = signal(0);
  readonly filtered = computed(() => {
    const album = this.selectedAlbum();
    return album ? MEMORIES.filter((m) => m.title === album) : MEMORIES;
  });
  readonly pageCount = computed(() => Math.ceil(this.filtered().length / this.pageSize));
  readonly visible = computed(() => {
    const start = this.page() * this.pageSize;
    return this.filtered().slice(start, start + this.pageSize);
  });

  readonly groups = computed(() => {
    const albums = new Map<string, Photo[]>();
    for (const photo of this.visible()) {
      if (!albums.has(photo.title)) albums.set(photo.title, []);
      albums.get(photo.title)!.push({ ...photo, height: PREVIEW_HEIGHTS[photo.id] ?? 400 });
    }
    return Array.from(albums, ([title, photos]) => ({ title, rows: photoRows(photos) }));
  });

  selectAlbum(title: string) {
    this.selectedAlbum.set(title);
    this.page.set(0);
  }

  confirmPage(input: HTMLInputElement, grid?: HTMLElement) {
    const number = input.valueAsNumber;
    if (Number.isInteger(number) && number >= 1 && number <= this.pageCount()) {
      this.changePage(number - 1, grid);
    }
    input.valueAsNumber = this.page() + 1;
  }

  changePage(index: number, grid?: HTMLElement) {
    if (index < 0 || index >= this.pageCount() || index === this.page()) return;
    this.page.set(index);
    if (!grid) return;
    afterNextRender(
      () => {
        grid.scrollIntoView({ block: 'start' });
        grid.querySelector<HTMLButtonElement>('.gallery-photo')?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
