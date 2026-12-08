import { claimsService } from '@/services/claims.service';
import {
  fetchDiscoverListings,
  fetchNearbyDiscoverListings,
  mapDiscoverListing,
  type DiscoverAudience,
} from '@/services/foodListing.service';
import type { AvailableFoodMode } from '@/hooks/useAvailableFoodMode';
import {
  formatListingPickupDateRange,
  formatListingPickupWindow,
} from '@/utils/dateFormat';
import { parseStarRating } from '@/utils/rating';
import { formatListingDateTime } from '@/utils/dateFormat';
import { storageLabelsOf } from '@/constants/listingConditionIcons';
import { formatPhoneForDisplay } from '@/data/countryCodes';

/** How the food must be handled, from the listing, so the collector knows before they arrive. */
export type FoodHandlingDetails = {
  /** Formatted use by date and time, or '' when the listing has none. */
  useBy: string;
  /** Fridge / Freezer / Ambient / Hot, as picked on the listing. */
  storage: string[];
  needsReheating: boolean;
  allergens: string[];
};

function foodHandlingOf(listing: any): FoodHandlingDetails {
  return {
    useBy: listing?.bestBefore ? formatListingDateTime(listing.bestBefore) : '',
    storage: storageLabelsOf(listing ?? {}),
    needsReheating: Boolean(listing?.needsReheating),
    allergens: Array.isArray(listing?.allergens) ? listing.allergens.map(String).filter(Boolean) : [],
  };
}

export type ReceiverUpdateType = 'new_surplus' | 'pickup' | 'collected' | 'feedback';
export type ReceiverUpdateSection = 'Today' | 'Previous';

export type ReceiverUpdateItem = {
  id: string;
  type: ReceiverUpdateType;
  section: ReceiverUpdateSection;
  title: string;
  quantityKg: number;
  distance: string;
  /** Full pickup address (street, suburb, state, postcode), as the card shows it. */
  address: string;
  timeLabel: string;
  driverName?: string | null;
  /** Undriven PENDING/CONFIRMED claim — claimant can self-collect. */
  canMarkCollected?: boolean;
  claimId?: number;
  listingId?: number;
  items?: ReceiverPickupItem[];
  rating?: number | null;
  ratingNote?: string | null;
  partnerRating?: number | null;
  pickupAddress?: string | null;
  pickupLat?: number | null;
  pickupLng?: number | null;
  pickupWindow?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  collectionNotes?: string | null;
  handling?: FoodHandlingDetails;
  /** Completed driver delivery exists for this claim. */
  canRateDriver?: boolean;
  /** Claimant already rated the driver. */
  driverRated?: boolean;
  /** Charity/farmer star rating of the driver (when already submitted). */
  driverRating?: number | null;
  requiresItemCheck?: boolean;
  itemCheckDone?: boolean;
  pendingChangeId?: number | null;
  pendingChangeSummary?: string | null;
};

export type ReceiverPickupCardStatus =
  | 'unclaimed'
  | 'claimed'
  | 'awaiting_driver'
  | 'enroute'
  | 'completed'
  | 'cancelled';

export type ReceiverPickupItem = {
  name: string;
  available: number;
  claimed: number;
};

export type ReceiverPickup = {
  id: string;
  restaurantName: string;
  restaurantAddress: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  distance: string;
  restaurantPhone: string;
  contactName?: string | null;
  driverName: string | null;
  driverPhone: string | null;
  /** "Driver" when a driver pickup exists, otherwise "Collector". */
  assigneeLabel: string;
  pickupDateLabel: string;
  pickupTimeLabel: string;
  instructions: string;
  collectionNotes?: string | null;
  handling?: FoodHandlingDetails;
  weightKg: number;
  cardStatus: ReceiverPickupCardStatus;
  /** Undriven PENDING/CONFIRMED claim — claimant can self-collect. */
  canMarkCollected?: boolean;
  isNextPickup?: boolean;
  items: ReceiverPickupItem[];
  claimId?: number;
  listingId?: number;
  requiresItemCheck?: boolean;
  itemCheckDone?: boolean;
  pendingChangeId?: number | null;
  pendingChangeSummary?: string | null;
};

