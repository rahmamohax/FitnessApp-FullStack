export enum SubscriptionTier {
  Free = 1,
  Premium = 2,
}

export interface SubscriptionStatusResponse {
  tier: string;
  status: string;
  expiresAt: string | null;
  updatedAt: string | null;
  /** false on an active subscription = cancelled: access continues until expiresAt, no renewal. */
  autoRenew?: boolean;
}

export interface UpgradeToPremiumRequest {
  tier: SubscriptionTier | number;
  durationMonths: number;
}
