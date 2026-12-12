import { Component, DestroyRef, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { scrollTop } from './core/format';
import { ModalService } from './core/modal.service';
import { ToastService } from './core/toast.service';
import { ModalHostComponent } from './modal-host.component';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ModalHostComponent],
  host: { style: 'display: contents' },
  template: `
    <router-outlet />
    <div id="modal-root"><ball-modal-host /></div>
    <div id="toast" role="status" aria-live="polite" [class.visible]="toast.visible()">{{ toast.message() }}</div>
  `,
})
export class App {
  readonly toast = inject(ToastService);

  constructor() {
    const modal = inject(ModalService);
    let first = true;
    // Like the prototype's hashchange handler: close dialogs, jump to top, move focus to <main>.
    const sub = inject(Router)
      .events.pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => {
        if (first) {
          first = false;
          return;
        }
        modal.close();
        scrollTop();
        const main = document.getElementById('main');
        main?.setAttribute('tabindex', '-1');
        main?.focus({ preventScroll: true });
      });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }
}
