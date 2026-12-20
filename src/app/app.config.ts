import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { LocationStrategy } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './auth.interceptor';
import { loadingInterceptor } from './loading.interceptor';
import { EmbeddedLocationStrategy } from './embedded-location-strategy';

const isEmbedded = typeof window !== 'undefined' && !!(window as any).__NIBRAS_CONTEXT__;

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, loadingInterceptor])),
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
    ),
    ...(isEmbedded
      ? [{ provide: LocationStrategy, useClass: EmbeddedLocationStrategy }]
      : []),
  ],
};
