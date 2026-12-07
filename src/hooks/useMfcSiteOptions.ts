import { useMemo } from 'react';
import { create } from 'zustand';

import type { MfcSiteOption } from '@/components/makeFoodCount/MfcSitePicker';
import { useAuthStore } from '@/store/authStore';
import { useSitesStore } from '@/store/sitesStore';
import { getSiteDisplayName, isSiteScopedImpactUser, profileSiteIds } from '@/utils/impactSites';

/** Sites this account can record for (and see records of). */
export function useMfcSiteOptions(): MfcSiteOption[] {
  const sites = useSitesStore((state) => state.sites);
  const authUser = useAuthStore((state) => state.authUser);
  return useMemo(() => {
    const all = (sites ?? [])
      .map((site: any) => ({ id: Number(site?.id), name: getSiteDisplayName(site) }))
      .filter((site) => Number.isFinite(site.id) && site.id > 0);
    // Site managers and staff record for their own site only, never the organisation's others.
    if (!isSiteScopedImpactUser(authUser)) return all;
    const own = new Set(profileSiteIds(authUser));
    return all.filter((site) => own.has(site.id));
  }, [sites, authUser]);
}

/**
 * The site Recent records is showing. Its own choice, separate from the open draft's site:
 * opening a record must not change which records are listed. Not persisted, so the list
 * starts on the default site each time the app opens.
 */
const useRecordsSiteChoice = create<{ siteId: number | null; setSiteId: (id: number) => void }>((set) => ({
  siteId: null,
  setSiteId: (id) => set({ siteId: id }),
}));

/** The chosen site, else the organisation's default site, else the first one this account can see. */
export function useMfcRecordsSite(): { siteId: number | null; setSiteId: (id: number) => void } {
  const options = useMfcSiteOptions();
  const defaultSiteId = useSitesStore((state) => state.defaultSiteId);
  const chosen = useRecordsSiteChoice((state) => state.siteId);
  const setSiteId = useRecordsSiteChoice((state) => state.setSiteId);
  const has = (id: number | null) => id != null && options.some((site) => site.id === id);
  const siteId = has(chosen) ? chosen : has(defaultSiteId) ? defaultSiteId : options[0]?.id ?? null;
  return { siteId, setSiteId };
}
