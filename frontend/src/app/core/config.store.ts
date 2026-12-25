import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { dateAtTime, viennaDatePlusDays } from './format';
import { AppConfig, PresaleStatus, SaleMode } from './models';

/** Used when the backend cannot be reached (also in SUPPORT_EMAIL's own fallback). */
export const SUPPORT_EMAIL_FALLBACK = 'nelsonsarahjoshika@gmail.com';

/**
 * Public settings from `GET config`: presale window, support contact, payment deadline. Loaded once
 * on app start; the presale status is re-evaluated every 30 s, so a page left open flips at the
 * exact start/end. The backend enforces the window on its own.
 */
@Injectable({ providedIn: 'root' })
export class ConfigStore {
  private readonly api = inject(ApiService);
  readonly data = signal<AppConfig | null>(null);
  private readonly now = signal(Date.now());
  private ticker: ReturnType<typeof setInterval> | undefined;

  readonly supportEmail = computed(() => this.data()?.supportEmail || SUPPORT_EMAIL_FALLBACK);
  readonly deadlineDays = computed(() => this.data()?.paymentDeadlineDays ?? 7);
  readonly issuer = computed(
    () => this.data()?.keycloakIssuer ?? 'https://auth-dev.htl-leonding.ac.at/realms/htl-leonding',
  );
  readonly clientId = computed(
    () => this.data()?.keycloakClientId ?? 'maturaball-ticketverwaltung-frontend',
  );

  /** Who may buy right now (switched in the admin panel). */
  readonly saleMode = computed<SaleMode>(() => this.data()?.saleMode ?? 'PUBLIC');

  readonly presaleStatus = computed<PresaleStatus>(() => {
    const d = this.data();
    if (!d) return 'ACTIVE';
    const now = this.now();
    if (d.presaleStart && now < Date.parse(d.presaleStart)) return 'NOT_STARTED';
    if (d.presaleEnd && now >= Date.parse(d.presaleEnd)) return 'ENDED';
    return 'ACTIVE';
  });
  readonly open = computed(() => this.presaleStatus() === 'ACTIVE');
  /** Why ordering is not possible right now (`null` while the presale is open). */
  readonly presaleMessage = computed(() => {
    const d = this.data();
    switch (this.presaleStatus()) {
      case 'NOT_STARTED':
        return `Der Online-Vorverkauf startet am ${dateAtTime(d!.presaleStart!)}. Bis dahin kannst du dich schon umsehen.`;
      case 'ENDED':
        return 'Der Online-Vorverkauf ist geschlossen. Falls noch Karten übrig sind, gibt es sie gegebenenfalls an der Abendkassa.';
      default:
        return null;
    }
  });
  /** Short button label while closed. */
  readonly closedLabel = computed(() =>
    this.presaleStatus() === 'NOT_STARTED' ? 'Vorverkauf startet bald' : 'Vorverkauf geschlossen',
  );

  /** Payment due date if reserved right now (the backend uses the order's reservation time). */
  dueDateIfReservedNow(): string {
    return viennaDatePlusDays(this.now(), this.deadlineDays());
  }

  /** Never rejects: without the backend the defaults apply (presale open, fallback support address). */
  async load(): Promise<void> {
    try {
      this.data.set(await this.api.config());
    } catch {
      // keep defaults
    }
    this.now.set(Date.now());
    this.ticker ??= setInterval(() => this.now.set(Date.now()), 30_000);
  }
}
