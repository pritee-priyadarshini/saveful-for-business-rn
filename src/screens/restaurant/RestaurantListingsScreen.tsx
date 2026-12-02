import React, { useMemo, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Modal,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '../../components/AppText';
import { Screen } from '../../components/Screen';
import { HeroHeader } from '../../components/HeroHeader';
import { Skeleton } from '../../components/Skeleton';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { useBottomTabPadding } from '@/hooks/useBottomTabPadding';

import { palette } from '@/theme/colors';
import { elevation } from '@/theme/elevation';
import { hp, normalize, useResponsiveLayout, wp } from '@/utils/responsive';
import { buildDashboardShellStyles } from '@/utils/dashboardAdaptive';
import { ListingStatus } from '@/types';
import {
  compareListingsByNewest,
  estimateMealsSaved,
  getListingAudience,
  getListingStatusLabel,
  isAnimalListing,
  isListingActive,
  isListingCancelled,
  isListingClaimed,
  isListingCollected,
  isListingExpired,
  isPeopleListing,
  resolveListingStatus,
} from '../../utils/foodListing';
import { formatListingPickupDateRange } from '../../utils/dateFormat';
import { showErrorAlert, showSuccessAlert } from '../../utils/apiError';
import { isGloballyHandledBillingError } from '../../utils/billingErrors';
import { showConfirmAlert } from '../../store/appAlertStore';
import { CollectionStatusBadge } from '@/components/consolidated/CollectionStatusBadge';
import { HandoverButton } from '@/components/consolidated/HandoverButton';
import { consolidatedService } from '@/services/consolidated.service';
import { canEditContribution, canWithdrawContribution, formatDateInZone, formatTimeInZone } from '@/utils/consolidated';
import { useAppContext } from '../../store/AppContext';
import { useListingsStore } from '../../store/listingsStore';
import { useSitesStore } from '../../store/sitesStore';
import { selectCanManageBilling, useSubscriptionStore } from '@/store/subscriptionStore';
import { showSubscriptionRequiredPrompt } from '@/utils/subscriptionAccess';
import { fetchListingDetail } from '../../services/foodListing.service';
import { OfferToConnectionModal } from '@/components/OfferToConnectionModal';
import { ReleaseDestinationModal } from '@/components/ReleaseDestinationModal';
import { ReleaseToNetworkModal, type ReleaseWindowChoice } from '@/components/ReleaseToNetworkModal';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { connectionsService, type ConnectionToday } from '@/services/connections.service';
import {
  isReservedListing,
  matchReservedDay,
  otherOpenConnections,
} from '@/utils/connections';
import { isVirtualHqSiteId } from '@/utils/defaultHqSite';
import { resolveListingSiteId } from '@/utils/listingSite';

type MetaBoxLayout = 'half' | 'centered';
type ListingFilter = 'all' | 'people' | 'animals';
type StatusFilter = 'all' | 'active' | 'expired' | 'claimed' | 'collected' | 'cancelled';

/** Claimed-but-not-collected blue, shared by the status chip and card banner. */
const CLAIMED_ACCENT = '#2F6FED';

const STATUS_FILTER_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'active', label: 'Active' },
  { key: 'all', label: 'All' },
  { key: 'claimed', label: 'Claimed' },
  { key: 'expired', label: 'Expired' },
  { key: 'collected', label: 'Collected' },
  { key: 'cancelled', label: 'Cancelled' },
];

const LISTING_STATUS_PRIORITY: Record<ListingStatus, number> = {
  ACTIVE: 0,
  PARTIAL: 1,
  CLAIMED: 2,
  COLLECTED: 3,
  EXPIRED: 4,
  CANCELLED: 5,
};

function matchesStatusFilter(listing: any, statusFilter: StatusFilter): boolean {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'active') return isListingActive(listing);
  if (statusFilter === 'claimed') return isListingClaimed(listing);
  if (statusFilter === 'expired') return isListingExpired(listing);
  if (statusFilter === 'collected') return isListingCollected(listing);
  if (statusFilter === 'cancelled') return isListingCancelled(listing);
  return true;
}

type ListingTheme = {
  accent: string;
  statusBg: string;
  bannerBg: string;
  cardBg: string;
  border: string;
  categoryLabel: string;
  categoryIcon: any;
  notification: string;
};

const PEOPLE_THEME: ListingTheme = {
  accent: palette.kale,
  statusBg: '#D8EBDF',
  bannerBg: '#F0F8F3',
  cardBg: palette.white,
  border: '#C8E0D2',
  categoryLabel: 'For People',
  categoryIcon: require('../../../assets/placeholder/people_icon.png'),
  notification: 'Nearby charities have been notified',
};

const ANIMAL_THEME: ListingTheme = {
  accent: palette.orange,
  statusBg: '#FFE8CC',
  bannerBg: '#FFF6EC',
  cardBg: palette.white,
  border: '#FDDBB0',
  categoryLabel: 'For Animals',
  categoryIcon: require('../../../assets/placeholder/cow_front.png'),
  notification: 'Nearby farms have been notified',
};

const META_ICONS = {
  items: require('../../../assets/placeholder/veggie_basket_icon.png'),
  calendar: require('../../../assets/placeholder/calender_icon.png'),
  time: require('../../../assets/placeholder/clock_icon.png'),
  impact: require('../../../assets/placeholder/leaf_icon.png'),
};

function getListingTheme(listing: any): ListingTheme {
  return getListingAudience(listing) === 'animal' ? ANIMAL_THEME : PEOPLE_THEME;
}

