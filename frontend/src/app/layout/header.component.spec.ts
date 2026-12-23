import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { adminGuard, scannerGuard } from '../app.routes';
import { AuthService } from '../core/auth.service';
import { ModalService } from '../core/modal.service';
import { SessionService } from '../core/session.service';
import { ToastService } from '../core/toast.service';
import { Me } from '../core/models';
import { HeaderComponent } from './header.component';

describe('Navbar login state and Admin-Panel visibility', () => {
  let auth: AuthService;

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
  });

  function signIn(me: Partial<Me>): void {
    (auth as unknown as { tokens: { set(v: unknown): void } }).tokens.set({
      access: 'AT',
      expiresAt: Date.now() + 300_000,
    });
    auth.me.set({ authenticated: true, isAdmin: false, canBuyStudentTicket: true, ...me });
  }

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(HeaderComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const links = (el: HTMLElement) =>
    [...el.querySelectorAll('a, button')].map((n) => n.textContent!.trim());

  it('guests see a plain "Login" (opens the guest / HTL choice) and no Admin-Panel', () => {
    const el = render();
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.trim() === 'Login')!
      .click();
    expect(TestBed.inject(ModalService).state()?.kind).toBe('login');
    expect(links(el)).toContain('Login');
    expect(links(el)).not.toContain('Admin-Panel');
    expect(el.querySelector('a[href="#admin"]')).toBeNull();
  });

  it('students see their name and "Logout", but no Admin-Panel', () => {
    signIn({ name: 'Anna Schülerin', email: 'if220001@students.htl-leonding.ac.at' });
    const el = render();
    expect(links(el)).toContain('Anna Schülerin');
    expect(links(el)).toContain('Logout');
    expect(links(el)).not.toContain('Login');
    expect(el.querySelector('a[href="#admin"]')).toBeNull();
  });

  it('only admins (isAdmin from GET me) see the Admin-Panel link', () => {
    signIn({
      name: 'J. Heissinger',
      email: 'j.heissinger@students.htl-leonding.ac.at',
      isAdmin: true,
    });
    const el = render();
    expect(el.querySelectorAll('a[href="#admin"]').length).toBeGreaterThan(0);
    expect(links(el)).toContain('Admin-Panel');
  });

  it('never shows the Admin-Panel without a valid login, whatever GET me said', () => {
    // isAdmin from a stale me, but no token (logged out)
    auth.me.set({
      authenticated: true,
      isAdmin: true,
      canBuyStudentTicket: false,
      email: 'a@htl-leonding.ac.at',
    });
    expect(auth.isAdmin()).toBe(false);
    expect(render().querySelector('a[href="#admin"]')).toBeNull();
    // token present, but the backend says not authenticated
    signIn({ authenticated: false, isAdmin: true });
    expect(auth.isAdmin()).toBe(false);
    expect(render().querySelector('a[href="#admin"]')).toBeNull();
  });

  it('guards #admin: guests and students go back to the start page, only admins get in', () => {
    const run = () =>
      TestBed.runInInjectionContext(() =>
        adminGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      ) as boolean | UrlTree;
    const login = vi.spyOn(auth, 'login').mockResolvedValue();

    expect(String(run())).toBe('/home');
    expect(login).not.toHaveBeenCalled();

    signIn({ email: 'if220001@students.htl-leonding.ac.at' });
    expect(String(run())).toBe('/home');

    signIn({ email: 'j.heissinger@students.htl-leonding.ac.at', isAdmin: true });
    expect(run()).toBe(true);
  });

  const scannerLinks = (el: HTMLElement) =>
    ['.desktop-nav', '.mobile-menu'].map((nav) => !!el.querySelector(`${nav} a[href="#scanner"]`));

  it('has no Scanner link logged out, for guests or for normal users', () => {
    expect(render().querySelector('a[href="#scanner"]')).toBeNull();
    auth.continueAsGuest('Oma Huber', 'oma@example.invalid');
    expect(render().querySelector('a[href="#scanner"]')).toBeNull();
    signIn({ email: 'if220001@students.htl-leonding.ac.at', isScanner: false });
    expect(render().querySelector('a[href="#scanner"]')).toBeNull();
  });

  it('shows the Scanner link to door staff in both navs, without the Admin-Panel', () => {
    signIn({ email: 'einlass@students.htl-leonding.ac.at', isScanner: true });
    const el = render();
    expect(scannerLinks(el)).toEqual([true, true]);
    expect(el.querySelector('a[href="#admin"]')).toBeNull();
  });

  it('shows admins both the Admin-Panel and the Scanner link', () => {
    signIn({ email: 'j.heissinger@students.htl-leonding.ac.at', isAdmin: true, isScanner: true });
    const el = render();
    expect(scannerLinks(el)).toEqual([true, true]);
    expect(el.querySelector('a[href="#admin"]')).not.toBeNull();
  });

  it('guards #scanner: only door staff get in, the others go back to the start page', () => {
    const run = () =>
      TestBed.runInInjectionContext(() =>
        scannerGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      ) as boolean | UrlTree;
    const toast = vi.spyOn(TestBed.inject(ToastService), 'show');

    expect(String(run())).toBe('/home');
    expect(toast).toHaveBeenLastCalledWith('Der Scanner ist nur für angemeldete Einlass-Helfer.');

    signIn({ email: 'if220001@students.htl-leonding.ac.at' });
    expect(String(run())).toBe('/home');
    expect(toast).toHaveBeenLastCalledWith(
      'Der Scanner ist nur für das Einlass-Team freigeschaltet.',
    );

    signIn({ email: 'einlass@students.htl-leonding.ac.at', isScanner: true });
    expect(run()).toBe(true);
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it('a guest (name + e-mail) shows the name (to Meine Tickets) and Logout, never the Admin-Panel', () => {
    TestBed.inject(AuthService).continueAsGuest('Oma Huber', 'oma@example.invalid');
    const el = render();
    const name = el.querySelector<HTMLAnchorElement>('a.header-user')!;
    expect(name.textContent!.trim()).toBe('Oma Huber');
    expect(name.getAttribute('href')).toBe('#meine-tickets');
    expect(links(el)).toContain('Logout');
    expect(links(el)).not.toContain('Login');
    expect(el.querySelector('a[href="#admin"]')).toBeNull();

    // Logout: completely logged out again
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent!.trim() === 'Logout')!
      .click();
    const after = render();
    expect(links(after)).toContain('Login');
    expect(after.querySelector('a.header-user')).toBeNull();
  });

  it('after logout only "Login" is left', () => {
    signIn({ name: 'Anna Schülerin', email: 'if220001@students.htl-leonding.ac.at' });
    TestBed.inject(AuthService).expire();
    const el = render();
    expect(links(el)).toContain('Login');
    expect(links(el)).not.toContain('Logout');
    expect(el.querySelector('a.header-user')).toBeNull();
  });
});
