import React, { useMemo, useEffect, useState, useCallback, useRef } from 'react';
import {
  FlatList,
  Image,
  View,
  Linking,
  RefreshControl,
  StyleSheet,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Screen } from '../../components/Screen';
import { HeroHeader } from '../../components/HeroHeader';
import { Skeleton } from '../../components/Skeleton';
import { LocationRequiredBanner } from '../../components/LocationRequiredBanner';
import { LocationSetupModal } from '../../components/LocationSetupModal';
import { DiscoverListingDetailModal } from '../../components/DiscoverListingDetailModal';
import { AssignDriverModal } from '@/components/AssignDriverModal';
import { connectionsService } from '@/services/connections.service';

import { useAppContext } from '../../store/AppContext';
import { useAuthStore } from '../../store/authStore';
import { useOrganizationLocation } from '../../hooks/useOrganizationLocation';
import { useCharityStore } from '../../store/charityStore';
import { showErrorAlert, showInfoAlert } from '@/utils/apiError';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { useBottomTabPadding } from '@/hooks/useBottomTabPadding';
import { useAvailableFoodFeed } from '@/hooks/useAvailableFoodFeed';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { mapDiscoverListing } from '../../services/foodListing.service';
import { driversService, type SiteDriver } from '@/services/drivers.service';
import { normalizeAuthProfile } from '@/utils/coordinates';

import { palette } from '../../theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';
import { formatPhoneForDisplay } from '@/data/countryCodes';

type DiscoverListing = ReturnType<typeof mapDiscoverListing>;
type HomeTab = 'list' | 'drivers';

type SiteDriverRow = SiteDriver & { siteId: number };

/** Site-scoped users should only ever resolve their assigned site — not every org location. */
function resolveCharitySiteIds(authUser: any, locations: any[]): number[] {
  const jwtSiteId = Number(authUser?.siteId);
  if (Number.isFinite(jwtSiteId) && jwtSiteId > 0) {
    return [jwtSiteId];
  }

  const profile = normalizeAuthProfile(authUser);
  const profileSites: any[] = Array.isArray(profile?.sites) ? profile.sites : [];
  const fromProfile: number[] = [];
  for (const site of profileSites) {
    const id = Number(site?.id);
    if (Number.isFinite(id) && id > 0) fromProfile.push(id);
  }

  // Single-site charity / site login: prefer the first assigned site only.
  if (fromProfile.length > 0) {
    return [fromProfile[0]];
  }

  const fromLocations: number[] = [];
  for (const location of locations ?? []) {
    const id = Number(location?.id);
    if (Number.isFinite(id) && id > 0) fromLocations.push(id);
  }

  return fromLocations.length > 0 ? [fromLocations[0]] : [];
}

function driverBelongsToSite(member: { locations?: any[] }, siteId: number): boolean {
  const locs = Array.isArray(member.locations) ? member.locations : [];
  if (locs.length === 0) return false;
  return locs.some((loc) => Number(loc?.id) === siteId);
}

function dedupeSiteDrivers(rows: SiteDriverRow[]): SiteDriverRow[] {
  const seen = new Set<number>();
  return rows.filter((driver) => {
    if (!driver?.id || seen.has(driver.id)) return false;
    seen.add(driver.id);
    return true;
  });
}

