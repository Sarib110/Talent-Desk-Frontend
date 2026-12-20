import { bootstrapApplication } from '@angular/platform-browser';
import { ApplicationRef } from '@angular/core';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { initAgentBaseUrl } from './app/agent-base-url';

initAgentBaseUrl(import.meta.url);

if (typeof window !== 'undefined' && (window as any).__NIBRAS_CONTEXT__) {
  const bootstrapFn = (container: HTMLElement): Promise<ApplicationRef> => {
    const host = document.createElement('cv-recruitment-root');
    const lang = (window as any).__NIBRAS_CONTEXT__?.language === 'ar' ? 'ar' : 'en';
    host.setAttribute('lang', lang);
    host.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    container.appendChild(host);
    return bootstrapApplication(App, appConfig);
  };
  (window as any)['__agentBootstrap_cv-recruitment'] = bootstrapFn;
  (window as any)['__agentBootstrap_cv_recruitment'] = bootstrapFn;
  (window as any)['__agentBootstrap_cv-recruitment-frontend'] = bootstrapFn;
  (window as any)['__agentBootstrap_cv_recruitment_frontend'] = bootstrapFn;
  (window as any)['__agentBootstrap_cv-recruiter'] = bootstrapFn;
  (window as any)['__agentBootstrap_cv_recruiter'] = bootstrapFn;
} else {
  bootstrapApplication(App, appConfig)
    .catch((err) => console.error(err));
}
