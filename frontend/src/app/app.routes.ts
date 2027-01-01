import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, ResolveFn, Router, Routes } from '@angular/router';
import { AuthService } from './core/auth.service';
import { AdminStore } from './core/admin.store';
import { ApiError, ApiService } from './core/api.service';
import { InventoryStore } from './core/inventory.store';
import { ToastService } from './core/toast.service';
import { Order } from './core/models';
import { SessionService } from './core/session.service';
import { AccountPage } from './pages/account.page';
import { BookingPage } from './pages/booking.page';
import { GalleryPage } from './pages/gallery.page';
import { HomePage } from './pages/home.page';
import { OrderPage, OrderResult } from './pages/order.page';
import { ScannerPage } from './pages/scanner.page';
import { PresaleStore } from './core/presale.store';
import { VorballStore } from './core/vorball.store';

// Resolvers keep the current page visible until data arrives, so there is no separate loading UI.
// They never reject: failures surface as the pages' error states.

const inventory: ResolveFn<boolean> = () => inject(InventoryStore).load();

/**
 * "Meine Tickets": the HTL account's orders, or all orders of a guest's confirmed address. A guest
 * who has not clicked a link yet sees the orders this browser knows. `?login=<token>` is the login
 * link from the e-mail: it signs the guest in first.
 */
export const myOrders: ResolveFn<Order[] | null> = async (route: ActivatedRouteSnapshot) => {
  const auth = inject(AuthService);
  const api = inject(ApiService);
  const session = inject(SessionService);
  const toast = inject(ToastService);
  const login = route.queryParamMap.get('login');
  if (login) {
    try {
      await auth.useLoginLink(login);
    } catch (err) {
      toast.show(ApiError.from(err).message);
    }
    history.replaceState(null, '', `${location.pathname}#meine-tickets`);
  }
  try {
    if (auth.htlLoggedIn() || auth.guestVerified()) return await api.myOrders();
    const email = session.user()?.email;
    if (!email) return [];
    const known = await api.ordersByRefs(session.orderRefs());
    return known.filter((o) => o.email.toLowerCase() === email.toLowerCase());
  } catch {
    return null;
  }
};

/**
 * Booking page: reloads the sale mode and checks the presale invite link (`#tickets?presale=<token>`,
 * or the one kept in this tab). The booking page then removes the token from the address bar.
 */
export const presale: ResolveFn<boolean> = async (route: ActivatedRouteSnapshot) => {
  await inject(PresaleStore).resolve(route.queryParamMap.get('presale'));
  return true;
};

/**
 * Vorball am Empire: its own stock and prices (independent of the Maturaball inventory). The
 * confirmation link from the first mail (`#vorball?confirm=<ref>&t=<token>`) is confirmed here; the
 * page then removes it from the address bar.
 */
export const vorball: ResolveFn<boolean> = async (route: ActivatedRouteSnapshot) => {
  const store = inject(VorballStore);
  const id = route.queryParamMap.get('confirm');
  const token = route.queryParamMap.get('t');
  if (id && token) await store.confirm(id, token);
  return store.load();
};

const adminOrders: ResolveFn<boolean> = () => inject(AdminStore).load();

/**
 * Admin panel only for a signed-in HTL account that the backend reports as admin (`GET me` →
 * `isAdmin`, i.e. listed in ADMIN_USERS). Guests and other students go straight back to the start
 * page. The backend checks every admin request on its own anyway (401 / 403).
 */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (auth.isAdmin()) return true;
  inject(ToastService).show(
    auth.loggedIn()
      ? 'Das Admin-Panel ist nur für das Ballkomitee freigeschaltet.'
      : 'Das Admin-Panel ist nur für angemeldete Komitee-Mitglieder.',
  );
  return inject(Router).parseUrl('/home');
};

/** Ticket scanner for door staff only (`GET me` → `isScanner`), like `adminGuard`. */
export const scannerGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (auth.isScanner()) return true;
  inject(ToastService).show(
    auth.loggedIn()
      ? 'Der Scanner ist nur für das Einlass-Team freigeschaltet.'
      : 'Der Scanner ist nur für angemeldete Einlass-Helfer.',
  );
  return inject(Router).parseUrl('/home');
};

// `#order/<id>?confirm=1` is the confirmation link from the first e-mail: it confirms the
// reservation (which sends the invoice mail) and then shows the order. If it was already confirmed
// or has expired, the page just shows the order's current status.
// `#order/<id>?t=<token>`; `?confirm=1&t=…&k=…` is the confirmation link from the first e-mail: it confirms
// the reservation (which sends the invoice mail) and then shows the order. If it was already
// confirmed or has expired, the page just shows the order's current status. The token comes from the
// link or from this browser's "Meine Tickets"; an opened order is remembered there.
const order: ResolveFn<OrderResult> = (route: ActivatedRouteSnapshot) => {
  const api = inject(ApiService);
  const session = inject(SessionService);
  const auth = inject(AuthService);
  const id = route.paramMap.get('id') ?? '';
  const token = route.queryParamMap.get('t') ?? session.tokenFor(id);
  // `&k=` only travels in the confirmation e-mail: clicking it proves the guest's address.
  const key = route.queryParamMap.get('k');
  const remember = async (o: Order) => {
    session.trackOrder(o.id, o.accessToken ?? token);
    if (key) await auth.sessionFromOrder(id, key).catch(() => undefined);
    return { order: o, failed: false };
  };
  const load = () =>
    api
      .order(id, token)
      .then(remember)
      .catch((err) => ({ order: null, failed: ApiError.from(err).status !== 404 }));
  if (route.queryParamMap.get('confirm') !== '1') return load();
  return api.verifyOrder(id, token).then(remember).catch(load);
};

const home = {
  component: HomePage,
  title: '5 Jahre auf der Überholspur · HTL Leonding',
  resolve: { inventory },
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', ...home },
  { path: 'home', ...home },
  {
    path: 'tickets',
    component: BookingPage,
    title: 'Tickets & Sitzplätze · HTL Leonding',
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    resolve: { inventory, presale },
  },
  {
    path: 'vorball',
    // Separate event: loaded on demand, so the main shop's first load stays small.
    loadComponent: () => import('./pages/vorball.page').then((m) => m.VorballPage),
    title: 'Vorball · 27.02. im Empire · HTL Leonding',
    runGuardsAndResolvers: 'paramsOrQueryParamsChange',
    resolve: { vorball },
  },
  { path: 'gallery', component: GalleryPage, title: 'Rückblick · HTL Leonding' },
  { path: 'account', redirectTo: 'meine-tickets' },
  {
    path: 'meine-tickets',
    component: AccountPage,
    title: 'Meine Tickets · HTL Leonding',
    runGuardsAndResolvers: 'always',
    resolve: { inventory, orders: myOrders },
  },
  {
    path: 'admin',
    // Admins only: loaded on demand, so visitors never download the panel.
    loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage),
    title: 'Finanzdashboard · HTL Leonding',
    canActivate: [adminGuard],
    resolve: { inventory, loaded: adminOrders },
  },
  {
    path: 'scanner',
    component: ScannerPage,
    title: 'Einlass-Scanner · HTL Leonding',
    canActivate: [scannerGuard],
  },
  {
    path: 'order/:id',
    component: OrderPage,
    title: 'Deine Reservierung · HTL Leonding',
    resolve: { inventory, result: order },
  },
  // Unknown hashes (including the skip link's #main) show the home page, as in the prototype.
  { path: '**', ...home, title: 'Maturaball · HTL Leonding' },
];