const CLAIMS_PAGE_SIZE = 100;

export function unwrapClaimsPayload(payload: unknown): any[] {
  if (Array.isArray(payload)) return payload;
  const data = payload as any;
  if (Array.isArray(data?.claims)) return data.claims;
  if (Array.isArray(data?.data?.claims)) return data.data.claims;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

export async function fetchAllMyClaims(maxPages = 10): Promise<any[]> {
  const all: any[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    const payload = await claimsService.getMyClaims({ page, limit: CLAIMS_PAGE_SIZE });
    const claims = unwrapClaimsPayload(payload);
    all.push(...claims);
    totalPages = Math.max(
      1,
      Number((payload as any)?.totalPages ?? (payload as any)?.data?.totalPages ?? 1),
    );
    page += 1;
  } while (page <= totalPages && page <= maxPages);

  return all;
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function sectionForIso(iso?: string | null): ReceiverUpdateSection {
  if (!iso) return 'Previous';
  const when = new Date(iso).getTime();
  if (!Number.isFinite(when)) return 'Previous';
  return startOfDay(new Date(when)) === startOfDay(new Date()) ? 'Today' : 'Previous';
}

function formatClock(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso)
    .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(' ', '')
    .toLowerCase();
}

function formatDayLabel(iso?: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  const dayMs = 24 * 60 * 60 * 1000;
  if (day === today) return 'Today';
  if (day === today - dayMs) return 'Yesterday';
  return `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`;
}

function formatTimeLabel(from?: string | null, to?: string | null) {
  const label = formatListingPickupWindow(from, to);
  return label === '—' ? 'Pickup window TBC' : label;
}

function formatPickupDateRangeLabel(from?: string | null, to?: string | null) {
  const range = formatListingPickupDateRange(from, to);
  if (range !== '—') return range;
  return formatDayLabel(from || to);
}

/** The whole pickup address, with the postcode added when the address doesn't already end in it. */
function fullAddress(address?: string | null, postcode?: string | null) {
  const text = String(address ?? '').trim();
  const code = String(postcode ?? '').trim();
  if (!text) return code;
  if (!code || text.includes(code)) return text;
  return `${text} ${code}`;
}

function formatKg(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

function claimQuantityKg(claim: any): number {
  const items = Array.isArray(claim?.claimItems) ? claim.claimItems : [];
  const fromItems = items.reduce(
    (sum: number, item: any) => sum + Number(item?.qtyKg || 0),
    0,
  );
  if (fromItems > 0) return formatKg(fromItems);

  // Prefer remaining/total on the listing only when claim lines are missing.
  const listingQty = Number(
    claim?.listing?.remainingQtyKg ?? claim?.listing?.totalQtyKg ?? 0,
  );
  return formatKg(listingQty);
}

function pickDriverPickup(claim: any): any | null {
  const pickups = Array.isArray(claim?.driverPickups) ? claim.driverPickups : [];
  if (pickups.length === 0) return null;

  const ranked = [...pickups].sort((a, b) => {
    const rank = (status: string) => {
      const s = String(status || '').toUpperCase();
      if (s === 'COLLECTED') return 0;
      if (s === 'ARRIVED' || s === 'EN_ROUTE') return 1;
      if (s === 'ACCEPTED' || s === 'ASSIGNED') return 2;
      if (s === 'CANCELLED') return 9;
      return 5;
    };
    const byStatus = rank(a?.status) - rank(b?.status);
    if (byStatus !== 0) return byStatus;
    return new Date(b?.collectedAt || b?.createdAt || 0).getTime()
      - new Date(a?.collectedAt || a?.createdAt || 0).getTime();
  });

  // Keep ASSIGNED/ACCEPTED even when nested driver is missing (stale cache / partial payload).
  return (
    ranked.find((p) => String(p?.status || '').toUpperCase() !== 'CANCELLED') ||
    ranked[0] ||
    null
  );
}

const ACTIVE_DRIVER_PICKUP_STATUSES = new Set([
  'ASSIGNED',
  'ACCEPTED',
  'EN_ROUTE',
  'ARRIVED',
]);

function hasActiveDriverPickup(claim: any): boolean {
  const pickups = Array.isArray(claim?.driverPickups) ? claim.driverPickups : [];
  if (
    pickups.some((p: { status?: string }) =>
      ACTIVE_DRIVER_PICKUP_STATUSES.has(String(p?.status || '').toUpperCase()),
    )
  ) {
    return true;
  }
  const pickup = pickDriverPickup(claim);
  if (!pickup) return false;
  return ACTIVE_DRIVER_PICKUP_STATUSES.has(String(pickup.status || '').toUpperCase());
}

function completedDriverPickup(claim: any): any | null {
  const pickups = Array.isArray(claim?.driverPickups) ? claim.driverPickups : [];
  if (pickups.length === 0) return null;

  // Prefer the newest COLLECTED pickup. Nested `driver` can be missing on stale
  // or partial payloads — a COLLECTED DriverPickup still means a driver delivered.
  const collected = [...pickups]
    .filter((p) => String(p?.status || '').toUpperCase() === 'COLLECTED')
    .sort(
      (a, b) =>
        new Date(b?.collectedAt || b?.createdAt || 0).getTime() -
        new Date(a?.collectedAt || a?.createdAt || 0).getTime(),
    );

  return collected[0] || null;
}

function driverDisplayName(pickup: any): string | null {
  const driver = pickup?.driver;
  if (!driver) return null;
  const name = [driver.firstName, driver.lastName].filter(Boolean).join(' ').trim();
  return name || null;
}

function driverName(claim: any): string | null {
  const pickup = pickDriverPickup(claim);
  const driver = pickup?.driver;
  if (!driver) {
    // Self-collection by the claimant site — show the site contact instead of
    // a misleading "no driver" line.
    if (hasActiveDriverPickup(claim)) return null;
    const siteName = claim?.claimantSite?.contactName;
    return siteName ? String(siteName) : null;
  }
  const name = [driver.firstName, driver.lastName].filter(Boolean).join(' ').trim();
  return name || null;
}

function driverPhone(claim: any): string | null {
  const pickup = pickDriverPickup(claim);
  return formatPhoneForDisplay(pickup?.driver?.phoneNumber || claim?.claimantSite?.contactMobile) || null;
}

function driverRoleLabel(claim: any): string {
  return pickDriverPickup(claim)?.driver ? 'Driver' : 'Collector';
}

function isCollectedClaim(claim: any): boolean {
  const status = String(claim?.status || '').toUpperCase();
  if (status === 'COLLECTED' || status === 'COMPLETED') return true;
  if (claim?.collectedAt) return true;
  const pickupStatus = String(pickDriverPickup(claim)?.status || '').toUpperCase();
  return pickupStatus === 'COLLECTED';
}

function pickupStatusFromClaim(claim: any): ReceiverPickupCardStatus {
  const status = String(claim?.status || '').toUpperCase();
  if (status === 'CANCELLED') return 'cancelled';
  if (isCollectedClaim(claim)) return 'completed';

  const pickupStatus = String(pickDriverPickup(claim)?.status || '').toUpperCase();
  if (pickupStatus === 'EN_ROUTE' || pickupStatus === 'ARRIVED') return 'enroute';
  if (pickupStatus === 'ASSIGNED' || pickupStatus === 'ACCEPTED') return 'awaiting_driver';
  // No live driver assignment → self-pickup ready (Claimed), not awaiting driver.
  if (status === 'CONFIRMED' || status === 'PENDING') {
    return 'claimed';
  }
  return 'claimed';
}

function readCoordinate(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function listingPickupCoordinates(listing: any): { pickupLat: number | null; pickupLng: number | null } {
  const site = listing?.site || {};
  const candidates = [
    [listing?.pickupLat, listing?.pickupLng],
    [site.latitude ?? site.lat, site.longitude ?? site.lng],
  ];
  for (const [rawLat, rawLng] of candidates) {
    const lat = readCoordinate(rawLat);
    const lng = readCoordinate(rawLng);
    if (lat !== null && lng !== null && !(lat === 0 && lng === 0)) {
      return { pickupLat: lat, pickupLng: lng };
    }
  }
  return { pickupLat: null, pickupLng: null };
}

function listingPickupContact(listing: any) {
  const site = listing?.site || {};
  const org = listing?.organisation || {};
  const address = [listing?.pickupAddress || site.address, listing?.pickupPostcode || site.postcode]
    .filter(Boolean)
    .join(', ');
  return {
    ...listingPickupCoordinates(listing),
    pickupAddress: address || listing?.pickupAddress || site.address || '',
    contactName: site.contactName || org.contactName || '',
    contactPhone: formatPhoneForDisplay(
      site.contactMobile ||
      site.contactPhone ||
      site.phoneNumber ||
      org.contactMobile ||
      '',
    ),
    collectionNotes:
      listing?.collectionNotes ||
      listing?.collectionInstructions ||
      site.collectionInstructions ||
      '',
    handling: foodHandlingOf(listing),
  };
}

function storageInstructions(listing: any): string {
  const bits: string[] = [];
  if (listing?.needsRefrigeration) bits.push('Needs refrigeration');
  if (listing?.needsHot) bits.push('Keep hot');
  if (listing?.needsReheating) bits.push('Reheat before serving');
  return bits.join(' · ') || 'Follow on-site instructions';
}

function claimItemsToPickupItems(claim: any): ReceiverPickupItem[] {
  const claimedItems = Array.isArray(claim?.claimItems) ? claim.claimItems : [];
  if (claimedItems.length > 0) {
    return claimedItems.map((item: any) => {
      const claimed = Number(item?.qtyKg || 0);
      const available = Number(item?.foodItem?.totalQtyKg || claimed);
      return {
        name: item?.foodItem?.name || 'Food item',
        available,
        claimed,
      };
    });
  }

  return (claim?.listing?.foodItems || []).map((item: any) => ({
    name: item?.name || 'Food item',
    available: Number(item?.totalQtyKg || item?.remainingQtyKg || 0),
    claimed: Number(item?.totalQtyKg || item?.remainingQtyKg || 0),
  }));
}

function listingToPickupItems(listing: any): ReceiverPickupItem[] {
  return (listing?.foodItems || []).map((item: any) => ({
    name: item?.name || 'Food item',
    available: Number(item?.remainingQtyKg ?? item?.totalQtyKg ?? 0),
    claimed: 0,
  }));
}

function claimBelongsToViewerSite(claim: any, viewerSiteId?: number | null): boolean {
  if (viewerSiteId == null) return true;
  const claimSite = Number(claim?.claimantSiteId ?? claim?.claimantSite?.id);
  if (!Number.isFinite(claimSite) || claimSite <= 0) {
    // Legacy org-level claim — treat as belonging to every site.
    return true;
  }
  return claimSite === viewerSiteId;
}

function itemCheckMeta(claim: any) {
  const pendingId = Number(claim?.pendingChangeId);
  return {
    requiresItemCheck: Boolean(
      claim?.requiresItemCheck ??
        claim?.listing?.requiresItemCheck ??
        (claim?.claimKind === 'CONSOLIDATED_MASTER' || claim?.listing?.consolidatedRole === 'MASTER'),
    ),
    itemCheckDone: Boolean(claim?.itemCheckDone),
    pendingChangeId: Number.isFinite(pendingId) && pendingId > 0 ? pendingId : null,
    pendingChangeSummary: claim?.pendingChange?.summary || claim?.pendingMaterialChange?.summary || null,
  };
}

/**
 * Builds the charity/farmer Updates feed from the org's claims plus available
 * surplus nearby (or from the notification inbox feed).
 */
export function mapReceiverUpdates(params: {
  claims: any[];
  availableListings: ReturnType<typeof mapDiscoverListing>[];
  /** When set, only hide surplus for listings claimed by THIS site. */
  viewerSiteId?: number | null;
}): ReceiverUpdateItem[] {
  const { claims, availableListings, viewerSiteId = null } = params;
  const claimedListingIds = new Set(
    claims
      .filter((claim) => claimBelongsToViewerSite(claim, viewerSiteId))
      .map((claim) => Number(claim?.listingId || claim?.listing?.id))
      .filter(Boolean),
  );

  const updates: ReceiverUpdateItem[] = [];

  for (const listing of availableListings) {
    if (claimedListingIds.has(Number(listing.listingId))) continue;
    const status = String(listing.statusRaw || '').toUpperCase();
    if (status && status !== 'ACTIVE' && status !== 'PARTIAL' && status !== 'AVAILABLE') {
      continue;
    }

    updates.push({
      id: `surplus-${listing.id}`,
      type: 'new_surplus',
      section: sectionForIso(String(listing.listedAt || '')),
      title: listing.businessName,
      quantityKg: formatKg(Number(listing.quantityKg || 0)),
      distance: listing.distance && listing.distance !== '—' ? `${listing.distance} away` : '',
      address: fullAddress(listing.pickupAddress),
      timeLabel: listing.pickupWindow || formatTimeLabel(String(listing.listedAt || ''), String(listing.expiresAt || '')),
      listingId: listing.listingId,
    });
  }

  for (const claim of claims) {
    const status = String(claim?.status || '').toUpperCase();
    if (status === 'CANCELLED') continue;

    const listing = claim?.listing || {};
    const title =
      listing?.organisation?.name ||
      listing?.site?.organisationName ||
      'Business';
    const quantityKg = claimQuantityKg(claim);
    const address = listing?.pickupAddress || listing?.site?.address || '';
    const distance = '';
    const fullPickupAddress = fullAddress(address, listing?.pickupPostcode || listing?.site?.postcode);
    const timeLabel = formatTimeLabel(listing?.pickupFromTime, listing?.pickupByTime);
    const pickup = listingPickupContact(listing);
    const collected = isCollectedClaim(claim);
    const rating = parseStarRating(claim?.rating);
    const partnerRating = parseStarRating(claim?.providerRating ?? claim?.provider_rating);
    const ratingNote = (claim?.ratingNote ?? claim?.rating_note ?? null) as string | null;
    const completedDriver = completedDriverPickup(claim);
    const existingDriverRating = parseStarRating(completedDriver?.charityDriverRating);
    const canRateDriver = Boolean(completedDriver) && existingDriverRating == null;
    const driverLabel = completedDriver
      ? driverDisplayName(completedDriver) || 'your driver'
      : null;
    const needsPartnerRating = collected && rating == null;
    const needsFeedback = needsPartnerRating || canRateDriver;
    const canMarkCollected =
      !collected &&
      (status === 'PENDING' || status === 'CONFIRMED') &&
      !hasActiveDriverPickup(claim);
    const sectionDate = collected
      ? claim?.collectedAt || claim?.updatedAt || claim?.createdAt
      : claim?.createdAt || claim?.confirmedAt;

    if (needsFeedback) {
      updates.push({
        id: `feedback-${claim.id}`,
        type: 'feedback',
        section: sectionForIso(sectionDate),
        title,
        quantityKg,
        distance,
        address: fullPickupAddress,
        timeLabel: '',
        claimId: Number(claim.id),
        listingId: Number(listing?.id || claim?.listingId),
        items: claimItemsToPickupItems(claim),
        rating,
        ratingNote,
        partnerRating,
        canRateDriver,
        driverRated: !canRateDriver && Boolean(completedDriver),
        driverRating: existingDriverRating,
        driverName: driverLabel,
      });
    }

    updates.push({
      id: String(claim.id),
      type: collected ? 'collected' : 'pickup',
      section: sectionForIso(sectionDate),
      title,
      quantityKg,
      distance,
      address: fullPickupAddress,
      timeLabel,
      driverName: hasActiveDriverPickup(claim)
        ? driverName(claim)
        : completedDriver
          ? driverLabel
          : null,
      canMarkCollected,
      claimId: Number(claim.id),
      listingId: Number(listing?.id || claim?.listingId),
      canRateDriver,
      driverRated: Boolean(completedDriver) && !canRateDriver,
      driverRating: existingDriverRating,
      items: claimItemsToPickupItems(claim),
      rating,
      ratingNote,
      partnerRating,
      pickupAddress: pickup.pickupAddress,
      pickupLat: pickup.pickupLat,
      pickupLng: pickup.pickupLng,
      pickupWindow: timeLabel,
      contactName: pickup.contactName,
      contactPhone: pickup.contactPhone,
      collectionNotes: pickup.collectionNotes,
      handling: pickup.handling,
      ...itemCheckMeta(claim),
    });
  }

  return updates.sort((a, b) => {
    if (a.section !== b.section) return a.section === 'Today' ? -1 : 1;
    return Number(b.claimId || b.listingId || 0) - Number(a.claimId || a.listingId || 0);
  });
}

/**
 * Builds the charity/farmer Pickup screen from claims + the best available
 * nearby listing for the "next pickup" card.
 */
export function mapReceiverPickups(params: {
  claims: any[];
  availableListings: ReturnType<typeof mapDiscoverListing>[];
  viewerSiteId?: number | null;
}): { nextPickup: ReceiverPickup | null; claimedPickups: ReceiverPickup[] } {
  const { claims, availableListings, viewerSiteId = null } = params;
  const claimedListingIds = new Set(
    claims
      .filter((claim) => claimBelongsToViewerSite(claim, viewerSiteId))
      .map((claim) => Number(claim?.listingId || claim?.listing?.id))
      .filter(Boolean),
  );

  const available = availableListings.find((listing) => {
    if (claimedListingIds.has(Number(listing.listingId))) return false;
    const status = String(listing.statusRaw || '').toUpperCase();
    return !status || status === 'ACTIVE' || status === 'PARTIAL' || status === 'AVAILABLE';
  });

  const nextPickup: ReceiverPickup | null = available
    ? {
        id: `available-${available.id}`,
        restaurantName: available.businessName,
        restaurantAddress: available.pickupAddress,
        distance:
          available.distance && available.distance !== '—'
            ? `${available.distance} away`
            : '',
        restaurantPhone: '',
        driverName: null,
        driverPhone: null,
        assigneeLabel: 'Driver',
        pickupDateLabel: formatPickupDateRangeLabel(
          available.pickupFromTime ?? available.listedAt,
          available.pickupByTime ?? available.expiresAt,
        ),
        pickupTimeLabel: [
          formatClock(available.pickupFromTime),
          formatClock(available.pickupByTime),
        ]
          .filter(Boolean)
          .join(' – '),
        instructions: available.storage || 'Follow on-site instructions',
        weightKg: formatKg(Number(available.quantityKg || 0)),
        cardStatus: 'unclaimed',
        isNextPickup: true,
        items: listingToPickupItems(available),
        listingId: available.listingId,
      }
    : null;

  const claimedPickups: ReceiverPickup[] = claims
    .filter((claim) => claimBelongsToViewerSite(claim, viewerSiteId))
    .map((claim) => {
      const listing = claim?.listing || {};
      const cardStatus = pickupStatusFromClaim(claim);
      const from = listing?.pickupFromTime;
      const to = listing?.pickupByTime;
      const collectedAt = claim?.collectedAt || pickDriverPickup(claim)?.collectedAt;
      const activeDriver = hasActiveDriverPickup(claim);
      const name = activeDriver ? driverName(claim) : null;
      const phone = activeDriver ? driverPhone(claim) : null;
      const canMarkCollected =
        cardStatus === 'claimed' && !activeDriver;
      const pickup = listingPickupContact(listing);

      return {
        id: String(claim.id),
        restaurantName:
          listing?.organisation?.name ||
          listing?.site?.organisationName ||
          'Business',
        restaurantAddress: pickup.pickupAddress || 'Address unavailable',
        pickupLat: pickup.pickupLat,
        pickupLng: pickup.pickupLng,
        distance: '',
        restaurantPhone: pickup.contactPhone,
        contactName: pickup.contactName,
        driverName: name,
        driverPhone: phone,
        assigneeLabel: driverRoleLabel(claim),
        pickupDateLabel:
          cardStatus === 'completed' || cardStatus === 'cancelled'
            ? formatDayLabel(collectedAt || claim?.updatedAt || from)
            : formatPickupDateRangeLabel(from, to),
        pickupTimeLabel:
          cardStatus === 'completed' || cardStatus === 'cancelled'
            ? ''
            : [formatClock(from), formatClock(to)].filter(Boolean).join(' – '),
        instructions: storageInstructions(listing),
        collectionNotes: pickup.collectionNotes,
        handling: pickup.handling,
        weightKg: claimQuantityKg(claim),
        cardStatus,
        canMarkCollected,
        items: claimItemsToPickupItems(claim),
        claimId: Number(claim.id),
        listingId: Number(listing?.id || claim?.listingId),
        ...itemCheckMeta(claim),
      } satisfies ReceiverPickup;
    })
    .sort((a, b) => Number(b.claimId || 0) - Number(a.claimId || 0));

  return { nextPickup, claimedPickups };
}

export async function fetchAvailableListingsForAudience(
  audience: DiscoverAudience,
  mode: AvailableFoodMode,
) {
  if (mode === 'nearby_fallback') {
    const nearby = await fetchNearbyDiscoverListings({ page: 1, limit: 20, allPages: true });
    return nearby.map(mapDiscoverListing);
  }

  const push = await fetchDiscoverListings(audience, { page: 1, limit: 20 });
  try {
    const nearby = await fetchNearbyDiscoverListings({ page: 1, limit: 20, allPages: true });
    if (nearby.length === 0) return push.map(mapDiscoverListing);
    const byId = new Map<number, (typeof push)[number]>();
    for (const item of push) byId.set(Number(item.id), item);
    for (const item of nearby) {
      const id = Number(item.id);
      const prev = byId.get(id);
      byId.set(id, prev ? { ...prev, ...item } : item);
    }
    return [...byId.values()].map(mapDiscoverListing);
  } catch {
    return push.map(mapDiscoverListing);
  }
}

/** True when a driver is/was assigned (not cancelled) — blocks self-pickup UI. */
function hasDriverAssignment(claim: any): boolean {
  const pickups = Array.isArray(claim?.driverPickups) ? claim.driverPickups : [];
  return pickups.some((p: { status?: string }) => {
    const s = String(p?.status || '').toUpperCase();
    return Boolean(s) && s !== 'CANCELLED';
  });
}

/** Claimed by us, not collected, and no driver assigned — self-pickup ready. */
export type SelfPickupClaim = {
  claimId: number;
  listingId: number;
  businessName: string;
  address: string;
  pickupLat: number | null;
  pickupLng: number | null;
  contactName: string;
  contactPhone: string;
  collectionNotes: string;
  handling: FoodHandlingDetails;
  quantityKg: number;
  timeLabel: string;
  items: ReceiverPickupItem[];
  requiresItemCheck?: boolean;
  itemCheckDone?: boolean;
  pendingChangeId?: number | null;
  pendingChangeSummary?: string | null;
};

export function mapSelfPickupClaims(
  claims: any[],
  viewerSiteId?: number | null,
): SelfPickupClaim[] {
  return claims
    .filter((claim) => {
      const status = String(claim?.status || '').toUpperCase();
      if (status !== 'PENDING' && status !== 'CONFIRMED') return false;
      if (isCollectedClaim(claim)) return false;
      // Any live or completed driver trip means this is not a self-pickup.
      if (hasActiveDriverPickup(claim) || hasDriverAssignment(claim)) return false;
      return claimBelongsToViewerSite(claim, viewerSiteId);
    })
    .map((claim) => {
      const listing = claim?.listing || {};
      const pickup = listingPickupContact(listing);
      return {
        claimId: Number(claim.id),
        listingId: Number(listing?.id || claim?.listingId),
        businessName:
          listing?.organisation?.name ||
          listing?.site?.organisationName ||
          'Business',
        address: pickup.pickupAddress || listing?.pickupAddress || listing?.site?.address || '',
        pickupLat: pickup.pickupLat,
        pickupLng: pickup.pickupLng,
        contactName: pickup.contactName,
        contactPhone: pickup.contactPhone,
        collectionNotes: pickup.collectionNotes,
        handling: pickup.handling,
        quantityKg: claimQuantityKg(claim),
        timeLabel: formatTimeLabel(listing?.pickupFromTime, listing?.pickupByTime),
        items: claimItemsToPickupItems(claim),
        ...itemCheckMeta(claim),
      } satisfies SelfPickupClaim;
    })
    .sort((a, b) => b.claimId - a.claimId);
}
