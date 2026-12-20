/**
 * Portal (embedded) build: no JWT secret and no test auth panel in the bundle.
 * The portal supplies the user's token through __NIBRAS_CONTEXT__.
 */
export const environment = {
  production: true,
  baseUrl: 'https://delvev2-agents-api-dev.azurewebsites.net',
  apiPrefix: '/api',
  enableAuthGuard: true,
  showTestAuthPanel: false,
};
