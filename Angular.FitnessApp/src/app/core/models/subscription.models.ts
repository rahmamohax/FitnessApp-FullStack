export enum SubscriptionTier {
  Free = 1,
  Premium = 2,
}

export interface SubscriptionStatusResponse {
  tier: string;
  status: string;
  expiresAt: string | null;
  updatedAt: string | null;
}

export interface UpgradeToPremiumRequest {
  tier: SubscriptionTier | number;
  durationMonths: number;
}
