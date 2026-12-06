import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';
import { AUTH_STORAGE_KEY, fakeJwt } from '../../../testing/test-tokens';

const authUrl = `${environment.apiUrl}/auth`;
const userId = '11111111-1111-1111-1111-111111111111';

function storeSession(token: string, refreshToken: string, isPremium = false): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({
    token,
    refreshToken,
    user: { id: userId, email: 'a@example.com', firstName: 'A', lastName: 'B', isProfileComplete: true, isPremium }
  }));
}

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  function setUp(): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'auth/login', children: [] }])
      ]
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('rebuilds the user from the refreshed token so new claims (isPremium) are picked up', () => {
    storeSession(fakeJwt({ sub: userId, isPremium: 'False' }), 'refresh-1');
    setUp();
    expect(service.isPremium()).toBe(false);

    service.refreshToken().subscribe();
    const req = http.expectOne(`${authUrl}/refresh-token`);
    expect(req.request.body).toEqual({ refreshToken: 'refresh-1' });
    req.flush({
      isSuccess: true, message: '', statusCode: 200, timestamp: '',
      data: { accessToken: fakeJwt({ sub: userId, isPremium: 'True' }), refreshToken: 'refresh-2' }
    });

    expect(service.isPremium()).toBe(true);
    expect(service.getRefreshToken()).toBe('refresh-2');
    expect(service.isProfileComplete()).toBe(true);
  });

  it('sends its own refresh token on logout so only this session ends', () => {
    storeSession(fakeJwt({ sub: userId }), 'my-refresh');
    setUp();

    service.logout();

    const req = http.expectOne(`${authUrl}/logout`);
    expect(req.request.body).toEqual({ refreshToken: 'my-refresh' });
    req.flush({ isSuccess: true });
    expect(service.isAuthenticated()).toBe(false);
  });

  it('adopts a session rotated by another tab', () => {
    storeSession(fakeJwt({ sub: userId }), 'old-refresh');
    setUp();

    const newToken = fakeJwt({ sub: userId, isPremium: 'True' });
    const newValue = JSON.stringify({
      token: newToken, refreshToken: 'new-refresh',
      user: { id: userId, email: '', firstName: '', lastName: '', isProfileComplete: true, isPremium: true }
    });
    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, newValue }));

    expect(service.getAccessToken()).toBe(newToken);
    expect(service.getRefreshToken()).toBe('new-refresh');
  });

  it('signs out when another tab logs out', () => {
    storeSession(fakeJwt({ sub: userId }), 'r');
    setUp();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, newValue: null }));

    expect(service.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/auth/login']);
  });

  it('ignores storage events for other keys', () => {
    storeSession(fakeJwt({ sub: userId }), 'r');
    setUp();

    window.dispatchEvent(new StorageEvent('storage', { key: 'something_else', newValue: null }));

    expect(service.isAuthenticated()).toBe(true);
  });
});
