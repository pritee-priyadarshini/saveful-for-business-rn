import type { ListingStatus } from '../types';

export type FoodIconKey =
  | 'preparedMeals'
  | 'bread'
  | 'bakedGoods'
  | 'fruitVeg'
  | 'meat'
  | 'dairy'
  | 'sandwiches'
  | 'salads'
  | 'snacks'
  | 'drinks'
  | 'seafood'
  | 'defaultMeal';

const FOOD_ICON_SOURCES: Record<FoodIconKey, any> = {
  preparedMeals: require('../../assets/placeholder/meal_icon.png'),
  bread: require('../../assets/placeholder/bread_icon.png'),
  bakedGoods: require('../../assets/placeholder/baked_goods_icon.png'),
  fruitVeg: require('../../assets/placeholder/fruit_veg_icon.png'),
  meat: require('../../assets/placeholder/meat_icon.png'),
  dairy: require('../../assets/placeholder/milk_icon.png'),
  sandwiches: require('../../assets/placeholder/sandwich_icon.png'),
  salads: require('../../assets/placeholder/salad.png'),
  snacks: require('../../assets/placeholder/snacks_icon.png'),
  drinks: require('../../assets/placeholder/drinks_icon.png'),
  seafood: require('../../assets/newmfc/mfc-seafood.png'),
  defaultMeal: require('../../assets/placeholder/meal_icon.png'),
};

export type FoodListingItem = {
  name?: string;
  category?: string;
  qty?: number;
  totalQtyKg?: number;
  iconKey?: FoodIconKey;
};

export const resolveFoodIconSource = (iconKey?: FoodIconKey | null) => {
  if (!iconKey) return FOOD_ICON_SOURCES.defaultMeal;
  return FOOD_ICON_SOURCES[iconKey] || FOOD_ICON_SOURCES.defaultMeal;
};

/** Resolve an icon from a listing food name/category when the API has no iconKey. */
export function resolveFoodIconFromLabel(
  ...labels: Array<string | FoodIconKey | null | undefined>
) {
  for (const label of labels) {
    if (!label) continue;
    if (label in FOOD_ICON_SOURCES) {
      return FOOD_ICON_SOURCES[label as FoodIconKey];
    }
  }

  const text = labels
    .filter((label): label is string => typeof label === 'string' && label.trim().length > 0)
    .join(' ')
    .toLowerCase();

  if (text.includes('sandwich')) return FOOD_ICON_SOURCES.sandwiches;
  if (text.includes('snack')) return FOOD_ICON_SOURCES.snacks;
  if (text.includes('drink') || text.includes('beverage') || text.includes('juice')) return FOOD_ICON_SOURCES.drinks;
  if (text.includes('salad')) return FOOD_ICON_SOURCES.salads;
  if (text.includes('baked')) return FOOD_ICON_SOURCES.bakedGoods;
  if (text.includes('bread')) return FOOD_ICON_SOURCES.bread;
  if (text.includes('fruit') || text.includes('veg')) return FOOD_ICON_SOURCES.fruitVeg;
  if (text.includes('dairy') || text.includes('milk')) return FOOD_ICON_SOURCES.dairy;
  if (text.includes('scrap') && text.includes('meat')) return FOOD_ICON_SOURCES.meat;
  if (text.includes('seafood') || text.includes('fish')) return FOOD_ICON_SOURCES.seafood;
  if (text.includes('meat') || text.includes('poultry')) return FOOD_ICON_SOURCES.meat;
  if (text.includes('prepared') || text.includes('meal')) return FOOD_ICON_SOURCES.preparedMeals;
  return FOOD_ICON_SOURCES.defaultMeal;
}

export const estimateMealsSaved = (totalKg: number) => {
  const safeKg = Math.max(0, totalKg || 0);
  return Math.floor((safeKg * 1000) / 420);
};

/** kg CO₂ avoided ≈ kg food redistributed × 2.1 */
export const CO2_AVOIDED_FACTOR = 2.1;

export const estimateCo2AvoidedKg = (totalKg: number) => {
  const safeKg = Math.max(0, totalKg || 0);
  return Math.round(safeKg * CO2_AVOIDED_FACTOR * 10) / 10;
};

export const formatCo2AvoidedKg = (totalKg: number) => {
  const value = estimateCo2AvoidedKg(totalKg);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
};

export function getListingAudience(listing: any): 'human' | 'animal' | 'both' {
  const type = String(listing?.listingType || '').toUpperCase();
  if (type === 'ANIMAL') return 'animal';
  if (type === 'HUMAN') return 'human';
  if (type === 'BOTH') return 'both';
  return listing?.isSafeForDonation === false ? 'animal' : 'human';
}

export function isAnimalListing(listing: any) {
  const audience = getListingAudience(listing);
  return audience === 'animal' || audience === 'both';
}

export function isPeopleListing(listing: any) {
  const audience = getListingAudience(listing);
  return audience === 'human' || audience === 'both';
}

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  ACTIVE: 'Active',
  PARTIAL: 'Partial',
  CLAIMED: 'Claimed',
  COLLECTED: 'Collected',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

export function isListingTimeWindowClosed(listing: any): boolean {
  const now = Date.now();
  const bestBefore = listing?.bestBefore ? new Date(listing.bestBefore).getTime() : NaN;
  const pickupByTime = listing?.pickupByTime ? new Date(listing.pickupByTime).getTime() : NaN;

  if (Number.isFinite(bestBefore) && bestBefore <= now) return true;
  if (Number.isFinite(pickupByTime) && pickupByTime <= now) return true;
  return false;
}

