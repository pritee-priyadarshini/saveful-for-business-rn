import {
  normalizeAuthProfile,
  resolveProfileCoordinates,
} from './coordinates';
import { isBusinessMultiHeadOffice, pickDefaultSite } from './defaultHqSite';
import { useSitesStore } from '../store/sitesStore';

export function getSitePickupCoords(authUser: any): { lat: number; lng: number } | null {
  const profile = normalizeAuthProfile(authUser);
  if (isBusinessMultiHeadOffice(authUser)) {
    const hqSite =
      pickDefaultSite(useSitesStore.getState().sites) ||
      pickDefaultSite(profile?.sites);
    const lat = Number(hqSite?.latitude ?? hqSite?.lat);
    const lng = Number(hqSite?.longitude ?? hqSite?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
  }
  return resolveProfileCoordinates(profile);
}

export function getSitePostcode(authUser: any): string | undefined {
  const profile = normalizeAuthProfile(authUser);
  const org = profile?.organisation ?? profile?.organization;
  const hqSite = isBusinessMultiHeadOffice(authUser)
    ? pickDefaultSite(useSitesStore.getState().sites) || pickDefaultSite(profile?.sites)
    : null;
  const site = hqSite ?? profile?.sites?.[0] ?? profile?.site;

  return site?.postcode ?? site?.postCode ?? org?.postcode ?? undefined;
}

export {
  formatApiError,
  formatApiErrorMessage,
} from './apiError';

/**
 * Address and position of one of the organisation's sites, from the sites the app
 * has loaded. Used for a listing made from a Make Food Count record, whose pickup
 * is the record's site (which an admin may have picked), not the admin's own.
 */
export function siteLocationById(
  siteId: number | null | undefined,
): { address: string | null; postcode: string | undefined; coords: { lat: number; lng: number } | null } | null {
  if (siteId == null) return null;
  const site = (useSitesStore.getState().sites ?? []).find((row: any) => Number(row?.id) === siteId);
  if (!site) return null;
  const lat = Number(site.latitude ?? site.lat);
  const lng = Number(site.longitude ?? site.lng);
  return {
    address: typeof site.address === 'string' && site.address.trim() ? site.address.trim() : null,
    postcode: site.postcode ?? site.postCode ?? undefined,
    coords: Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null,
  };
}
