import { Injectable, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService, NETWORK_ERROR_MESSAGE } from './api.service';
import { Mail } from './models';
import { SessionService } from './session.service';
import { ToastService } from './toast.service';

export type ModalState =
  | { kind: 'login' }
  | { kind: 'login-mail'; mail: Mail }
  | { kind: 'inbox'; mails: Mail[] }
  | { kind: 'legal'; tab: 'privacy' | 'imprint' }
  | { kind: 'admin-order'; id: string }
  | { kind: 'payment-confirm'; id: string }
  | { kind: 'cancel-confirm'; id: string }
  | { kind: 'memory'; index: number }
  | { kind: 'reset' };

/** Single dialog slot rendered into #modal-root, with the prototype's focus handling. */
@Injectable({ providedIn: 'root' })
export class ModalService {
  private readonly injector = inject(Injector);
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);

  readonly state = signal<ModalState | null>(null);
  readonly wide = computed(() => ['legal', 'memory'].includes(this.state()?.kind ?? ''));
  /** Where a completed student login continues: the account page or the checkout step. */
  loginPurpose: 'account' | 'checkout' = 'account';
  private priorFocus: HTMLElement | null = null;

  open(state: ModalState): void {
    if (!this.state()) this.priorFocus = document.activeElement as HTMLElement | null;
    this.state.set(state);
    document.body.style.overflow = 'hidden';
    afterNextRender(
      () => document.getElementById('modal-root')?.querySelector<HTMLElement>('input,button,a,select')?.focus(),
      { injector: this.injector },
    );
  }

  close(): void {
    const wasOpen = !!this.state();
    this.state.set(null);
    document.body.style.overflow = '';
    if (wasOpen && this.priorFocus?.isConnected) this.priorFocus.focus();
  }

  openLogin(purpose: 'account' | 'checkout' = 'account'): void {
    this.loginPurpose = purpose;
    this.open({ kind: 'login' });
  }

  /** Mails for the orders and login links created in this browser, newest first. */
  async openInbox(): Promise<void> {
    try {
      const mails = await this.api.mails(this.session.loginMailIds(), this.session.orderIds());
      this.open({ kind: 'inbox', mails: mails.slice().reverse() });
    } catch (err) {
      this.toast.show(ApiError.from(err).status === 0 ? NETWORK_ERROR_MESSAGE : ApiError.from(err).message);
    }
  }
}
