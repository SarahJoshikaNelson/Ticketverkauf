import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, ResolveFn, Routes } from '@angular/router';
import { AdminAuthService } from './core/admin-auth.service';
import { AdminStore } from './core/admin.store';
import { ApiError, ApiService } from './core/api.service';
import { InventoryStore } from './core/inventory.store';
import { Order } from './core/models';
import { SessionService } from './core/session.service';
import { BookingStore } from './core/booking.store';
import { AccountPage } from './pages/account.page';
import { AdminPage } from './pages/admin.page';
import { BookingPage } from './pages/booking.page';
import { GalleryPage } from './pages/gallery.page';
import { HomePage } from './pages/home.page';
import { LoginPage, LoginResult } from './pages/login.page';
import { OrderPage, OrderResult } from './pages/order.page';

// Resolvers keep the current page visible until data arrives, so there is no separate loading UI.
// They never reject: failures surface as the pages' error states.

const inventory: ResolveFn<boolean> = () => inject(InventoryStore).load();

const accountOrders: ResolveFn<Order[] | null> = () => {
  const ids = inject(SessionService).orderIds();
  return inject(ApiService)
    .orders(ids)
    .catch(() => null);
};

// Without a login the admin page shows the password form and loads nothing.
const adminOrders: ResolveFn<boolean> = () => {
  const store = inject(AdminStore);
  return inject(AdminAuthService).authenticated() ? store.load() : false;
};

// `#order/<id>?confirm=1` is the confirmation link from the first e-mail: it confirms the
// reservation (which sends the invoice mail) and then shows the order. If it was already confirmed
// or has expired, the page just shows the order's current status.
const order: ResolveFn<OrderResult> = (route: ActivatedRouteSnapshot) => {
  const api = inject(ApiService);
  const id = route.paramMap.get('id') ?? '';
  const load = () =>
    api
      .order(id)
      .then((o) => ({ order: o, failed: false }))
      .catch((err) => ({ order: null, failed: ApiError.from(err).status !== 404 }));
  if (route.queryParamMap.get('confirm') !== '1') return load();
  return api
    .verifyOrder(id)
    .then((o) => ({ order: o, failed: false }))
    .catch(load);
};

// `#login/<token>` is the link from the login e-mail. Each link works once.
const login: ResolveFn<LoginResult> = (route: ActivatedRouteSnapshot) => {
  const session = inject(SessionService);
  const booking = inject(BookingStore);
  return inject(ApiService)
    .confirmLogin(route.paramMap.get('id') ?? '')
    .then((user) => {
      session.setUser(user);
      booking.applyLogin(user);
      return { user, error: '' };
    })
    .catch((err) => {
      const e = ApiError.from(err);
      const error =
        e.code === 'LOGIN_USED'
          ? 'Dieser Anmeldelink wurde bereits verwendet.'
          : e.status === 404
            ? 'Dieser Anmeldelink ist ungültig.'
            : 'Die Anmeldung konnte gerade nicht geprüft werden. Bitte versuche es erneut.';
      return { user: null, error };
    });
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
    resolve: { inventory },
  },
  { path: 'gallery', component: GalleryPage, title: 'Rückblick · HTL Leonding' },
  {
    path: 'account',
    component: AccountPage,
    title: 'Meine Tickets · HTL Leonding',
    resolve: { inventory, orders: accountOrders },
  },
  {
    path: 'admin',
    component: AdminPage,
    title: 'Finanzdashboard · HTL Leonding',
    resolve: { inventory, loaded: adminOrders },
  },
  {
    path: 'login/:id',
    component: LoginPage,
    title: 'Anmeldung · HTL Leonding',
    resolve: { result: login },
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
