import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { SubscriptionService } from './subscription.service';
import { environment } from '../../../environments/environment';

const url = `${environment.apiUrl}/subscription`;

function envelope<T>(data: T): object {
  return { isSuccess: true, message: '', statusCode: 200, timestamp: '', data };
}

describe('SubscriptionService', () => {
  let service: SubscriptionService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });
    service = TestBed.inject(SubscriptionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('keeps Premium after cancelling and only turns renewal off', () => {
    service.getStatus().subscribe();
    http.expectOne(`${url}/status`).flush(envelope({
      tier: 'Premium', status: 'Active', expiresAt: '2027-12-04T00:00:00Z', updatedAt: null, autoRenew: true
    }));
    expect(service.isPremium()).toBe(true);
    expect(service.canCancel()).toBe(true);

    service.cancelSubscription().subscribe();
    http.expectOne(`${url}/cancel`).flush(envelope(true));

    expect(service.isPremium()).toBe(true);
    expect(service.canCancel()).toBe(false);
    expect(service.subscriptionStatus()?.status).toBe('Active');
  });

  it('cannot cancel a subscription whose renewal is already off', () => {
    service.getStatus().subscribe();
    http.expectOne(`${url}/status`).flush(envelope({
      tier: 'Premium', status: 'Active', expiresAt: '2027-12-04T00:00:00Z', updatedAt: null, autoRenew: false
    }));

    expect(service.isPremium()).toBe(true);
    expect(service.canCancel()).toBe(false);
  });

  it('posts tier and duration when upgrading', () => {
    service.upgradeToPremium(2, 12).subscribe();
    const req = http.expectOne(`${url}/upgrade`);
    expect(req.request.body).toEqual({ tier: 2, durationMonths: 12 });
    // Not logged in: no claim sync is attempted, so no refresh call follows.
    req.flush(envelope({ tier: 'Premium', status: 'Active', expiresAt: '2028-01-04T00:00:00Z', updatedAt: null, autoRenew: true }));
    expect(service.isPremium()).toBe(true);
  });
});
