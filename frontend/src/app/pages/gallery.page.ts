import { Component, inject } from '@angular/core';
import { ModalService } from '../core/modal.service';
import { FooterComponent } from '../layout/footer.component';
import { HeaderComponent } from '../layout/header.component';
import { MEMORIES } from './memories';

@Component({
  selector: 'ball-gallery-page',
  imports: [HeaderComponent, FooterComponent],
  host: { style: 'display: contents' },
  template: `
    <ball-header active="gallery" />
    <main class="container" id="main">
      <div class="page-head"><span class="eyebrow">Ein Blick in den Rückspiegel</span><h1>Erinnerungen mit <span class="serif">Vollgas.</span></h1><p>Der Platz für die schönsten Fotos unseres letzten Maturaballs. Bis die freigegebenen Originalbilder vorliegen, zeigen wir eigene Illustrationen.</p><div class="notice">Alle drei Motive sind Illustrationsplatzhalter. Sie zeigen keine tatsächlichen Gäste oder Säle des letzten Balls. Die spätere Fotogalerie benötigt freigegebene Bilder und die Nennung der Fotograf:innen.</div></div>
      <div class="gallery-grid">
        @for (m of memories; track m.file; let i = $index) {
          <button class="memory-card" (click)="modal.open({ kind: 'memory', index: i })" [attr.aria-label]="m.title + ' – Illustrationsvorschau öffnen'"><img [src]="'assets/' + m.file" alt="Eigene Illustration eines festlichen Ballabends – kein Foto des letzten Balls" loading="lazy"><span class="memory-placeholder">Illustrationsvorschau</span><span class="memory-caption"><strong>{{ m.title }}</strong><small>{{ m.sub }}</small></span></button>
        }
      </div>
      <section class="faq">
        <h2 style="font-size:2rem">Gut zu wissen.</h2>
        <details><summary>Wann kommen die echten Ballfotos?</summary><p>Sobald das Ballkomitee freigegebene Fotos und die zugehörigen Bildnachweise bereitstellt, können die Platzhalter ersetzt werden.</p></details>
        <details><summary>Darf ich die späteren Ballfotos weiterverwenden?</summary><p>Bei der echten Galerie werden die jeweiligen Nutzungsbedingungen der Fotograf:innen und die Hinweise zum Umgang mit Personenaufnahmen ergänzt.</p></details>
      </section>
    </main>
    <ball-footer />
  `,
})
export class GalleryPage {
  readonly modal = inject(ModalService);
  readonly memories = MEMORIES;
}