function formatExpiredOn(listing: any) {
  const value = listing?.updatedAt || listing?.pickupByTime || listing?.pickupFromTime;
  if (!value) return '—';
  const date = new Date(value);
  return date
    .toLocaleString([], {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(',', '');
}

function getTotalKg(listing: any) {
  return (listing?.foodItems || []).reduce(
    (sum: number, item: any) => sum + Number(item.totalQtyKg || 0),
    0,
  );
}

function getRemainingKg(listing: any) {
  if (listing?.remainingQtyKg != null) return Number(listing.remainingQtyKg);
  return (listing?.foodItems || []).reduce(
    (sum: number, item: any) => sum + Number(item.remainingQtyKg ?? item.totalQtyKg ?? 0),
    0,
  );
}

function getClaimedKg(listing: any) {
  return Math.max(0, getTotalKg(listing) - getRemainingKg(listing));
}

function formatKg(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function isListingPartial(listing: any) {
  return resolveListingStatus(listing) === 'PARTIAL';
}

function formatPickupDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`;
}

function formatPickupDateRange(from?: string | null, to?: string | null) {
  const range = formatListingPickupDateRange(from, to);
  if (range !== '—') return range;
  return formatPickupDate(from || to);
}

function formatPickupTime(from?: string | null, to?: string | null) {
  if (!from || !to) return '—';
  const fmt = (d: Date) =>
    d
      .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })
      .replace(' ', '')
      .toLowerCase();
  return `${fmt(new Date(from))} – ${fmt(new Date(to))}`;
}

function formatCollectedOn(listing: any) {
  const claims = Array.isArray(listing?.foodClaims) ? listing.foodClaims : [];
  const collectedClaim = claims.find(
    (claim: any) => String(claim?.status || '').toUpperCase() === 'COLLECTED' && claim?.collectedAt,
  );
  const value =
    collectedClaim?.collectedAt ||
    listing?.collectedAt ||
    listing?.updatedAt ||
    listing?.pickupFromTime ||
    listing?.createdAt;
  if (!value) return '—';
  const date = new Date(value);
  return date
    .toLocaleString([], {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(',', '');
}

function formatClaimedOn(listing: any) {
  const claims = Array.isArray(listing?.foodClaims) ? listing.foodClaims : [];
  const openClaim = claims.find((claim: any) => {
    const status = String(claim?.status || '').toUpperCase();
    return status === 'PENDING' || status === 'CONFIRMED';
  });
  const value =
    openClaim?.confirmedAt ||
    openClaim?.createdAt ||
    claims[0]?.createdAt ||
    listing?.updatedAt ||
    listing?.createdAt;
  if (!value) return '—';
  const date = new Date(value);
  return date
    .toLocaleString([], {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(',', '');
}

function buildInstructions(listing: any) {
  const parts = [
    listing?.needsRefrigeration && 'Needs refrigeration',
    listing?.needsReheating && 'Needs reheating',
    (listing?.containsAllergens || (listing?.allergens?.length ?? 0) > 0) && 'Contains allergens',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No special instructions';
}

function getImpactText(listing: any) {
  const totalKg = getTotalKg(listing);
  if (getListingAudience(listing) === 'animal') {
    return `${Math.round(totalKg)} kg feed diverted from landfill`;
  }
  return `~${estimateMealsSaved(totalKg)} meals created`;
}

export function RestaurantListingsScreen({ navigation }: any) {
  useTransparentStatusBar('light');
  const r = useResponsiveLayout();
  const adaptive = useMemo(() => buildDashboardShellStyles(r, { heroPhoneHp: 22 }), [r]);
  const bottomPadding = useBottomTabPadding(r.isTablet ? 24 : hp(2));
  const { authUser, currentProfile, selectedRole } = useAppContext();
  const isHqListings = selectedRole === 'restaurant_multi';
  const entitled = useSubscriptionStore((s) => s.entitlements?.entitled === true);

  const goToCreateListing = useCallback(() => {
    if (isHqListings && !entitled) {
      showSubscriptionRequiredPrompt({
        canManageBilling: selectCanManageBilling(),
      });
      return;
    }
    navigation.navigate('Surplus');
  }, [isHqListings, entitled, navigation]);
  const defaultSiteId = useSitesStore((s) => s.defaultSiteId);
  const ensureDefaultHqSite = useSitesStore((s) => s.ensureDefaultHqSite);
  const {
    siteListings,
    orgListings,
    isFetchingSite,
    isFetchingOrg,
    fetchSiteListings,
    fetchOrgListings,
    cancelListing: storeCancelListing,
  } = useListingsStore();
  const listings = useMemo(() => {
    if (!isHqListings) return siteListings;
    if (defaultSiteId == null) return orgListings;
    return orgListings.filter((listing) => Number(listing.siteId) === defaultSiteId);
  }, [isHqListings, siteListings, orgListings, defaultSiteId]);
  const loading = isHqListings ? isFetchingOrg : isFetchingSite;

  const loadListings = useCallback(
    async (force = false) => {
      if (isHqListings) {
        const hqId = await ensureDefaultHqSite();
        await fetchOrgListings(force);
        if (hqId == null) {
          await fetchOrgListings(true);
        }
        return;
      }
      await fetchSiteListings(force);
    },
    [isHqListings, ensureDefaultHqSite, fetchOrgListings, fetchSiteListings],
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [selectedItems, setSelectedItems] = useState<any[]>([]);
  const [selectedListingStatus, setSelectedListingStatus] = useState<ListingStatus>('ACTIVE');
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [listingFilter, setListingFilter] = useState<ListingFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [refreshing, setRefreshing] = useState(false);
  const { submitting, withLock } = useSubmitLock();
  const [today, setToday] = useState<ConnectionToday[]>([]);
  const [releaseTarget, setReleaseTarget] = useState<ConnectionToday | null>(null);
  const [releaseChooser, setReleaseChooser] = useState<ConnectionToday | null>(null);
  const [offerTarget, setOfferTarget] = useState<{
    from: ConnectionToday;
    to: ConnectionToday;
  } | null>(null);

  const reservedDayFor = (listing: any) => matchReservedDay(listing, today);

  const loadToday = useCallback(async () => {
    try {
      const { siteListings: latestSite, orgListings: latestOrg } = useListingsStore.getState();
      const sites = useSitesStore.getState().sites;
      const fromSites = (sites ?? [])
        .map((site: any) => Number(site?.id))
        .filter((id: number) => Number.isFinite(id) && id > 0 && !isVirtualHqSiteId(id));
      const fromListings = [...latestSite, ...latestOrg]
        .map((listing) => Number(listing?.siteId))
        .filter((id) => Number.isFinite(id) && id > 0 && !isVirtualHqSiteId(id));
      const fallback = await resolveListingSiteId(authUser);
      const ids = [...new Set([...fromSites, ...fromListings, fallback].filter(
        (id): id is number => Number.isFinite(id) && (id as number) > 0,
      ))];
      if (!ids.length) {
        setToday([]);
        return [];
      }
      const rows = (
        await Promise.all(
          ids.map((id) => connectionsService.listTodayForSite(id).catch(() => [])),
        )
      ).flat();
      setToday(rows);
      return rows;
    } catch {
      setToday([]);
      return [];
    }
  }, [authUser]);

  const hydrateReservedListings = useCallback(async (todayRows: ConnectionToday[]) => {
    const source = isHqListings
      ? useListingsStore.getState().orgListings
      : useListingsStore.getState().siteListings;
    const actives = source.filter((listing) => isListingActive(listing));
    const missing = actives.filter(
      (listing) => !isReservedListing(listing) && !matchReservedDay(listing, todayRows),
    );
    if (!missing.length) return;

    const details = await Promise.all(
      missing.map((listing) =>
        fetchListingDetail(Number(listing.id), { refresh: true }).catch(() => null),
      ),
    );
    const reservedDetails = details.filter((detail) => isReservedListing(detail));
    if (!reservedDetails.length) return;

    const extraDays = (
      await Promise.all(
        reservedDetails.map((detail) =>
          connectionsService
            .findReservedDayForListing({
              id: Number(detail?.id),
              siteId: Number(detail?.siteId),
              connectionId: detail?.connectionId,
            })
            .catch(() => null),
        ),
      )
    ).filter((row): row is ConnectionToday => Boolean(row?.dayId));

    if (extraDays.length) {
      setToday((current) => {
        const next = [...current];
        for (const row of extraDays) {
          if (!next.some((existing) => existing.dayId === row.dayId)) next.push(row);
        }
        return next;
      });
    }

    useListingsStore.setState((state) => {
      const stamp = (listing: (typeof state.siteListings)[number]) => {
        const detail = reservedDetails.find((entry) => Number(entry?.id) === Number(listing.id));
        if (!detail) return listing;
        return {
          ...listing,
          exclusiveToOrgId: detail.exclusiveToOrgId ?? listing.exclusiveToOrgId,
          connectionId: detail.connectionId ?? listing.connectionId,
          releasedAt: detail.releasedAt ?? listing.releasedAt,
          reserved: true,
        };
      };
      return {
        siteListings: state.siteListings.map(stamp),
        orgListings: state.orgListings.map(stamp),
      };
    });
  }, [isHqListings]);

  useFocusEffect(
    useCallback(() => {
      if (!authUser?.accessToken) return;
      void (async () => {
        try {
          await loadListings(true);
        } catch (e) {
          if (!isGloballyHandledBillingError(e)) {
            showErrorAlert(e, 'Could not load listings', 'Could not load listings');
          }
        }
        const todayRows = await loadToday();
        await hydrateReservedListings(todayRows);
      })();
    }, [authUser?.accessToken, hydrateReservedListings, loadListings, loadToday]),
  );

  const startRelease = (row: ConnectionToday) => {
    const others = otherOpenConnections(today, row.connectionId);
    if (others.length) {
      setReleaseChooser(row);
      return;
    }
    setReleaseTarget(row);
  };

  const startReleaseForListing = (listing: any) => {
    const matched = reservedDayFor(listing);
    if (matched?.dayId) {
      startRelease(matched);
      return;
    }
    void withLock(async () => {
      try {
        const found = await connectionsService.findReservedDayForListing({
          id: Number(listing.id),
          siteId: Number(listing.siteId),
          connectionId: listing.connectionId,
        });
        if (!found?.dayId) {
          showErrorAlert('This reserved listing is not ready to release yet.');
          return;
        }
        setToday((current) => {
          if (current.some((row) => row.dayId === found.dayId)) return current;
          return [...current, found];
        });
        startRelease(found);
      } catch (error) {
        showErrorAlert(error, 'Could not release listing');
      }
    });
  };

  const confirmRelease = (window: ReleaseWindowChoice) => {
    const row = releaseTarget;
    if (!row?.dayId) return;
    void withLock(async () => {
      try {
        const result = await connectionsService.releaseToNetwork(row.dayId!, {
          listingId: row.listingId,
          pickupFromTime: window?.pickupFromTime,
          pickupByTime: window?.pickupByTime,
          bestBefore: window?.bestBefore,
        });
        setReleaseTarget(null);
        useListingsStore.getState().invalidateSite();
        showSuccessAlert(result.message || 'Released to nearby charities.');
        await loadListings(true);
        const todayRows = await loadToday();
        await hydrateReservedListings(todayRows);
      } catch (error) {
        showErrorAlert(error, 'Could not release listing');
      }
    });
  };

  const confirmOffer = () => {
    if (!offerTarget?.from.dayId) return;
    const { from, to } = offerTarget;
    void withLock(async () => {
      try {
        const result = await connectionsService.reassignToConnection(from.dayId!, to.connectionId);
        setOfferTarget(null);
        useListingsStore.getState().invalidateSite();
        showSuccessAlert(result.message || `Reserved for ${to.charityName || 'that charity'}.`);
        await loadListings(true);
        const todayRows = await loadToday();
        await hydrateReservedListings(todayRows);
      } catch (error) {
        showErrorAlert(error, 'Could not move this listing');
      }
    });
  };

  const onRefresh = useCallback(async () => {
    if (!authUser?.accessToken) return;
    setRefreshing(true);
    try {
      await loadListings(true);
      const todayRows = await loadToday();
      await hydrateReservedListings(todayRows);
    } catch (e) {
      if (!isGloballyHandledBillingError(e)) {
        showErrorAlert(e, 'Could not load listings', 'Could not load listings');
      }
    } finally {
      setRefreshing(false);
    }
  }, [authUser?.accessToken, hydrateReservedListings, loadListings, loadToday]);

  const peopleCount = useMemo(
    () => listings.filter((l) => isPeopleListing(l)).length,
    [listings],
  );
  const animalCount = useMemo(
    () => listings.filter((l) => isAnimalListing(l)).length,
    [listings],
  );
  const activeCount = useMemo(
    () => listings.filter((l) => isListingActive(l)).length,
    [listings],
  );

  const filteredListings = useMemo(() => {
    let result = listings.filter((listing) => listing?.consolidatedRole !== 'MASTER');
    if (listingFilter === 'people') result = result.filter((l) => isPeopleListing(l));
    else if (listingFilter === 'animals') result = result.filter((l) => isAnimalListing(l));
    result = result.filter((listing) => matchesStatusFilter(listing, statusFilter));
    if (statusFilter === 'all') {
      return [...result].sort((a, b) => {
        const orderDiff =
          LISTING_STATUS_PRIORITY[resolveListingStatus(a)] -
          LISTING_STATUS_PRIORITY[resolveListingStatus(b)];
        if (orderDiff !== 0) return orderDiff;
        return compareListingsByNewest(a, b);
      });
    }
    return [...result].sort(compareListingsByNewest);
  }, [listings, listingFilter, statusFilter]);

  /** Tablet: Active/Partial = full-width row; everything else stays 2-up. */
  const { fullWidthListings, gridListings } = useMemo(() => {
    if (!r.isTablet) {
      return { fullWidthListings: filteredListings, gridListings: [] as typeof filteredListings };
    }
    const fullWidth: typeof filteredListings = [];
    const grid: typeof filteredListings = [];
    for (const item of filteredListings) {
      if (isListingActive(item)) fullWidth.push(item);
      else grid.push(item);
    }
    return { fullWidthListings: fullWidth, gridListings: grid };
  }, [filteredListings, r.isTablet]);

  const handleCancelListing = (id: number) => {
    if (cancellingId !== null) return;
    showConfirmAlert({
      title: 'Cancel Listing',
      message: 'Are you sure you want to cancel this listing? This cannot be undone.',
      confirmLabel: 'Yes, Cancel',
      cancelLabel: 'No',
      destructive: true,
      onConfirm: async () => {
        if (cancellingId !== null) return;
        setCancellingId(id);
        try {
          await storeCancelListing(id);
        } catch (error: unknown) {
          showErrorAlert(error, 'Could not cancel listing', 'Failed to cancel listing');
        } finally {
          setCancellingId(null);
        }
      },
    });
  };

  const openItemsModal = async (listing: any) => {
    const status = resolveListingStatus(listing);
    setSelectedItems(listing.foodItems || []);
    setSelectedListingStatus(status);
    setModalVisible(true);
    if (status !== 'PARTIAL') return;
    setModalLoading(true);
    try {
      const detail = await fetchListingDetail(listing.id, { refresh: true });
      setSelectedItems(detail.foodItems || []);
      setSelectedListingStatus(resolveListingStatus(detail));
    } catch {
      // Keep the listing snapshot already shown.
    } finally {
      setModalLoading(false);
    }
  };

  const renderAudienceChip = (
    key: ListingFilter,
    label: string,
    count: number,
    icon?: any,
    accent?: string,
  ) => {
    const active = listingFilter === key;
    return (
      <Pressable
        key={key}
        onPress={() => setListingFilter(key)}
        style={[
          styles.audienceChip,
          adaptive.audienceChip,
          active
            ? [styles.audienceChipActive, accent ? { borderColor: accent } : {}]
            : styles.audienceChipInactive,
        ]}
      >
        {icon && (
          <Image
            source={icon}
            style={[styles.audienceChipIcon, adaptive.audienceChipIcon]}
            resizeMode="contain"
          />
        )}
        <AppText
          variant="bodyBold"
          numberOfLines={1}
          style={[
            styles.audienceChipText,
            adaptive.audienceChipText,
            active ? { color: accent || palette.midgray } : { color: palette.stone },
          ]}
        >
          {label}{count > 0 ? ` (${count})` : ''}
        </AppText>
      </Pressable>
    );
  };

  const renderStatusChip = (key: StatusFilter, label: string) => {
    const active = statusFilter === key;
    const accentMap: Record<StatusFilter, string> = {
      active: palette.kale,
      all: palette.midgray,
      claimed: CLAIMED_ACCENT,
      expired: palette.warning,
      collected: palette.eggplant,
      cancelled: palette.danger,
    };
    const accent = accentMap[key] ?? palette.midgray;
    return (
      <Pressable
        key={key}
        onPress={() => setStatusFilter(key)}
        style={[
          styles.statusChip,
          adaptive.statusChip,
          active
            ? { backgroundColor: accent, borderColor: accent }
            : styles.statusChipInactive,
        ]}
      >
        <AppText
          variant="bodyBold"
          style={[
            styles.statusChipText,
            adaptive.statusChipText,
            { color: active ? palette.white : palette.stone },
          ]}
        >
          {label}
        </AppText>
      </Pressable>
    );
  };

  const renderMetaBox = (
    isAnimal: boolean,
    icon: any,
    label: string,
    content: React.ReactNode,
    layout: MetaBoxLayout = 'half',
  ) => {
    const iconBg = isAnimal ? '#FFE8CC' : '#D8EBDF';
    return (
      <View style={[styles.metaBox, adaptive.metaBox, layout === 'centered' ? styles.metaBoxFull : styles.metaBoxHalf]}>
        <View style={[styles.metaIconWrap, { backgroundColor: iconBg }]}>
          <Image source={icon} style={styles.metaIconImage} resizeMode="contain" />
        </View>
        <View style={styles.metaItemContent}>
          <AppText
            variant="bodyBold"
            style={[styles.metaLabelText, adaptive.metaLabelText]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {label}
          </AppText>
          {content}
        </View>
      </View>
    );
  };

  const renderListingCard = (item: any) => {
    const theme = getListingTheme(item);
    const isAnimal = getListingAudience(item) === 'animal';
    const collected = isListingCollected(item);
    const claimed = isListingClaimed(item);
    const expired = isListingExpired(item);
    const active = isListingActive(item);
    const partial = isListingPartial(item);
    const statusLabel = getListingStatusLabel(item);
    const reservedRow = reservedDayFor(item);
    const reserved = isReservedListing(item) || Boolean(reservedRow);
    const contribution = item?.consolidatedRole === 'CONTRIBUTION';
    const contributionMeta = item?.consolidated;

    const statusConfig = expired
      ? { bg: '#FFF1D6', color: palette.warning }
      : collected
      ? { bg: '#EEF7F2', color: palette.kale }
      : claimed
      ? { bg: '#E8F1FB', color: '#2F6FED' }
      : partial
      ? { bg: '#FFF8E1', color: '#B8860B' }
      : { bg: theme.statusBg, color: theme.accent };

    const viewBtnBg = isAnimal ? palette.orange : palette.kale;
    const dateLabel = collected
      ? 'Collected on'
      : claimed
        ? 'Claimed on'
        : expired
          ? 'Expired on'
          : contribution
            ? 'Drop-off date'
            : 'Pickup dates';
    const dateValue = collected
      ? formatCollectedOn(item)
      : claimed
        ? formatClaimedOn(item)
        : expired
          ? formatExpiredOn(item)
          : contribution && contributionMeta?.handoverEndAt
            ? formatDateInZone(contributionMeta.handoverEndAt, contributionMeta.timezone)
            : formatPickupDateRange(item.pickupFromTime, item.pickupByTime);

    return (
      <View key={item.id} style={[styles.listingCard, adaptive.listingCard, { borderColor: theme.border }]}>

        {/* Card header strip */}
        <Pressable
          disabled={!contribution}
          onPress={() => navigation.navigate('ContributionDetail', {
            listingId: Number(item.id),
            contributionId: contributionMeta?.contributionId,
          })}
          style={[styles.cardHeader, adaptive.cardHeader, { backgroundColor: theme.bannerBg }]}
        >
          <View style={[styles.statusBadge, { backgroundColor: statusConfig.bg }]}>
            <AppText
              variant="caption"
              style={[styles.statusBadgeText, adaptive.statusBadgeText, { color: statusConfig.color }]}
            >
              {contribution
                ? `Shared collection${contributionMeta?.pointName ? ` · ${contributionMeta.pointName}` : ''}`
                : statusLabel}
            </AppText>
          </View>
          {contribution ? (
            <CollectionStatusBadge status={contributionMeta?.status} kind="contribution" method={contributionMeta?.method} />
          ) : null}
          <View style={styles.categoryBadge}>
            <Image source={theme.categoryIcon} style={styles.categoryIcon} resizeMode="contain" />
            <AppText
              variant="caption"
              style={[styles.categoryLabel, adaptive.categoryLabel, { color: theme.accent }]}
            >
              {theme.categoryLabel}
            </AppText>
          </View>
        </Pressable>

        <View style={[styles.cardBody, adaptive.cardBody]}>
          {/* Notification / status message */}
          {active && !contribution && (
            <View style={styles.notificationRow}>
              <Ionicons
                name={reserved ? 'people-outline' : 'location'}
                size={normalize(13)}
                color={theme.accent}
              />
              <AppText variant="caption" style={[styles.notificationText, { color: theme.accent }]}>
                {reserved
                  ? `Reserved for ${reservedRow?.charityName || 'preferred charity'} — they can claim first`
                  : theme.notification}
              </AppText>
            </View>
          )}

          {claimed && (
            <View style={styles.notificationRow}>
              <Ionicons name="time-outline" size={normalize(13)} color={CLAIMED_ACCENT} />
              <AppText variant="caption" style={[styles.notificationText, { color: CLAIMED_ACCENT }]}>
                Claimed — awaiting collection
              </AppText>
            </View>
          )}

          {/* Partial claim notice */}
          {partial && (
            <Pressable style={styles.partialNotice} onPress={() => openItemsModal(item)}>
              <Ionicons name="information-circle-outline" size={normalize(15)} color="#B8860B" />
              <AppText variant="caption" style={styles.partialNoticeText}>
                Partially claimed — {formatKg(getClaimedKg(item))} kg taken,{' '}
                {formatKg(getRemainingKg(item))} kg remaining
              </AppText>
              <Ionicons name="chevron-forward" size={normalize(14)} color="#B8860B" />
            </Pressable>
          )}

          {/* Meta grid */}
          <View style={styles.metaSection}>
            <View style={styles.metaTopRow}>
              {renderMetaBox(
                isAnimal,
                META_ICONS.items,
                'Items',
                <Pressable
                  style={[styles.viewDetailsBtn, adaptive.viewDetailsBtn, { backgroundColor: viewBtnBg }]}
                  onPress={() => openItemsModal(item)}
                >
                  <AppText
                    variant="caption"
                    style={[styles.viewDetailsBtnText, adaptive.viewDetailsBtnText]}
                  >
                    {partial ? 'Breakdown' : 'View all'}
                  </AppText>
                </Pressable>,
              )}

              {renderMetaBox(
                isAnimal,
                META_ICONS.calendar,
                dateLabel,
                <AppText
                  variant="caption"
                  style={[styles.metaValueText, adaptive.metaValueText]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {dateValue}
                </AppText>,
              )}
            </View>

            {renderMetaBox(
              isAnimal,
              collected ? META_ICONS.impact : META_ICONS.time,
              collected ? 'Impact' : contribution ? contributionTimeLabel(contributionMeta?.method) : 'Pickup time',
              <AppText
                variant="caption"
                style={[styles.metaValueText, adaptive.metaValueText]}
                numberOfLines={2}
                ellipsizeMode="tail"
              >
                {collected
                  ? getImpactText(item)
                  : contribution
                    ? contributionWindow(contributionMeta)
                    : formatPickupTime(item.pickupFromTime, item.pickupByTime)}
              </AppText>,
              'centered',
            )}
          </View>

          {active && contribution ? (
            <View style={styles.notificationRow}>
              <Ionicons name="cube-outline" size={normalize(13)} color={theme.accent} />
              <AppText variant="caption" style={[styles.notificationText, { color: theme.accent }]}>
                Shared collection · {contributionMeta?.pointName || 'Collection point'}
              </AppText>
            </View>
          ) : null}

          {/* Instructions */}
          {active && !contribution && (
            <View style={[styles.instructionsBanner, { backgroundColor: theme.bannerBg, borderColor: theme.border }]}>
              <Ionicons name="information-circle-outline" size={normalize(13)} color={theme.accent} />
              <AppText variant="caption" style={[styles.instructionsText, { color: theme.accent }]}>
                {buildInstructions(item)}
              </AppText>
            </View>
          )}

          {/* Action buttons */}
          {contribution ? (
            <View style={{ gap: 8 }}>
              <Pressable onPress={() => navigation.navigate('ContributionDetail', { listingId: Number(item.id), contributionId: contributionMeta?.contributionId })}>
                <AppText variant="caption" color={palette.kale}>
                  {canEditContribution(contributionMeta?.status) ? 'Edit' : 'View'}
                </AppText>
              </Pressable>
              {contributionMeta?.status === 'SUBMITTED' && contributionMeta?.contributionId ? (
                <HandoverButton
                  contributionId={Number(contributionMeta.contributionId)}
                  method={contributionMeta.method}
                  timezone={contributionMeta.timezone}
                  onDone={() => { void loadListings(true); }}
                />
              ) : null}
              {canWithdrawContribution(contributionMeta?.status) ? (
                <Pressable
                  onPress={() => {
                    const id = Number(contributionMeta?.contributionId);
                    if (!id) return;
                    showConfirmAlert({
                      title: 'Withdraw this food?',
                      message: 'It will be removed from this collection.',
                      confirmLabel: 'Withdraw',
                      destructive: true,
                      onConfirm: async () => {
                        try {
                          await consolidatedService.withdrawContribution(id);
                          showSuccessAlert('Withdrawn.', 'Updated');
                          await loadListings(true);
                        } catch (error) {
                          showErrorAlert(error, 'Could not withdraw');
                        }
                      },
                    });
                  }}
                >
                  <AppText variant="bodyBold" color={palette.danger}>Withdraw</AppText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {active && reserved && !contribution ? (
            <Pressable
              style={[styles.releaseBtn, submitting && { opacity: 0.6 }]}
              disabled={submitting}
              onPress={() => startReleaseForListing(item)}
            >
              <AppText variant="bodyBold" color={palette.white}>
                Release
              </AppText>
            </Pressable>
          ) : null}
          {active && !contribution && (
            <View style={styles.actionRow}>
              <Pressable
                style={[
                  styles.actionBtn,
                  styles.actionBtnOutlined,
                  { borderColor: theme.accent },
                ]}
                onPress={() => navigation.navigate('EditListing', { listingId: Number(item.id) })}
              >
                <Ionicons name="create-outline" size={normalize(15)} color={theme.accent} />
                <AppText variant="bodyBold" style={[styles.actionBtnText, { color: theme.accent }]}>
                  Edit
                </AppText>
              </Pressable>

              <Pressable
                style={[
                  styles.actionBtn,
                  styles.actionBtnOutlined,
                  styles.cancelBtnOutlined,
                  cancellingId !== null && { opacity: 0.6 },
                ]}
                disabled={cancellingId !== null}
                onPress={() => handleCancelListing(item.id)}
              >
                <Ionicons name="close-circle-outline" size={normalize(15)} color={palette.danger} />
                <AppText variant="bodyBold" style={[styles.actionBtnText, styles.cancelBtnText]}>
                  {cancellingId === item.id ? 'Cancelling…' : 'Cancel'}
                </AppText>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderSkeleton = () => (
    <View style={styles.skeletonWrap}>
      <Skeleton width="100%" height={hp(20)} borderRadius={0} />
      <View style={styles.skeletonContent}>
        <Skeleton width={wp(55)} height={normalize(18)} borderRadius={normalize(6)} />
        <Skeleton width="100%" height={normalize(56)} borderRadius={normalize(16)} />
        <Skeleton width="100%" height={normalize(52)} borderRadius={normalize(16)} />
        <Skeleton width={wp(40)} height={normalize(18)} borderRadius={normalize(6)} />
        <View style={styles.skeletonChipRow}>
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} width={wp(26)} height={normalize(34)} borderRadius={normalize(20)} />
          ))}
        </View>
        <View style={styles.skeletonChipRow}>
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width={wp(18)} height={normalize(32)} borderRadius={normalize(20)} />
          ))}
        </View>
        {[1, 2].map((i) => (
          <View key={i} style={styles.skeletonCard}>
            <Skeleton width="100%" height={normalize(40)} borderRadius={0} />
            <View style={{ padding: wp(4), gap: hp(1.2) }}>
              <Skeleton width="70%" height={normalize(14)} />
              <View style={styles.skeletonMetaRow}>
                <Skeleton width="48%" height={normalize(56)} borderRadius={normalize(10)} />
                <Skeleton width="48%" height={normalize(56)} borderRadius={normalize(10)} />
              </View>
              <Skeleton width="100%" height={normalize(56)} borderRadius={normalize(10)} />
              <Skeleton width="100%" height={normalize(32)} borderRadius={normalize(10)} />
              <View style={styles.skeletonMetaRow}>
                <Skeleton width="48%" height={normalize(40)} borderRadius={normalize(12)} />
                <Skeleton width="48%" height={normalize(40)} borderRadius={normalize(12)} />
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <Screen scrollable={false} backgroundColor={palette.creme} transparentTop>
      <StatusBar style="light" translucent backgroundColor="transparent" />
      <ScrollView
        contentContainerStyle={[
          styles.container,
          adaptive.scrollContent,
          { paddingBottom: bottomPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[palette.primary]}
            tintColor={palette.primary}
          />
        }
      >
        {loading && !refreshing && listings.length === 0 && !currentProfile.organization ? (
          renderSkeleton()
        ) : (
          <>
            <HeroHeader
              source={require('../../../assets/placeholder/kale-header.png')}
              height={adaptive.heroHeight}
              style={adaptive.heroBleed}
            >
              <View style={[styles.heroContent, adaptive.heroContent]}>
                <View style={styles.heroTopRow}>
                  <View style={styles.heroTextBlock}>
                    <AppText
                      variant="caption"
                      style={[styles.heroEyebrow, adaptive.heroEyebrow]}
                      numberOfLines={1}
                    >
                      {currentProfile.organization || 'Your business'}
                    </AppText>
                    <AppText
                      variant="h6"
                      style={[styles.heroTitle, adaptive.heroTitle]}
                      numberOfLines={1}
                    >
                      Your listings
                    </AppText>
                    <AppText
                      variant="bodySmall"
                      style={[styles.heroSubtitle, adaptive.heroSubtitle]}
                      numberOfLines={2}
                    >
                      Track surplus food, pickups, and your impact
                    </AppText>
                  </View>

                  <View style={[styles.heroIconCircle, adaptive.heroIconCircle]}>
                    <Image
                      source={META_ICONS.items}
                      style={[styles.heroIconImage, adaptive.heroIconImage]}
                      resizeMode="contain"
                    />
                  </View>
                </View>

                {!!currentProfile.address && (
                  <View style={styles.heroLocationRow}>
                    <Ionicons name="location-outline" size={normalize(14)} color={palette.white} />
                    <AppText
                      variant="caption"
                      style={[styles.heroLocationText, adaptive.heroLocationText]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {currentProfile.address}
                    </AppText>
                  </View>
                )}

                <View style={[styles.heroStatsPill, adaptive.heroStatsPill]}>
                  <Ionicons name="layers-outline" size={normalize(14)} color={palette.white} />
                    <AppText
                      variant="caption"
                      style={[styles.heroStatsText, adaptive.heroStatsText]}
                      numberOfLines={1}
                    >
                      {activeCount} active · {listings.length} total
                    </AppText>
                </View>
              </View>
            </HeroHeader>

            <View style={[styles.mainContent, adaptive.mainContent]}>
              {r.isTablet ? (
                <View style={adaptive.actionsRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.createBtn,
                        adaptive.createBtn,
                        pressed && styles.pressed,
                      ]}
                      onPress={goToCreateListing}
                    >
                      <View style={styles.createBtnLeft}>
                        <View style={[styles.createBtnIconWrap, adaptive.createBtnIconWrap]}>
                          <Ionicons name="add" size={18} color={palette.white} />
                        </View>
                        <AppText
                          variant="bodyBold"
                          style={[styles.createBtnText, adaptive.createBtnText]}
                          numberOfLines={1}
                        >
                          Create new listing
                        </AppText>
                      </View>
                      <Ionicons name="arrow-forward" size={16} color={palette.white} />
                    </Pressable>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.historyBtn,
                        adaptive.historyBtn,
                        pressed && styles.pressed,
                      ]}
                      onPress={() => navigation.navigate('CollectionHistory')}
                    >
                      <View style={styles.historyBtnLeft}>
                        <Ionicons name="time-outline" size={16} color={palette.eggplant} />
                        <AppText
                          variant="bodyBold"
                          style={[styles.historyBtnText, adaptive.historyBtnText]}
                          numberOfLines={1}
                        >
                          Collection history
                        </AppText>
                      </View>
                      <Ionicons name="chevron-forward" size={14} color={palette.eggplant} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <>
                  <Pressable
                    style={({ pressed }) => [
                      styles.createBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={goToCreateListing}
                  >
                    <View style={styles.createBtnLeft}>
                      <View style={styles.createBtnIconWrap}>
                        <Ionicons name="add" size={18} color={palette.white} />
                      </View>
                      <AppText
                        variant="bodyBold"
                        style={styles.createBtnText}
                        numberOfLines={1}
                      >
                        Create new listing
                      </AppText>
                    </View>
                    <Ionicons name="arrow-forward" size={16} color={palette.white} />
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [
                      styles.historyBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => navigation.navigate('CollectionHistory')}
                  >
                    <View style={styles.historyBtnLeft}>
                      <Ionicons name="time-outline" size={16} color={palette.eggplant} />
                      <AppText
                        variant="bodyBold"
                        style={styles.historyBtnText}
                        numberOfLines={1}
                      >
                        Collection history
                      </AppText>
                    </View>
                    <Ionicons name="chevron-forward" size={14} color={palette.eggplant} />
                  </Pressable>
                </>
              )}

              {/* Listings section */}
              <View style={styles.section}>
                {/* Audience filter */}
                <View style={styles.filterRow}>
                  {renderAudienceChip('all', 'All', listings.length)}
                  {renderAudienceChip('people', 'People', peopleCount, PEOPLE_THEME.categoryIcon, palette.kale)}
                  {renderAudienceChip('animals', 'Animals', animalCount, ANIMAL_THEME.categoryIcon, palette.orange)}
                </View>

                {/* Status filter */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.statusFilterRow}
                >
                  {STATUS_FILTER_OPTIONS.map((o) => renderStatusChip(o.key, o.label))}
                </ScrollView>

                {/* Listings */}
                {filteredListings.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <Ionicons
                      name="file-tray-outline"
                      size={r.isTablet ? adaptive.emptyIconSize : normalize(36)}
                      color={palette.strokecream}
                    />
                    <AppText
                      variant="bodySmall"
                      color={palette.stone}
                      style={[styles.emptyText, adaptive.emptyText]}
                    >
                      No listings match this filter
                    </AppText>
                    <Pressable onPress={() => { setListingFilter('all'); setStatusFilter('all'); }}>
                      <AppText
                        variant="bodyBold"
                        color={palette.kale}
                        style={[styles.emptyReset, adaptive.emptyReset]}
                      >
                        Clear filters
                      </AppText>
                    </Pressable>
                  </View>
                ) : r.isTablet ? (
                  <View style={styles.listingsGap}>
                    {fullWidthListings.map((item) => (
                      <View key={item.id}>{renderListingCard(item)}</View>
                    ))}
                    {gridListings.length > 0 ? (
                      <View style={[styles.listingsGap, adaptive.cardGrid]}>
                        {gridListings.map((item) => (
                          <View key={item.id} style={adaptive.cardGridItem}>
                            {renderListingCard(item)}
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.listingsGap}>
                    {filteredListings.map(renderListingCard)}
                  </View>
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {/* Items modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setModalVisible(false)} />
          <View style={styles.modalCard}>
            <View style={styles.modalHandle} />
            <View style={styles.modalTopBar}>
              <AppText variant="h6" style={styles.modalTitle}>
                {selectedListingStatus === 'PARTIAL' ? 'Claim breakdown' : 'Listed food'}
              </AppText>
              <Pressable style={styles.closeIconBtn} onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={normalize(18)} color={palette.black} />
              </Pressable>
            </View>

            {selectedListingStatus === 'PARTIAL' && (
              <AppText variant="caption" style={styles.modalSubtitle}>
                How much has been claimed and what is still available per item.
              </AppText>
            )}

            {modalLoading ? (
              <View style={styles.modalLoadingWrap}>
                <AppText variant="caption" color={palette.stone} style={styles.modalLoadingText}>Loading latest quantities…</AppText>
              </View>
            ) : (
              <>
                <View style={styles.modalHeaderRow}>
                  <AppText variant="bodyBold" style={styles.modalColName}>Item</AppText>
                  {selectedListingStatus === 'PARTIAL' ? (
                    <>
                      <AppText variant="bodyBold" style={styles.modalCol}>Claimed</AppText>
                      <AppText variant="bodyBold" style={styles.modalCol}>Remaining</AppText>
                    </>
                  ) : (
                    <AppText variant="bodyBold" style={styles.modalCol}>Quantity</AppText>
                  )}
                </View>

                {selectedItems?.length ? (
                  selectedItems.map((foodItem, idx) => {
                    const totalQty = Number(foodItem.totalQtyKg || 0);
                    const remainingQty = Number(foodItem.remainingQtyKg ?? totalQty);
                    const claimedQty = Math.max(0, totalQty - remainingQty);
                    return (
                      <View key={`${foodItem.name || foodItem.category}-${idx}`} style={styles.modalItemRow}>
                        <AppText variant="bodyBold" style={styles.modalColName}>
                          {foodItem.name || foodItem.category}
                        </AppText>
                        {selectedListingStatus === 'PARTIAL' ? (
                          <>
                            <AppText variant="bodySmall" style={[styles.modalCol, styles.modalClaimedText]}>
                              {formatKg(claimedQty)} kg
                            </AppText>
                            <AppText variant="bodySmall" style={[styles.modalCol, styles.modalRemainingText]}>
                              {formatKg(remainingQty)} kg
                            </AppText>
                          </>
                        ) : (
                          <AppText variant="bodySmall" style={styles.modalCol}>
                            {formatKg(totalQty)} kg
                          </AppText>
                        )}
                      </View>
                    );
                  })
                ) : (
                  <View style={styles.modalEmptyWrap}>
                    <AppText variant="caption" color={palette.stone} style={styles.modalEmptyText}>No items available</AppText>
                  </View>
                )}

                <View style={styles.modalDivider} />
                <View style={styles.modalTotals}>
                  {selectedListingStatus === 'PARTIAL' ? (
                    <>
                      <View style={styles.modalTotalRow}>
                        <AppText variant="bodyBold" color={palette.stone}>Total claimed</AppText>
                        <AppText variant="bodyBold" style={styles.modalClaimedText}>
                          {formatKg(
                            selectedItems.reduce(
                              (sum, fi) =>
                                sum + Math.max(0, Number(fi.totalQtyKg || 0) - Number(fi.remainingQtyKg ?? fi.totalQtyKg ?? 0)),
                              0,
                            ),
                          )} kg
                        </AppText>
                      </View>
                      <View style={styles.modalTotalRow}>
                        <AppText variant="bodyBold" color={palette.stone}>Total remaining</AppText>
                        <AppText variant="bodyBold" style={styles.modalRemainingText}>
                          {formatKg(
                            selectedItems.reduce(
                              (sum, fi) => sum + Number(fi.remainingQtyKg ?? fi.totalQtyKg ?? 0),
                              0,
                            ),
                          )} kg
                        </AppText>
                      </View>
                    </>
                  ) : (
                    <View style={styles.modalTotalRow}>
                      <AppText variant="bodyBold" color={palette.stone}>Total quantity</AppText>
                      <AppText variant="bodyBold">
                        {formatKg(selectedItems.reduce((sum, fi) => sum + Number(fi.totalQtyKg || 0), 0))} kg
                      </AppText>
                    </View>
                  )}
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <ReleaseDestinationModal
        visible={Boolean(releaseChooser)}
        currentCharity={releaseChooser?.charityName}
        others={releaseChooser ? otherOpenConnections(today, releaseChooser.connectionId) : []}
        onClose={() => setReleaseChooser(null)}
        onOpenNetwork={() => {
          if (!releaseChooser) return;
          setReleaseTarget(releaseChooser);
          setReleaseChooser(null);
        }}
        onOfferTo={(other) => {
          if (!releaseChooser) return;
          setOfferTarget({ from: releaseChooser, to: other as ConnectionToday });
          setReleaseChooser(null);
        }}
      />
      <OfferToConnectionModal
        visible={Boolean(offerTarget)}
        fromCharity={offerTarget?.from.charityName}
        toCharity={offerTarget?.to.charityName}
        windowStartAt={offerTarget?.to.windowStartAt}
        windowEndAt={offerTarget?.to.windowEndAt}
        submitting={submitting}
        onClose={() => setOfferTarget(null)}
        onConfirm={confirmOffer}
      />
      <ReleaseToNetworkModal
        target={
          releaseTarget?.dayId
            ? {
                dayId: releaseTarget.dayId,
                listingId: releaseTarget.listingId,
                charityName: releaseTarget.charityName,
                windowStartAt: releaseTarget.windowStartAt,
                windowEndAt: releaseTarget.windowEndAt,
              }
            : null
        }
        submitting={submitting}
        onClose={() => setReleaseTarget(null)}
        onConfirm={confirmRelease}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    marginTop: -hp(2),
  },

  heroContent: {
    flex: 1,
    paddingHorizontal: wp(5),
    justifyContent: 'flex-end',
    paddingBottom: hp(3),
    gap: hp(1.2),
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: wp(3),
  },

  heroTextBlock: {
    flex: 1,
    gap: hp(0.3),
    minWidth: 0,
    paddingBottom: hp(0.2),
  },

  heroEyebrow: {
    color: 'rgba(255,255,255,0.85)',
    textTransform: 'none',
    letterSpacing: 0.3,
    fontSize: normalize(12),
  },

  heroTitle: {
    color: palette.white,
    textTransform: 'none',
    fontSize: normalize(26),
    lineHeight: normalize(34),
  },

  heroSubtitle: {
    color: 'rgba(255,255,255,0.9)',
    textTransform: 'none',
    fontSize: normalize(14),
    lineHeight: normalize(20),
  },

  heroLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
    maxWidth: '100%',
  },

  heroLocationText: {
    color: 'rgba(255,255,255,0.9)',
    flex: 1,
    minWidth: 0,
    textTransform: 'none',
    fontSize: normalize(12),
    lineHeight: normalize(17),
  },

  heroIconCircle: {
    width: normalize(52),
    height: normalize(52),
    borderRadius: normalize(26),
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.soft,
  },

  heroIconImage: {
    width: normalize(28),
    height: normalize(28),
  },

  heroStatsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: wp(1.5),
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingVertical: hp(0.6),
    paddingHorizontal: wp(3),
    borderRadius: normalize(20),
    maxWidth: '100%',
  },

  heroStatsText: {
    color: palette.white,
    flexShrink: 1,
    textTransform: 'none',
    fontSize: normalize(11),
    lineHeight: normalize(15),
  },

  mainContent: {
    paddingHorizontal: wp(5),
    paddingTop: hp(1.2),
    gap: hp(1.2),
    paddingBottom: hp(0.8),
    marginTop: -hp(1.5),
  },

  createBtn: {
    backgroundColor: palette.eggplant,
    borderRadius: normalize(14),
    height: 46,
    minHeight: 46,
    maxHeight: 46,
    marginTop: hp(1.2),
    paddingVertical: 0,
    paddingHorizontal: wp(4),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    ...elevation.flat,
  },

  createBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
    flex: 1,
    minWidth: 0,
  },

  createBtnIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  createBtnText: {
    color: palette.white,
    textTransform: 'none',
    fontSize: normalize(15),
    lineHeight: normalize(20),
    includeFontPadding: false,
  },

  historyBtn: {
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.strokecream,
    borderRadius: normalize(14),
    height: 46,
    minHeight: 46,
    maxHeight: 46,
    paddingVertical: 0,
    paddingHorizontal: wp(4),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...elevation.flat,
  },

  historyBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
    flex: 1,
    minWidth: 0,
  },

  historyBtnText: {
    color: palette.eggplant,
    textTransform: 'none',
    fontSize: normalize(15),
    lineHeight: normalize(20),
  },

  section: {
    gap: hp(1.1),
  },

  filterRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  audienceChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: wp(1.5),
    paddingVertical: 8,
    paddingHorizontal: wp(2),
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 38,
  },

  audienceChipActive: {
    backgroundColor: palette.white,
    ...elevation.flat,
  },

  audienceChipInactive: {
    backgroundColor: 'transparent',
    borderColor: palette.strokecream,
  },

  audienceChipIcon: {
    width: normalize(17),
    height: normalize(17),
  },

  audienceChipText: {
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
    flexShrink: 1,
  },

  statusFilterRow: {
    flexDirection: 'row',
    gap: wp(2),
    paddingVertical: hp(0.3),
  },

  statusChip: {
    paddingVertical: 7,
    paddingHorizontal: wp(4),
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 34,
    justifyContent: 'center',
  },

  statusChipInactive: {
    backgroundColor: palette.white,
    borderColor: palette.strokecream,
  },

  statusChipText: {
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
  },

  listingsGap: {
    gap: hp(1.2),
  },

  listingCard: {
    borderRadius: normalize(16),
    borderWidth: 1,
    backgroundColor: palette.white,
    overflow: 'hidden',
    ...elevation.flat,
  },

  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(3.5),
    paddingVertical: hp(0.9),
    gap: wp(2),
    minHeight: normalize(36),
  },

  statusBadge: {
    paddingHorizontal: wp(3),
    paddingVertical: hp(0.55),
    borderRadius: normalize(6),
  },

  statusBadgeText: {
    fontWeight: '700',
    textTransform: 'none',
    fontSize: normalize(13),
    lineHeight: normalize(18),
  },

  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
    backgroundColor: palette.white,
    paddingHorizontal: wp(2.5),
    paddingVertical: hp(0.55),
    borderRadius: normalize(8),
  },

  categoryIcon: {
    width: normalize(18),
    height: normalize(18),
  },

  categoryLabel: {
    fontSize: normalize(13),
    lineHeight: normalize(18),
    fontWeight: '600',
    textTransform: 'none',
  },

  cardBody: {
    paddingHorizontal: wp(3.5),
    paddingTop: hp(1),
    paddingBottom: hp(1.2),
    gap: hp(0.9),
  },

  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
  },

  notificationText: {
    fontSize: normalize(14),
    textTransform: 'none',
    flexShrink: 1,
  },

  partialNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2),
    paddingHorizontal: wp(3),
    paddingVertical: hp(1),
    backgroundColor: '#FFFBF0',
    borderWidth: 1,
    borderColor: '#EDDBA0',
    borderRadius: normalize(12),
  },

  partialNoticeText: {
    flex: 1,
    color: '#8A6D1D',
    lineHeight: normalize(20),
    textTransform: 'none',
    fontSize: normalize(13),
  },

  metaSection: {
    gap: hp(0.8),
  },

  metaTopRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  metaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8F8F8',
    borderRadius: normalize(10),
    paddingHorizontal: wp(2.2),
    paddingVertical: hp(0.9),
    gap: wp(2),
    minHeight: normalize(48),
  },

  metaBoxHalf: {
    flex: 1,
    minWidth: 0,
  },

  metaBoxFull: {
    width: '100%',
  },

  metaIconWrap: {
    width: normalize(28),
    height: normalize(28),
    borderRadius: normalize(14),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  metaIconImage: {
    width: normalize(18),
    height: normalize(18),
  },

  metaItemContent: {
    flex: 1,
    minWidth: 0,
    gap: hp(0.3),
  },

  metaLabelText: {
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
    color: palette.midgray,
  },

  metaValueText: {
    fontSize: normalize(14),
    textTransform: 'none',
    color: palette.black,
    lineHeight: normalize(20),
    flexShrink: 1,
  },

  viewDetailsBtn: {
    alignSelf: 'flex-start',
    borderRadius: normalize(20),
    paddingHorizontal: wp(3),
    paddingVertical: hp(0.55),
    minHeight: normalize(28),
    justifyContent: 'center',
  },

  viewDetailsBtnText: {
    color: palette.white,
    fontSize: normalize(13),
    lineHeight: normalize(18),
    fontWeight: '700',
    textTransform: 'none',
  },

  instructionsBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: wp(2),
    paddingHorizontal: wp(3),
    paddingVertical: hp(0.9),
    borderRadius: normalize(10),
    borderWidth: 1,
  },

  instructionsText: {
    flex: 1,
    fontSize: normalize(14),
    textTransform: 'none',
    lineHeight: normalize(19),
  },

  releaseBtn: {
    marginTop: hp(0.6),
    minHeight: normalize(42),
    borderRadius: normalize(12),
    backgroundColor: palette.kale,
    alignItems: 'center',
    justifyContent: 'center',
  },

  actionRow: {
    flexDirection: 'row',
    gap: wp(2.5),
    marginTop: hp(0.4),
  },

  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: wp(1.5),
    paddingVertical: hp(1.1),
    borderRadius: normalize(12),
  },

  actionBtnOutlined: {
    backgroundColor: palette.white,
    borderWidth: normalize(1.5),
  },

  cancelBtnOutlined: {
    borderColor: palette.danger,
  },

  actionBtnText: {
    textTransform: 'none',
    fontSize: normalize(15),
  },

  cancelBtnText: {
    color: palette.danger,
  },

  emptyWrap: {
    paddingVertical: hp(5),
    alignItems: 'center',
    gap: hp(1.2),
  },

  emptyText: {
    textAlign: 'center',
    textTransform: 'none',
    fontSize: normalize(13),
    lineHeight: normalize(18),
  },

  emptyReset: {
    textTransform: 'none',
    fontSize: normalize(13),
    marginTop: hp(0.4),
  },

  pressed: {
    opacity: 0.82,
  },

  // Skeleton
  skeletonWrap: {
    flex: 1,
  },

  skeletonContent: {
    paddingHorizontal: wp(5),
    paddingTop: hp(2),
    gap: hp(1.6),
  },

  skeletonChipRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  skeletonCard: {
    backgroundColor: palette.white,
    borderRadius: normalize(20),
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.strokecream,
  },

  skeletonMetaRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  // Modal
  modalWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },

  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },

  modalCard: {
    backgroundColor: palette.white,
    paddingHorizontal: wp(5),
    paddingTop: hp(1),
    paddingBottom: hp(4),
    borderTopLeftRadius: normalize(28),
    borderTopRightRadius: normalize(28),
    gap: hp(1.4),
  },

  modalHandle: {
    width: wp(10),
    height: normalize(4),
    borderRadius: normalize(2),
    backgroundColor: palette.strokecream,
    alignSelf: 'center',
    marginBottom: hp(0.5),
  },

  modalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  modalTitle: {
    textTransform: 'none',
    fontSize: normalize(20),
  },

  closeIconBtn: {
    width: normalize(34),
    height: normalize(34),
    borderRadius: normalize(17),
    backgroundColor: '#EBEBEB',
    justifyContent: 'center',
    alignItems: 'center',
  },

  modalSubtitle: {
    color: palette.stone,
    fontSize: normalize(14),
    lineHeight: normalize(20),
    textTransform: 'none',
    marginTop: -hp(0.5),
  },

  modalHeaderRow: {
    flexDirection: 'row',
    paddingBottom: hp(0.8),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.strokecream,
  },

  modalItemRow: {
    flexDirection: 'row',
    paddingVertical: hp(0.7),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },

  modalCol: {
    flex: 1,
    textAlign: 'center',
    textTransform: 'none',
    fontSize: normalize(14),
  },

  modalColName: {
    flex: 2,
    textTransform: 'none',
    fontSize: normalize(14),
  },

  modalClaimedText: {
    color: '#B8860B',
  },

  modalRemainingText: {
    color: palette.kale,
  },

  modalEmptyWrap: {
    paddingVertical: hp(2),
    alignItems: 'center',
  },

  modalLoadingWrap: {
    paddingVertical: hp(3),
    alignItems: 'center',
  },

  modalLoadingText: {
    fontSize: normalize(14),
    textTransform: 'none',
  },

  modalEmptyText: {
    fontSize: normalize(14),
    textTransform: 'none',
  },

  modalDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: palette.strokecream,
    marginVertical: hp(0.4),
  },

  modalTotals: {
    gap: hp(0.8),
  },

  modalTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: normalize(15),
  },
});

/**
 * A contribution's food goes to the collection point, not to a charity: its card
 * shows when to drop it off (or have it ready for staff), not the charity pickup.
 */
function contributionTimeLabel(method?: string | null): string {
  return method === 'INTERNAL_COLLECTION' ? 'Ready for collection' : 'Drop-off time';
}

function contributionWindow(meta?: { handoverStartAt?: string; handoverEndAt?: string; timezone?: string } | null): string {
  const start = meta?.handoverStartAt ? formatTimeInZone(meta.handoverStartAt, meta.timezone) : null;
  const end = meta?.handoverEndAt ? formatTimeInZone(meta.handoverEndAt, meta.timezone) : null;
  if (start && end) return `${start} - ${end}`;
  if (end) return `By ${end}`;
  return start ?? '—';
}
