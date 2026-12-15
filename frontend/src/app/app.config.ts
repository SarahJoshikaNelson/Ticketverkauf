import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { ConfigStore } from './core/config.store';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { adminAuthInterceptor } from './core/admin-auth.service';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Presale window, support contact and payment deadline before the first page renders.
    provideAppInitializer(() => inject(ConfigStore).load()),
    // Admin API requests carry the admin token; a 401 logs the admin out.
    provideHttpClient(withInterceptors([adminAuthInterceptor])),
    // Hash URLs (#tickets, #order/<id>) keep the prototype's links and deep links working.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
  ],
};
