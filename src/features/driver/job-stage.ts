import type { DriverJob, OrderStatus } from '@/lib/api/models';

/** Short stage copy for the driver's current trip. */
export const JOB_STAGE_LABEL: Record<OrderStatus, string> = {
  searching: 'Waiting',
  heading_to_pickup: 'Heading to pickup',
  arrived_at_pickup: 'At pickup',
  pickup_complete: 'Heading to drop',
  arrived_at_drop: 'At drop',
  awaiting_payment: 'Collect payment',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** Which stop the driver is working towards. */
export function currentStop(status: OrderStatus): 'pickup' | 'drop' {
  return status === 'heading_to_pickup' || status === 'arrived_at_pickup' ? 'pickup' : 'drop';
}

/**
 * True once any stop has gone past its free waiting time. The server adds the waiting charge to
 * the amount only when the trip ends, so until then the shown amount is the fare without it.
 */
export function hasPaidWaiting(job: Pick<DriverJob, 'stops'>, now = Date.now()): boolean {
  return (job.stops ?? []).some((stop) => {
    if (!stop.arrivedAt || !stop.freeWaitingUntil) return false;
    const freeEnd = Date.parse(stop.freeWaitingUntil);
    const end = stop.completedAt ? Date.parse(stop.completedAt) : now;
    return Number.isFinite(freeEnd) && end > freeEnd;
  });
}