/** True when at least one claim is collected (claim row or driver pickup). */
export function listingHasCollectedClaim(listing: any): boolean {
  const claims = Array.isArray(listing?.foodClaims) ? listing.foodClaims : [];
  if (
    claims.some((claim: any) => {
      const status = String(claim?.status || '').toUpperCase();
      if (status === 'COLLECTED' || status === 'COMPLETED') return true;
      if (claim?.collectedAt) return true;
      const pickups = Array.isArray(claim?.driverPickups) ? claim.driverPickups : [];
      return pickups.some((p: any) => String(p?.status || '').toUpperCase() === 'COLLECTED');
    })
  ) {
    return true;
  }
  const claimStatus = String(listing?.claimStatus || '').toUpperCase();
  return claimStatus === 'COLLECTED' || claimStatus === 'COMPLETED';
}

/** Map API / claim status to a canonical listing status for UI. */
export function resolveListingStatus(listing: any): ListingStatus {
  const status = String(listing?.status || '').toUpperCase();
  const claimStatus = String(listing?.claimStatus || '').toLowerCase();
  const hasCollected = listingHasCollectedClaim(listing);
  const remaining = Number(listing?.remainingQtyKg);

  let resolved: ListingStatus = 'ACTIVE';
  if (status === 'ACTIVE' || status === 'AVAILABLE') resolved = 'ACTIVE';
  else if (status === 'PARTIAL') resolved = 'PARTIAL';
  else if (status === 'EXPIRED') resolved = 'EXPIRED';
  else if (status === 'CANCELLED') resolved = 'CANCELLED';
  else if (status === 'COLLECTED' || status === 'COMPLETED') {
    resolved = 'COLLECTED';
  } else if (status === 'CLAIMED') {
    // DB only has CLAIMED after full claim — collected is claim-level.
    resolved = hasCollected ? 'COLLECTED' : 'CLAIMED';
  } else if (['collected', 'completed', 'verified'].includes(claimStatus)) {
    resolved = 'COLLECTED';
  } else if (['pending', 'confirmed', 'claimed'].includes(claimStatus)) {
    resolved = 'CLAIMED';
  }

  // Driver/charity collected the claim(s) but listing row still ACTIVE/PARTIAL/CLAIMED.
  if (hasCollected) {
    if (resolved === 'CLAIMED') return 'COLLECTED';
    if (resolved === 'ACTIVE' || resolved === 'PARTIAL') {
      if (!Number.isFinite(remaining) || remaining <= 0) {
        return 'COLLECTED';
      }
      // Leftover kg remains — keep partial, not "fresh active".
      resolved = 'PARTIAL';
    }
  }

  // Open claims exist but listing row still ACTIVE (stale status).
  if (resolved === 'ACTIVE') {
    const claims = Array.isArray(listing?.foodClaims) ? listing.foodClaims : [];
    const hasOpenClaim = claims.some((claim: any) => {
      const s = String(claim?.status || '').toUpperCase();
      return Boolean(s) && s !== 'CANCELLED';
    });
    if (hasOpenClaim) {
      resolved = !Number.isFinite(remaining) || remaining <= 0 ? 'CLAIMED' : 'PARTIAL';
    }
  }

  // Past pickup / best-before should display and filter as expired even before the worker flips DB status.
  if ((resolved === 'ACTIVE' || resolved === 'PARTIAL') && isListingTimeWindowClosed(listing)) {
    return 'EXPIRED';
  }

  return resolved;
}

export function getListingStatusLabel(listing: any): string {
  return LISTING_STATUS_LABELS[resolveListingStatus(listing)];
}

export function isListingExpired(listing: any): boolean {
  return resolveListingStatus(listing) === 'EXPIRED';
}

export function isListingActive(listing: any): boolean {
  const status = resolveListingStatus(listing);
  return status === 'ACTIVE' || status === 'PARTIAL';
}

/** Fully claimed, not yet collected — further action still needed. */
export function isListingClaimed(listing: any): boolean {
  return resolveListingStatus(listing) === 'CLAIMED';
}

/** At least one claim has been marked collected. */
export function isListingCollected(listing: any): boolean {
  return resolveListingStatus(listing) === 'COLLECTED';
}

/** Kg from COLLECTED claims only (falls back to listing food items if claim qty missing). */
export function getCollectedClaimKg(listing: any): number {
  const claims = Array.isArray(listing?.foodClaims) ? listing.foodClaims : [];
  const collected = claims.filter(
    (claim: any) => String(claim?.status || '').toUpperCase() === 'COLLECTED',
  );
  if (collected.length === 0) return 0;

  const fromClaims = collected.reduce((sum: number, claim: any) => {
    if (Number.isFinite(Number(claim?.qtyKg))) {
      return sum + Number(claim.qtyKg);
    }
    const items = Array.isArray(claim?.claimItems) ? claim.claimItems : [];
    const itemKg = items.reduce(
      (itemSum: number, item: any) => itemSum + Number(item?.qtyKg || 0),
      0,
    );
    return sum + itemKg;
  }, 0);

  if (fromClaims > 0) return fromClaims;

  return (listing?.foodItems || []).reduce(
    (sum: number, item: any) => sum + Number(item.totalQtyKg || 0),
    0,
  );
}

export function isListingCancelled(listing: any): boolean {
  return resolveListingStatus(listing) === 'CANCELLED';
}

/** Newest listings first (createdAt, then id). */
export function compareListingsByNewest(a: any, b: any): number {
  const aMs = new Date(a.createdAt || a.updatedAt || 0).getTime();
  const bMs = new Date(b.createdAt || b.updatedAt || 0).getTime();
  if (bMs !== aMs) return bMs - aMs;
  return Number(b.id || 0) - Number(a.id || 0);
}

export function sortListingsByNewest<T>(listings: T[]): T[] {
  return [...listings].sort(compareListingsByNewest);
}