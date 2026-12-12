import { ApiError } from './api-error';
import { request } from './client';

export type IncentiveType = 'DAILY' | 'WEEKLY' | 'BONUS';
export type IncentiveStatus = 'ACTIVE' | 'ACHIEVED' | 'EXPIRED' | 'UPCOMING';
export type IncentiveUnit = 'TRIPS' | 'EARNINGS';

export interface IncentiveTier {
  target: number;
  rewardAmount: number;
  reached: boolean;
}

export interface Incentive {
  id: string;
  type: IncentiveType;
  title: string;
  description: string | null;
  /** What the driver is paid on reaching the target. */
  rewardAmount: number;
  status: IncentiveStatus;
  /** Current period window (today for DAILY, this week for WEEKLY, whole campaign for BONUS). */
  startsAt: string;
  endsAt: string;
  /** Overall campaign schedule window when returned by backend. */
  programStartsAt: string | null;
  programEndsAt: string | null;
  progress: { current: number; target: number; unit: IncentiveUnit };
  tiers: IncentiveTier[];
  conditions: string[];
}

export interface IncentiveClaim {
  id: string;
  programId: string | null;
  title: string;
  amount: number;
  /** PENDING, APPROVED, REJECTED, CAPPED or CREDITED (paid into the wallet). */
  status: string;
  tierTarget: number | null;
  /** e.g. STACKING, CAP_REACHED, or an ops explanation when rejected/capped. */
  note: string | null;
  createdAt: string;
}

export interface IncentivesResult {
  /** False while the backend has no driver incentives endpoint. */
  available: boolean;
  programmes: Incentive[];
  claims: IncentiveClaim[];
}

const UNAVAILABLE: IncentivesResult = { available: false, programmes: [], claims: [] };

function toOptionalNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function mapIncentive(raw: any): Incentive {
  const unit: IncentiveUnit = raw.progress?.unit === 'EARNINGS' ? 'EARNINGS' : 'TRIPS';
  const tiers: IncentiveTier[] = Array.isArray(raw.tiers)
    ? raw.tiers.map((tier: any) => ({
        target: Number(tier.target) || 0,
        rewardAmount: Number(tier.reward_amount) || 0,
        reached: Boolean(tier.reached),
      }))
    : [];
  return {
    id: String(raw.id),
    type: raw.type,
    title: String(raw.title ?? ''),
    description: raw.description ?? null,
    rewardAmount: Number(raw.reward_amount) || 0,
    status: raw.status,
    startsAt: String(raw.starts_at),
    endsAt: String(raw.ends_at),
    programStartsAt: raw.program_starts_at ? String(raw.program_starts_at) : null,
    programEndsAt: raw.program_ends_at ? String(raw.program_ends_at) : null,
    progress: {
      current: Number(raw.progress?.current) || 0,
      target: Number(raw.progress?.target) || 0,
      unit,
    },
    tiers,
    conditions: Array.isArray(raw.conditions) ? raw.conditions.map(String) : [],
  };
}

/** True for the "no such endpoint yet" answers, as opposed to a real failure. */
function isMissingEndpoint(error: unknown): boolean {
  return error instanceof ApiError && [404, 405, 501].includes(error.status ?? 0);
}

export const incentivesApi = {
  /** GET /partner/incentives and its claims; "not available" if the server lacks them. */
  list: async (type: IncentiveType, signal?: AbortSignal): Promise<IncentivesResult> => {
    try {
      const [programmes, claims] = await Promise.all([
        request<any>({ url: '/partner/incentives', params: { type }, signal }),
        request<any>({ url: '/partner/incentives/claims', params: { limit: 20 }, signal }),
      ]);
      return {
        available: true,
        programmes: (programmes?.items ?? []).map(mapIncentive),
        claims: (claims?.items ?? []).map((c: any) => ({
          id: String(c.id),
          programId: c.program_id ? String(c.program_id) : null,
          title: String(c.title ?? ''),
          amount: Number(c.amount) || 0,
          status: String(c.status ?? ''),
          tierTarget: toOptionalNumber(c.tier_target),
          note: typeof c.note === 'string' && c.note.trim().length > 0 ? c.note.trim() : null,
          createdAt: String(c.created_at),
        })),
      };
    } catch (error) {
      if (isMissingEndpoint(error)) return UNAVAILABLE;
      throw error;
    }
  },
};