export function CharityDiscoverScreen() {
  useTransparentStatusBar('light');
  const navigation = useNavigation<any>();
  const bottomPadding = useBottomTabPadding(hp(2));
  const { currentProfile, authUser } = useAppContext();
  const {
    showBanner,
    setBannerClosed,
    modalVisible,
    setModalVisible,
    saving,
    capturedAddress,
    gpsLoading,
    useGpsLocation,
    saveLocation,
  } = useOrganizationLocation();

  const {
    listings,
    loading,
    mode,
    notificationsOn,
    locationRequired,
    reload,
  } = useAvailableFoodFeed({ audience: 'people' });
  const { locations, fetchLocations, fetchUsers } = useCharityStore();

  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<HomeTab>('list');
  const [selectedListing, setSelectedListing] = useState<DiscoverListing | null>(null);
  const [siteDrivers, setSiteDrivers] = useState<SiteDriverRow[]>([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [driversError, setDriversError] = useState<string | null>(null);
  const [assignDriver, setAssignDriver] = useState<SiteDriverRow | null>(null);
  const [inviteCount, setInviteCount] = useState(0);

  const siteIds = useMemo(
    () => resolveCharitySiteIds(authUser, locations),
    [authUser, locations],
  );

  const resolvePrimaryLocationId = useCallback(() => {
    const stateLocations = useCharityStore.getState().locations;
    const fromProfile = Number(useAuthStore.getState().authUser?.profile?.sites?.[0]?.id);
    const fromSites = resolveCharitySiteIds(useAuthStore.getState().authUser, stateLocations)[0];
    if (fromSites) return fromSites;
    if (Number.isFinite(fromProfile) && fromProfile > 0) return fromProfile;
    const fromLocations = Number(stateLocations?.[0]?.id);
    if (Number.isFinite(fromLocations) && fromLocations > 0) return fromLocations;
    return 0;
  }, []);

  const loadSiteDrivers = useCallback(async () => {
    setDriversLoading(true);
    setDriversError(null);
    try {
      const currentAuthUser = useAuthStore.getState().authUser;
      await Promise.all([
        fetchLocations(true).catch(() => undefined),
        fetchUsers(true).catch(() => undefined),
      ]);

      let ids = resolveCharitySiteIds(currentAuthUser, useCharityStore.getState().locations);
      if (ids.length === 0) {
        const fallback = resolvePrimaryLocationId();
        if (fallback > 0) ids = [fallback];
      }

      const liveBatches =
        ids.length > 0
          ? await Promise.all(
              ids.map(async (siteId) => {
                try {
                  const drivers = await driversService.getDriversForSite(siteId);
                  return drivers.map((driver) => ({ ...driver, siteId }));
                } catch {
                  return [] as SiteDriverRow[];
                }
              }),
            )
          : [];

      const liveDrivers = dedupeSiteDrivers(liveBatches.flat());
      const siteId = ids[0] ?? resolvePrimaryLocationId();
      // Only this site's drivers — never merge every driver in the organisation.
      const teamDrivers = useCharityStore
        .getState()
        .users.filter(
          (member) =>
            member.role === 'DRIVER' &&
            member.isActive !== false &&
            (siteId <= 0 || driverBelongsToSite(member, siteId)),
        )
        .map((member) => {
          const matchedLive = liveDrivers.find((driver) => driver.id === member.id);
          if (matchedLive) return matchedLive;
          return {
            id: member.id,
            name: [member.firstName, member.lastName].filter(Boolean).join(' ').trim() || 'Driver',
            phone: formatPhoneForDisplay(member.mobile),
            online: false,
            vehicleType: null,
            lat: null,
            lng: null,
            siteId,
          } satisfies SiteDriverRow;
        });

      const merged = dedupeSiteDrivers([
        ...liveDrivers.filter((driver) => siteId <= 0 || driver.siteId === siteId),
        ...teamDrivers,
      ]);
      setSiteDrivers(merged);

      if (merged.length === 0 && ids.length === 0) {
        setDriversError('No charity site found for drivers.');
      }
    } catch (e) {
      setDriversError('Could not load drivers');
      showErrorAlert(e, 'Could not load drivers', 'Could not load drivers');
    } finally {
      setDriversLoading(false);
    }
  }, [fetchLocations, fetchUsers, resolvePrimaryLocationId]);

  const loadSiteDriversRef = useRef(loadSiteDrivers);
  loadSiteDriversRef.current = loadSiteDrivers;

  useEffect(() => {
    if (!authUser?.accessToken) return;
    fetchLocations().catch(() => undefined);
  }, [authUser?.accessToken, fetchLocations]);

  useEffect(() => {
    if (!authUser?.accessToken) return;
    if (viewMode !== 'drivers') return;
    void loadSiteDriversRef.current();
  }, [authUser?.accessToken, viewMode]);

  useFocusEffect(
    useCallback(() => {
      if (viewMode !== 'drivers') return;
      void loadSiteDriversRef.current();
    }, [viewMode]),
  );

  const loadInvites = useCallback(async () => {
    try {
      const rows = await connectionsService.listForCharity();
      setInviteCount(rows.filter((row) => row.status === 'PENDING').length);
    } catch {
      setInviteCount(0);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadInvites();
    }, [loadInvites]),
  );

  const openAddDriver = useCallback(() => {
    navigation.navigate('CharityManageAccess', {
      locationId: resolvePrimaryLocationId(),
      orgType: 'charity',
      initialTab: 'driver',
    });
  }, [navigation, resolvePrimaryLocationId]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      if (viewMode === 'drivers') {
        await loadSiteDrivers();
      } else {
        await Promise.all([reload(), loadInvites()]);
      }
    } catch (e) {
      if (viewMode === 'list') {
        showErrorAlert(e, 'Could not load listings', 'Could not load listings');
      }
    } finally {
      setRefreshing(false);
    }
  };

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const firstName = currentProfile.name?.split(' ')[0] || 'User';

  const callDriver = (phone: string) => {
    const cleaned = String(phone || '').trim();
    if (!cleaned) return;
    void Linking.openURL(`tel:${cleaned.replace(/\s+/g, '')}`);
  };

  const renderSkeleton = () => (
    <View style={styles.skeletonWrap}>
      <Skeleton width="100%" height={hp(18)} borderRadius={0} />
      <Skeleton width={wp(55)} height={normalize(20)} style={styles.skeletonCenter} />
      <View style={styles.skeletonToggleRow}>
        <Skeleton width={wp(42)} height={normalize(40)} borderRadius={normalize(30)} />
        <Skeleton width={wp(42)} height={normalize(40)} borderRadius={normalize(30)} />
      </View>
      {[1, 2].map((i) => (
        <Skeleton
          key={i}
          width={wp(92)}
          height={normalize(180)}
          borderRadius={normalize(20)}
          style={styles.skeletonCard}
        />
      ))}
    </View>
  );

  if (loading && !refreshing && listings.length === 0 && viewMode === 'list') {
    return (
      <Screen backgroundColor={palette.creme} transparentTop>
        <StatusBar style="light" translucent backgroundColor="transparent" />
        {renderSkeleton()}
      </Screen>
    );
  }

  const renderListing = ({ item }: { item: DiscoverListing }) => (
    <View style={styles.card}>
      {item.reserved ? (
        <View style={styles.reservedBanner}>
          <AppText variant="caption" style={styles.reservedBannerText}>
            Reserved for your charity — not on the open network
          </AppText>
        </View>
      ) : null}
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleWrap}>
          <AppText variant="bodyBold" numberOfLines={2}>
            {item.title}
          </AppText>
          <AppText variant="bodySmall" style={styles.businessName} numberOfLines={1}>
            {item.businessName}
          </AppText>
        </View>
        <View style={styles.listingStatusBadge}>
          <AppText variant="caption" style={styles.listingStatusBadgeText}>
            {item.status}
          </AppText>
        </View>
      </View>

      <View style={styles.locationRow}>
        <Ionicons name="location-outline" size={normalize(16)} color={palette.middlegreen} />
        <AppText variant="bodySmall" style={styles.locationText} numberOfLines={2}>
          {item.pickupAddress}
        </AppText>
      </View>

      <View style={styles.infoGrid}>
        <View style={styles.infoCell}>
          <AppText variant="caption" style={styles.infoLabel}>
            Quantity
          </AppText>
          <AppText variant="bodyBold">{item.quantityKg}kg</AppText>
        </View>

        <View style={styles.infoCell}>
          <AppText variant="caption" style={styles.infoLabel}>
            Use by date
          </AppText>
          <AppText variant="bodySmall" style={styles.infoValue}>
            {item.bestBeforeLabel}
          </AppText>
        </View>

        <View style={styles.infoCell}>
          <AppText variant="caption" style={styles.infoLabel}>
            Pickup window
          </AppText>
          <AppText variant="bodySmall" style={styles.infoValue} numberOfLines={2}>
            {item.pickupWindow}
          </AppText>
        </View>
      </View>

      <View style={styles.cardFooter}>
        <Button
          label="View Details"
          size="compact"
          style={styles.detailsBtn}
          onPress={() => setSelectedListing(item)}
        />
      </View>
    </View>
  );

  const openAssign = (driver: SiteDriverRow) => {
    if (!driver.online) {
      showInfoAlert('Driver must be live to assign a pickup', 'Driver offline');
      return;
    }
    setAssignDriver(driver);
  };

  const renderDriver = ({ item }: { item: SiteDriverRow }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.driverIdentity}>
          <View style={styles.driverAvatar}>
            <Ionicons name="car-outline" size={normalize(22)} color={palette.middlegreen} />
          </View>
          <View style={styles.cardTitleWrap}>
            <AppText variant="bodyBold" numberOfLines={1}>
              {item.name || 'Driver'}
            </AppText>
            <AppText variant="bodySmall" style={styles.businessName} numberOfLines={1}>
              {item.vehicleType?.trim() || 'Vehicle not set'}
            </AppText>
          </View>
        </View>
        <View style={[styles.statusBadge, item.online ? styles.onlineBadge : styles.offlineBadge]}>
          <View style={[styles.statusDot, item.online ? styles.onlineDot : styles.offlineDot]} />
          <AppText
            variant="caption"
            style={item.online ? styles.onlineBadgeText : styles.offlineBadgeText}
          >
            {item.online ? 'Online' : 'Offline'}
          </AppText>
        </View>
      </View>

      <View style={styles.driverMetaRow}>
        <Ionicons name="call-outline" size={normalize(16)} color={palette.middlegreen} />
        <AppText variant="bodySmall" style={styles.locationText}>
          {item.phone?.trim() || 'No phone number'}
        </AppText>
      </View>

      {item.lat != null &&
      item.lng != null &&
      Number.isFinite(item.lat) &&
      Number.isFinite(item.lng) ? (
        <View style={styles.driverMetaRow}>
          <Ionicons name="navigate-outline" size={normalize(16)} color={palette.middlegreen} />
          <AppText variant="caption" style={styles.coordsText}>
            Last location · {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
          </AppText>
        </View>
      ) : null}

      <View style={styles.driverFooter}>
        <Button
          label="Call"
          size="compact"
          variant="secondary"
          textColor={palette.kale}
          style={styles.driverCallBtn}
          disabled={!item.phone?.trim()}
          onPress={() => callDriver(item.phone)}
        />
        <Button
          label="Assign"
          size="compact"
          style={styles.driverAssignBtn}
          disabled={!item.online}
          onPress={() => openAssign(item)}
        />
      </View>
    </View>
  );

  const Header = () => (
    <View>
      <HeroHeader source={require('../../../assets/placeholder/kale-header.png')} height={hp(18)}>
        <View style={styles.heroInner}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroCopy}>
              <AppText variant="caption" style={styles.heroGreeting}>
                {greeting}
              </AppText>
              <AppText variant="h6" style={styles.heroName} numberOfLines={1}>
                {firstName}
              </AppText>
              <AppText variant="bodySmall" style={styles.heroOrg} numberOfLines={1}>
                {currentProfile.organization || 'Your organisation'}
              </AppText>
            </View>
            <Pressable
              style={styles.logoCircle}
              onPress={() => navigation.navigate('Account')}
              accessibilityRole="button"
              accessibilityLabel="Open account profile"
            >
              {currentProfile.logo ? (
                <Image source={{ uri: currentProfile.logo }} style={styles.logoImage} />
              ) : (
                <AppText style={styles.logoFallback}>
                  {currentProfile.organization?.[0] || 'S'}
                </AppText>
              )}
            </Pressable>
          </View>
          <View style={styles.locationPill}>
            <Ionicons name="location-outline" size={normalize(14)} color={palette.white} />
            <AppText variant="caption" style={styles.locationPillText} numberOfLines={1}>
              {currentProfile.address || capturedAddress || 'Add your collection address'}
            </AppText>
          </View>
        </View>
      </HeroHeader>

      <Pressable
        onPress={() => navigation.navigate('CharityConnections')}
        style={({ pressed }) => [styles.connectionsCard, pressed && { opacity: 0.92 }]}
      >
        <View style={styles.connectionsIcon}>
          <Ionicons name="people-outline" size={normalize(20)} color={palette.kale} />
        </View>
        <View style={styles.connectionsCopy}>
          <AppText variant="bodyBold">Connections</AppText>
          <AppText variant="caption" color={palette.stone} numberOfLines={2}>
            {inviteCount
              ? inviteCount === 1
                ? '1 invitation waiting'
                : `${inviteCount} invitations waiting`
              : 'Regular collections offered by food businesses'}
          </AppText>
        </View>
        {inviteCount ? (
          <View style={styles.inviteCount}>
            <AppText variant="caption" style={styles.inviteCountText}>
              {inviteCount}
            </AppText>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={normalize(16)} color={palette.primary} />
      </Pressable>

      {showBanner && (
        <LocationRequiredBanner
          description="Share your charity location for better pickup matching."
          onUseGps={useGpsLocation}
          onSearchAddress={() => setModalVisible(true)}
          onDismiss={() => setBannerClosed(true)}
          gpsLoading={gpsLoading}
        />
      )}

      {!!capturedAddress && !showBanner && (
        <View style={styles.locationCapturedPill}>
          <AppText variant="caption" numberOfLines={2} ellipsizeMode="tail">
            Location set: {capturedAddress}
          </AppText>
        </View>
      )}

      <View style={styles.headingContainer}>
        <Image
          source={require('../../../assets/placeholder/Illustration.png')}
          style={styles.headingBg}
        />
        <AppText variant="heading" style={styles.headingText}>
          {viewMode === 'list' ? 'Surplus Food Near You' : 'Your Drivers'}
        </AppText>
      </View>

      <View style={styles.toggleWrapper}>
        <Pressable
          style={[styles.toggleBtn, viewMode === 'list' && styles.toggleActive]}
          onPress={() => setViewMode('list')}
        >
          <AppText
            variant="label"
            style={viewMode === 'list' ? styles.toggleTextActive : styles.toggleText}
          >
            List
          </AppText>
        </Pressable>

        <Pressable
          style={[styles.toggleBtn, viewMode === 'drivers' && styles.toggleActive]}
          onPress={() => setViewMode('drivers')}
        >
          <AppText
            variant="label"
            style={viewMode === 'drivers' ? styles.toggleTextActive : styles.toggleText}
          >
            Drivers
          </AppText>
        </Pressable>
      </View>

      <View style={styles.activeListingRow}>
        <AppText variant="h7">
          {viewMode === 'list' ? 'Active Listings' : 'Active Drivers'}
        </AppText>
        <View style={styles.activeListingActions}>
          {viewMode === 'drivers' && siteDrivers.length > 0 ? (
            <Pressable
              onPress={openAddDriver}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Add a driver"
            >
              <AppText variant="bodyBold" style={styles.addDriverLink}>
                + Add a Driver
              </AppText>
            </Pressable>
          ) : null}
          <View style={styles.activeBadge}>
            <AppText variant="h7" style={{ color: palette.white }}>
              {viewMode === 'list' ? listings.length : siteDrivers.length}
            </AppText>
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <Screen scrollable={false} backgroundColor={palette.creme} transparentTop>
      <StatusBar style="light" translucent backgroundColor="transparent" />

      <LocationSetupModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onConfirm={async ({ latitude, longitude, address }) => {
          await saveLocation(latitude, longitude, address);
        }}
        confirming={saving}
        searchPlaceholder="Search charity address or place..."
      />

      <DiscoverListingDetailModal
        visible={!!selectedListing}
        listing={selectedListing}
        reserved={!!selectedListing?.reserved}
        onClose={() => setSelectedListing(null)}
        onClaim={() => {
          setSelectedListing(null);
          navigation.navigate('Available');
        }}
      />

      {viewMode === 'list' ? (
        <FlatList
          data={listings}
          keyExtractor={(item) => item.id}
          renderItem={renderListing}
          style={styles.list}
          ListHeaderComponent={Header}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          ListEmptyComponent={() => (
            <View style={styles.emptyContainer}>
              {loading && !refreshing ? (
                <ActivityIndicator color={palette.primary} />
              ) : locationRequired ? (
                <>
                  <AppText variant="h7" style={styles.emptyTitle}>
                    Location needed
                  </AppText>
                  <AppText variant="bodySmall" style={styles.emptyCopy}>
                    Set your site location to see nearby surplus food.
                  </AppText>
                </>
              ) : (
                <>
                  <AppText variant="h7" style={styles.emptyTitle}>
                    {mode === 'nearby_fallback'
                      ? 'No food available nearby right now'
                      : 'No surplus available'}
                  </AppText>
                  <AppText variant="bodySmall" style={styles.emptyCopy}>
                    {notificationsOn
                      ? 'There are currently no food listings near you'
                      : 'Turn on notifications to get alerts when new surplus is listed.'}
                  </AppText>
                </>
              )}
            </View>
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[palette.primary]}
              tintColor={palette.primary}
            />
          }
        />
      ) : (
        <FlatList
          data={siteDrivers}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderDriver}
          style={styles.list}
          ListHeaderComponent={Header}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
          ListEmptyComponent={() => (
            <View style={styles.emptyContainer}>
              {driversLoading && !refreshing ? (
                <ActivityIndicator color={palette.primary} />
              ) : (
                <>
                  <AppText variant="h7" style={styles.emptyTitle}>
                    No drivers yet
                  </AppText>
                  <AppText variant="bodySmall" style={styles.emptyCopy}>
                    {driversError ||
                      'Drivers added to your charity sites will appear here with Online/Offline status.'}
                  </AppText>
                  <Pressable
                    style={styles.addDriverBtn}
                    onPress={openAddDriver}
                    accessibilityRole="button"
                    accessibilityLabel="Add a driver"
                  >
                    <AppText variant="bodyBold" style={styles.addDriverBtnText}>
                      + Add a Driver
                    </AppText>
                  </Pressable>
                </>
              )}
            </View>
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[palette.primary]}
              tintColor={palette.primary}
            />
          }
        />
      )}

      <AssignDriverModal
        visible={!!assignDriver}
        driver={assignDriver}
        onClose={() => setAssignDriver(null)}
        onAssigned={() => {
          void loadSiteDrivers();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
    backgroundColor: palette.creme,
  },

  listContent: {
    flexGrow: 1,
  },

  heroInner: {
    flex: 1,
    paddingHorizontal: wp(4),
    paddingBottom: hp(1.2),
    justifyContent: 'flex-end',
    gap: hp(1),
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
  },

  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },

  heroGreeting: {
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.3,
  },

  heroName: {
    color: palette.white,
    fontSize: normalize(24),
    lineHeight: normalize(28),
  },

  heroOrg: {
    color: 'rgba(255,255,255,0.9)',
  },

  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.2)',
    paddingHorizontal: wp(2.8),
    paddingVertical: hp(0.55),
    borderRadius: normalize(20),
  },

  locationPillText: {
    color: palette.white,
    flexShrink: 1,
  },

  connectionsCard: {
    marginTop: hp(1.4),
    marginHorizontal: wp(4),
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(3.4),
    borderRadius: normalize(18),
    backgroundColor: palette.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D9D9D9',
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2.6),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },

  connectionsIcon: {
    width: normalize(40),
    height: normalize(40),
    borderRadius: normalize(20),
    backgroundColor: '#E8F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },

  connectionsCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },

  logoCircle: {
    width: normalize(50),
    height: normalize(50),
    borderRadius: normalize(25),
    backgroundColor: palette.white,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },

  logoImage: {
    width: '100%',
    height: '100%',
  },

  logoFallback: {
    color: '#7B3FE4',
    fontWeight: 'bold',
    fontSize: normalize(18),
  },

  inviteCount: {
    minWidth: normalize(18),
    height: normalize(18),
    borderRadius: normalize(9),
    backgroundColor: palette.kale,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },

  inviteCountText: {
    color: palette.white,
    fontWeight: '700',
  },

  locationCapturedPill: {
    marginHorizontal: wp(4),
    marginTop: hp(1),
    borderRadius: normalize(10),
    backgroundColor: '#ECF8F1',
    padding: wp(2.5),
  },

  headingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: hp(4.5),
    marginBottom: hp(2.6),
    paddingHorizontal: wp(5),
  },

  headingBg: {
    position: 'absolute',
    width: '100%',
    height: hp(10),
    resizeMode: 'contain',
  },

  headingText: {
    textAlign: 'center',
  },

  toggleWrapper: {
    flexDirection: 'row',
    backgroundColor: '#EDEDED',
    borderRadius: normalize(30),
    marginHorizontal: wp(4),
    padding: normalize(4),
  },

  toggleBtn: {
    flex: 1,
    paddingVertical: hp(1.2),
    borderRadius: normalize(30),
    alignItems: 'center',
  },

  toggleActive: {
    backgroundColor: palette.mint,
  },

  toggleText: {
    opacity: 0.8,
  },

  toggleTextActive: {
    color: palette.black,
  },

  activeListingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: hp(1.8),
    marginHorizontal: wp(4),
    marginBottom: hp(0.5),
  },

  activeListingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2.5),
  },

  addDriverLink: {
    color: palette.kale,
    textTransform: 'none',
    fontSize: normalize(14),
  },

  addDriverBtn: {
    marginTop: hp(1.6),
    minHeight: normalize(48),
    minWidth: '72%',
    paddingHorizontal: wp(6),
    borderRadius: normalize(999),
    backgroundColor: palette.kale,
    alignItems: 'center',
    justifyContent: 'center',
  },

  addDriverBtnText: {
    color: palette.white,
    textTransform: 'none',
    fontSize: normalize(16),
  },

  activeBadge: {
    backgroundColor: palette.middlegreen,
    minWidth: wp(12),
    height: hp(4),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(3),
    borderRadius: normalize(12),
  },

  card: {
    marginHorizontal: wp(4),
    marginTop: hp(1.5),
    padding: wp(4),
    borderRadius: normalize(20),
    backgroundColor: palette.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D9D9D9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },

  reservedBanner: {
    backgroundColor: '#EEF0E6',
    borderRadius: normalize(10),
    paddingHorizontal: wp(2.5),
    paddingVertical: hp(0.8),
    marginBottom: hp(1),
  },

  reservedBannerText: {
    color: palette.kale,
  },

  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: wp(2),
  },

  cardTitleWrap: {
    flex: 1,
    gap: hp(0.3),
  },

  driverIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
  },

  driverAvatar: {
    width: normalize(44),
    height: normalize(44),
    borderRadius: normalize(22),
    backgroundColor: '#E8F3EC',
    alignItems: 'center',
    justifyContent: 'center',
  },

  businessName: {
    color: '#666',
  },

  listingStatusBadge: {
    backgroundColor: '#E8F3EC',
    paddingHorizontal: wp(2.5),
    paddingVertical: hp(0.5),
    borderRadius: normalize(12),
  },

  listingStatusBadgeText: {
    color: palette.middlegreen,
    fontWeight: '600',
  },

  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.2),
    paddingHorizontal: wp(2.5),
    paddingVertical: hp(0.5),
    borderRadius: normalize(12),
  },

  onlineBadge: {
    backgroundColor: '#E8F3EC',
  },

  offlineBadge: {
    backgroundColor: '#F2F2F2',
  },

  statusDot: {
    width: normalize(8),
    height: normalize(8),
    borderRadius: normalize(4),
  },

  onlineDot: {
    backgroundColor: palette.middlegreen,
  },

  offlineDot: {
    backgroundColor: '#9E9E9E',
  },

  onlineBadgeText: {
    color: palette.middlegreen,
    fontWeight: '700',
  },

  offlineBadgeText: {
    color: '#666',
    fontWeight: '700',
  },

  locationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: wp(1.5),
    marginTop: hp(1.2),
    paddingTop: hp(1.2),
    borderTopWidth: 1,
    borderTopColor: '#F3F3F3',
  },

  driverMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
    marginTop: hp(1),
  },

  locationText: {
    flex: 1,
    color: '#444',
    lineHeight: normalize(18),
  },

  coordsText: {
    flex: 1,
    color: '#888',
  },

  infoGrid: {
    flexDirection: 'row',
    gap: wp(2),
    marginTop: hp(1.5),
  },

  infoCell: {
    flex: 1,
    backgroundColor: palette.creme,
    borderRadius: normalize(14),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D9D9D9',
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(2),
    alignItems: 'center',
    gap: hp(0.4),
  },

  infoLabel: {
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    fontSize: normalize(10),
  },

  infoValue: {
    textAlign: 'center',
    fontSize: normalize(12),
    lineHeight: normalize(16),
  },

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: wp(2),
    marginTop: hp(1.5),
    paddingTop: hp(1.2),
    borderTopWidth: 1,
    borderTopColor: '#F3F3F3',
  },

  driverFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: wp(2),
    marginTop: hp(1.4),
    paddingTop: hp(1.2),
    borderTopWidth: 1,
    borderTopColor: '#F3F3F3',
  },

  detailsBtn: {
    backgroundColor: palette.middlegreen,
    minWidth: wp(28),
    flexShrink: 1,
    paddingHorizontal: wp(3),
  },

  driverCallBtn: {
    minWidth: wp(28),
    flexShrink: 1,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.kale,
  },
  driverAssignBtn: {
    minWidth: wp(28),
    flexShrink: 1,
    backgroundColor: palette.middlegreen,
    borderWidth: 1,
    borderColor: palette.middlegreen,
  },

  emptyContainer: {
    marginTop: hp(5),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(8),
    gap: hp(0.8),
    width: '100%',
  },

  emptyTitle: {
    textAlign: 'center',
    width: '100%',
  },

  emptyCopy: {
    textAlign: 'center',
    width: '100%',
    color: '#666',
  },

  skeletonWrap: {
    gap: hp(1.6),
  },

  skeletonCenter: {
    alignSelf: 'center',
    marginTop: hp(1),
  },

  skeletonToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: wp(4),
  },

  skeletonCard: {
    alignSelf: 'center',
  },
});
