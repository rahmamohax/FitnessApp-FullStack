import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Signed-in pages are rendered in the browser. The session lives in localStorage, so at build
 * (prerender) time authGuard sees no token and each protected page was baked as a redirect to
 * /auth/login; a refresh, bookmark or shared link then ended on Home instead of the page itself.
 * Only public pages are prerendered.
 */
export const serverRoutes: ServerRoute[] = [
  {
    path: 'app/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'questionnaire',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
