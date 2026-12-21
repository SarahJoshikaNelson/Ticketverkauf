import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { ConfigStore } from './core/config.store';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AuthService, authInterceptor } from './core/auth.service';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Presale window, support contact, payment deadline and the login before the first page renders.
    provideAppInitializer(() => {
      const config = inject(ConfigStore);
      const auth = inject(AuthService);
      // Keycloak settings first, then finish a returning login or resume the session.
      return config.load().then(() => auth.init());
    }),
    // API requests carry the Keycloak access token; a 401 ends the local session.
    provideHttpClient(withInterceptors([authInterceptor])),
    // Hash URLs (#tickets, #order/<id>) keep the prototype's links and deep links working.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
  ],
};
