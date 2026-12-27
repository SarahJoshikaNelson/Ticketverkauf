import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ConfigStore } from '../core/config.store';
import { InventoryStore } from '../core/inventory.store';
import { SaleMode } from '../core/models';
import { PresaleStore } from '../core/presale.store';
import { inventoryFor } from '../core/testing/seed-data';
import { HomePage } from './home.page';

const text = (n: Element) => n.textContent!.replace(/\s+/g, ' ').trim();

describe('Startseite', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.inject(InventoryStore).data.set(inventoryFor([]));
  });

  function render(saleMode: SaleMode) {
    TestBed.inject(ConfigStore).data.set({
      presaleStatus: 'ACTIVE',
      supportEmail: 'support@example.invalid',
      paymentDeadlineDays: 7,
      keycloakIssuer: 'https://issuer.example.invalid',
      keycloakClientId: 'client',
      saleMode,
    });
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('"bald verfügbar": ticket sale starts soon, the Vorball can already be bought', () => {
    const el = render('COMING_SOON');
    expect(text(el.querySelector('.sale-soon')!)).toContain(
      'Der Ticketverkauf für den Maturaball startet bald.',
    );
    expect(el.querySelector('.vorball-teaser a')?.getAttribute('href')).toBe('#vorball');
    expect(el.querySelector('.hero-buttons a')?.getAttribute('href')).toBe('#vorball');
    // Prices and availability stay hidden until the sale opens.
    expect(el.querySelector('.tickets-preview')).toBeNull();
    expect(el.textContent).not.toContain('verfügbar');
  });

  it('admins still see the ticket cards while the sale is locked (buttons disabled)', () => {
    vi.spyOn(TestBed.inject(AuthService), 'isAdmin').mockReturnValue(true);
    const el = render('COMING_SOON');
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.ticket-card button')];
    expect(buttons).toHaveLength(2);
    expect(buttons.every((b) => b.disabled && text(b) === 'Ticketverkauf startet bald')).toBe(true);
  });

  it('presale without an invite link is locked too; with one, tickets can be chosen', () => {
    let el = render('PRESALE');
    expect(text(el.querySelector('.sale-soon')!)).toContain('Maturantinnen und Maturanten');
    expect(el.querySelector('.vorball-teaser')).not.toBeNull();
    expect(el.querySelector('.tickets-preview')).toBeNull();

    TestBed.inject(PresaleStore).token.set('invite-token');
    TestBed.tick();
    el = render('PRESALE');
    expect(el.querySelector('.sale-soon')).toBeNull();
    expect(el.querySelector('.hero-buttons a')?.getAttribute('href')).toBe('#tickets');
    expect(el.querySelectorAll('.ticket-card')).toHaveLength(2);
  });

  it('public sale: no notice, tickets can be chosen', () => {
    const el = render('PUBLIC');
    expect(el.querySelector('.sale-soon')).toBeNull();
    expect(el.querySelector('.vorball-teaser')).toBeNull();
    expect(
      [...el.querySelectorAll<HTMLButtonElement>('.ticket-card button')].some((b) => b.disabled),
    ).toBe(false);
  });
});
