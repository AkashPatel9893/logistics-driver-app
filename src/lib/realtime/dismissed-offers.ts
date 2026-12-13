/**
 * Offers the driver declined or skipped. A refresh or stream snapshot already on its way when they
 * tapped can still bring the offer back for a moment (it showed again on Home for ~2 s), so every
 * later list drops them.
 */
const dismissedOfferIds = new Set<string>();

export function dismissOffer(offerId: string): void {
  dismissedOfferIds.add(offerId);
}

export function withoutDismissed<T extends { id: string }>(offers: T[]): T[] {
  return offers.filter((offer) => !dismissedOfferIds.has(offer.id));
}
