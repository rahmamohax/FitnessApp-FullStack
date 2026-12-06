import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';
import { environment } from '../../../environments/environment';
import { AUTH_STORAGE_KEY, fakeJwt } from '../../../testing/test-tokens';

const userId = '22222222-2222-2222-2222-222222222222';
const apiUrl = `${environment.apiUrl}/workouts`;
const refreshUrl = `${environment.apiUrl}/auth/refresh-token`;
const oldToken = fakeJwt({ sub: userId, n: 1 });
const newToken = fakeJwt({ sub: userId, n: 2 });

function okRefresh(accessToken: string, refreshToken: string): object {
  return { isSuccess: true, message: '', statusCode: 200, timestamp: '', data: { accessToken, refreshToken } };
}

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({
      token: oldToken,
      refreshToken: 'refresh-1',
      user: { id: userId, email: '', firstName: '', lastName: '', isProfileComplete: true, isPremium: false }
    }));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: 'auth/login', children: [] }])
      ]
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    backend.verify();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('attaches the access token', () => {
    http.get(apiUrl).subscribe();
    const req = backend.expectOne(apiUrl);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${oldToken}`);
    req.flush({});
  });

  it('refreshes once on 401 and retries with the new token', () => {
    let result: unknown;
    http.get(apiUrl).subscribe(r => (result = r));

    backend.expectOne(apiUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(refreshUrl).flush(okRefresh(newToken, 'refresh-2'));

    const retry = backend.expectOne(apiUrl);
    expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${newToken}`);
    retry.flush({ ok: true });
    expect(result).toEqual({ ok: true });
  });

  it('shares one refresh between concurrent 401s', () => {
    http.get(`${apiUrl}?a=1`).subscribe();
    http.get(`${apiUrl}?b=1`).subscribe();

    backend.expectOne(`${apiUrl}?a=1`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(`${apiUrl}?b=1`).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(refreshUrl).flush(okRefresh(newToken, 'refresh-2'));

    backend.expectOne(`${apiUrl}?a=1`).flush({});
    backend.expectOne(`${apiUrl}?b=1`).flush({});
  });

  it('retries with a token another tab already refreshed instead of refreshing again', () => {
    http.get(apiUrl).subscribe();
    const first = backend.expectOne(apiUrl);

    // Another tab rotates the session while the request is in flight.
    window.dispatchEvent(new StorageEvent('storage', {
      key: AUTH_STORAGE_KEY,
      newValue: JSON.stringify({
        token: newToken, refreshToken: 'refresh-2',
        user: { id: userId, email: '', firstName: '', lastName: '', isProfileComplete: true, isPremium: false }
      })
    }));
    first.flush(null, { status: 401, statusText: 'Unauthorized' });

    backend.expectNone(refreshUrl);
    const retry = backend.expectOne(apiUrl);
    expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${newToken}`);
    retry.flush({});
  });

  it('logs out when the refresh fails', () => {
    let failed = false;
    http.get(apiUrl).subscribe({ error: () => (failed = true) });

    backend.expectOne(apiUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne(refreshUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    backend.match(`${environment.apiUrl}/auth/logout`).forEach(r => r.flush({}));

    expect(failed).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
  });
});
