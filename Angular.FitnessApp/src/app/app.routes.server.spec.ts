import { RenderMode } from '@angular/ssr';
import { serverRoutes } from './app.routes.server';

describe('serverRoutes', () => {
  const modeFor = (path: string): RenderMode | undefined =>
    serverRoutes.find(r => r.path === path)?.renderMode;

  it('renders signed-in pages in the browser so refresh and deep links keep the page', () => {
    expect(modeFor('app/**')).toBe(RenderMode.Client);
    expect(modeFor('questionnaire')).toBe(RenderMode.Client);
  });

  it('matches the signed-in rule before the prerender catch-all', () => {
    const appIndex = serverRoutes.findIndex(r => r.path === 'app/**');
    const catchAll = serverRoutes.findIndex(r => r.path === '**');
    expect(appIndex).toBeGreaterThanOrEqual(0);
    expect(appIndex).toBeLessThan(catchAll);
  });

  it('prerenders no route under /app', () => {
    const prerendered = serverRoutes.filter(r => r.renderMode === RenderMode.Prerender && r.path.startsWith('app/'));
    expect(prerendered).toEqual([]);
  });
});
