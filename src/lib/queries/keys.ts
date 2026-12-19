import type { EarningsPeriod } from '@/lib/api/models';

/**
 * Query key factory. Keys include every input that changes the result;
 * user-scoped data is cleared on logout (see use-auth-store).
 */
export const queryKeys = {
  me: ['me'] as const,
  languages: ['config', 'languages'] as const,
  rules: ['config', 'rules'] as const,
  support: ['support'] as const,
  partnerAgreement: ['content', 'partner_agreement'] as const,
  deletionStatus: ['account', 'deletion-status'] as const,
  tickets: ['support', 'tickets'] as const,
  ticketMessages: (id: string) => ['support', 'tickets', id, 'messages'] as const,
  supportChat: (id: string) => ['support', 'chats', id] as const,
  incidents: ['safety', 'incidents'] as const,
  incidentStatus: (id: string) => ['safety', 'incidents', id] as const,
  cancelReasons: ['trips', 'cancel-reasons'] as const,
  profile: ['driver', 'profile'] as const,
  vehicleTypes: ['driver', 'vehicle-types'] as const,
  myVehicles: ['driver', 'my-vehicles'] as const,
  fleetAssignedVehicle: ['driver', 'fleet-assigned-vehicle'] as const,
  onboardingStatus: ['driver', 'onboarding', 'status'] as const,
  driverDocuments: ['driver', 'onboarding', 'documents'] as const,
  rateCard: ['driver', 'rate-card'] as const,
  dailyCheck: ['driver', 'daily-check'] as const,
  offers: ['driver', 'offers'] as const,
  activeJob: ['driver', 'jobs', 'active'] as const,
  job: (id: string) => ['driver', 'jobs', id] as const,
  messages: (jobId: string) => ['driver', 'jobs', jobId, 'messages'] as const,
  earnings: (period: EarningsPeriod) => ['driver', 'earnings', period] as const,
  wallet: ['driver', 'wallet'] as const,
  payoutLimits: ['driver', 'payouts', 'limits'] as const,
  rewards: ['driver', 'rewards'] as const,
  referral: ['driver', 'referral'] as const,
  incentives: (type: string) => ['driver', 'incentives', type] as const,
  trips: ['driver', 'trips'] as const,
  tripOutcomes: (kind: string, from: string, to: string) =>
    ['driver', 'trips', kind, from, to] as const,
  fleet: {
    company: ['fleet', 'company'] as const,
    setupStatus: ['fleet', 'setup-status'] as const,
    stats: ['fleet', 'stats'] as const,
    vehicles: ['fleet', 'vehicles'] as const,
    drivers: ['fleet', 'drivers'] as const,
    linkRequests: ['fleet', 'link-requests'] as const,
    wallet: ['fleet', 'wallet'] as const,
    orderWallet: (orderId: string) => ['fleet', 'wallet', 'order', orderId] as const,
    transactions: (limit?: number) => ['fleet', 'wallet', 'transactions', limit] as const,
    payouts: ['fleet', 'payouts'] as const,
  },
};
