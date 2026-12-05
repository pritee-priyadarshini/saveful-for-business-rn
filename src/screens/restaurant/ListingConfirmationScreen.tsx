import React, { useMemo } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Image,
} from 'react-native';

import { AppText } from '../../components/AppText';
import { Screen } from '../../components/Screen';
import { Card } from '../../components/Card';
import { StackHeroHeader } from '@/components/StackHeroHeader';
import { palette } from '@/theme/colors';
import { estimateMealsSaved, resolveFoodIconSource, type FoodIconKey } from '../../utils/foodListing';
import { hp, normalize, useResponsiveLayout, wp } from '@/utils/responsive';
import { buildDashboardShellStyles } from '@/utils/dashboardAdaptive';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { handoverInstruction } from '@/utils/consolidated';
import { HandoverButton } from '@/components/consolidated/HandoverButton';
import type { HandoverMethod } from '@/types/consolidated';

export function ListingConfirmationScreen({ navigation, route }: any) {
  useTransparentStatusBar('light');
  const r = useResponsiveLayout();
  const adaptive = useMemo(() => buildDashboardShellStyles(r, { stackHero: true }), [r]);

  const contentColumn = useMemo(() => {
    if (!r.isTablet || !adaptive.columnWidth) return null;
    return {
      width: adaptive.columnWidth,
      maxWidth: r.contentMaxWidth,
      alignSelf: 'center' as const,
      paddingHorizontal: r.pagePadH,
    };
  }, [r.isTablet, r.contentMaxWidth, r.pagePadH, adaptive.columnWidth]);

  const tabletInsetReset = r.isTablet ? { marginHorizontal: 0 } : {};

  const { listing, consolidated } = route.params || {};

  if (!listing) {
    return (
      <Screen backgroundColor={palette.creme}>
        <View style={styles.container}>
          <AppText>No listing data found.</AppText>
          <Pressable onPress={() => navigation.navigate('RestaurantHomeScreen')}>
            <AppText color={palette.primary}>Back to Home</AppText>
          </Pressable>
        </View>
      </Screen>
    );
  }

  const foodItems = Array.isArray(listing?.foodItems) ? listing.foodItems : [];
  const totalKgFromItems = foodItems.reduce(
    (sum: number, item: any) => sum + Number(item.totalQtyKg ?? item.qty ?? 0),
    0,
  );
  const totalKg = Number(listing?.totalQtyKg ?? totalKgFromItems ?? 0);
  const meals = estimateMealsSaved(totalKg);
  const allergens = Array.isArray(listing?.allergens) ? listing.allergens : [];

  const formatDateTime = (date: any) => {
    if (!date) return 'N/A';
    try {
      return new Date(date).toLocaleString([], {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (error) {
      return 'N/A';
    }
  };

  return (
    <Screen backgroundColor={palette.creme} transparentTop contentStyle={adaptive.scrollContent}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={r.isTablet ? { width: r.width, alignSelf: 'center' as const } : undefined}>
          <StackHeroHeader
            title="Surplus Listed"
            height={r.isTablet ? adaptive.heroHeight : hp(20)}
            style={r.isTablet ? adaptive.heroBleed : undefined}
            source={require('../../../assets/placeholder/feed-bg.png')}
          />
        </View>

        <View style={contentColumn}>
          <View style={[styles.subHeader, tabletInsetReset]}>
            {consolidated ? (
              <>
                <AppText variant="bodyLarge" style={styles.center}>
                  {consolidated.status === 'LATE_PENDING_APPROVAL'
                    ? 'Sent for approval — the listing deadline had passed, so your manager will confirm.'
                    : `Added to the ${consolidated.pointName || 'shared'} consolidated collection.`}
                </AppText>
                <AppText variant="bodyBold" color={palette.kale} style={styles.center}>
                  {handoverInstruction({
                    method: consolidated.method as HandoverMethod | undefined,
                    point: { name: consolidated.pointName },
                    handoverStartAt: consolidated.handoverStartAt,
                    handoverEndAt: consolidated.handoverEndAt,
                    timezone: consolidated.timezone,
                  })}
                </AppText>
                <AppText variant="bodySmall" color={palette.stone} style={styles.center}>
                  {consolidated.method === 'INTERNAL_COLLECTION'
                    ? 'Once staff have collected it, tap "Confirm food collected" below, or on this listing in Your Listings.'
                    : 'Once you have dropped it off, tap "Confirm food dropped off" below, or on this listing in Your Listings.'}
                </AppText>
              </>
            ) : (
              <>
            <AppText variant="bodyLarge" style={styles.center}>
              Your surplus is now live and we have notified nearby charities.
            </AppText>

            <AppText variant="bodyLarge" style={styles.center}>
              We'll let you know as soon as someone claims it.
            </AppText>
              </>
            )}
          </View>

          <Card style={[styles.card, tabletInsetReset]}>
            <View style={styles.section}>
              <AppText variant="bodyBold">Items</AppText>

              {foodItems.map((item: any, index: number) => (
                <View key={index} style={styles.itemRow}>
                  <View style={styles.itemLabelRow}>
                    <Image
                      source={resolveFoodIconSource((item.iconKey as FoodIconKey) || 'defaultMeal')}
                      style={styles.itemIcon}
                    />
                    <AppText variant="body">{item.category || item.name}</AppText>
                  </View>

                  <AppText variant="body" style={styles.qtyText}>
                    {Number(item.totalQtyKg ?? item.qty ?? 0)} kg
                  </AppText>
                </View>
              ))}
            </View>

            {/* A shared collection's food goes to the collection point (said above), not to a charity pickup. */}
            {consolidated ? null : (
              <>
                <View style={styles.section}>
                  <AppText variant="bodyBold">Pickup Time</AppText>
                  <AppText variant="body">
                    {listing?.pickupFromTime ? formatDateTime(listing.pickupFromTime) : '--'} -{' '}
                    {listing?.pickupByTime ? formatDateTime(listing.pickupByTime) : '--'}
                  </AppText>
                </View>

                <View style={styles.section}>
                  <AppText variant="bodyBold">Pickup Location</AppText>
                  <AppText variant="body">{listing?.pickupAddress || 'N/A'}</AppText>
                </View>
              </>
            )}

            <View style={styles.section}>
              <AppText variant="bodyBold">Allergens</AppText>
              <AppText variant="body">
                {allergens.length > 0 ? allergens.join(', ') : 'None selected'}
              </AppText>
            </View>

            {String(listing?.collectionNotes ?? '').trim() ? (
              <View style={styles.section}>
                <AppText variant="bodyBold">Collection notes</AppText>
                <AppText variant="body">{String(listing.collectionNotes).trim()}</AppText>
              </View>
            ) : null}
          </Card>

          <Card style={[styles.impactCard, tabletInsetReset]}>
            <View style={styles.impactContainer}>
              <View style={styles.impactLeft}>
                <AppText variant="bodyBold">Your Listing can create up to</AppText>

                <View style={styles.mealPill}>
                  <AppText variant="h5" style={styles.mealText}>
                    {meals} meals
                  </AppText>
                </View>

                <AppText variant="body">(420g = 1 meal)</AppText>
              </View>

              <Image
                source={require('../../../assets/placeholder/bowl.png')}
                style={styles.bowlImage}
                resizeMode="contain"
              />
            </View>
          </Card>

          <View style={[styles.actions, tabletInsetReset]}>
            {consolidated?.contributionId && consolidated.status !== 'LATE_PENDING_APPROVAL' ? (
              <HandoverButton
                contributionId={Number(consolidated.contributionId)}
                method={consolidated.method as HandoverMethod | undefined}
                timezone={consolidated.timezone}
                size="default"
              />
            ) : null}
            {/* A shared collection takes one listing per site: keep it simple, no "list more". */}
            {consolidated ? null : (
              <Pressable style={styles.primaryBtn} onPress={() => navigation.navigate('Surplus')}>
                <AppText variant="caption" style={styles.primaryText}>
                  + List More Surplus
                </AppText>
              </Pressable>
            )}

            <Pressable style={styles.primaryBtn} onPress={() => navigation.navigate('RestaurantListings')}>
              <AppText variant="caption" style={styles.primaryText}>
                Go to Listing
              </AppText>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: hp(2),
    paddingBottom: hp(4),
  },
  subHeader: {
    alignItems: 'center',
    paddingHorizontal: wp(5),
    gap: hp(1),
    marginVertical: hp(2),
  },
  center: {
    textAlign: 'center',
    fontSize: normalize(14),
  },
  card: {
    padding: wp(4),
    marginHorizontal: wp(4),
    borderRadius: normalize(16),
    gap: hp(2),
  },
  section: {
    gap: hp(0.5),
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: wp(3),
  },
  itemLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2),
    flex: 1,
  },
  itemIcon: {
    width: normalize(18),
    height: normalize(18),
  },
  qtyText: {
    textAlign: 'right',
  },
  impactCard: {
    marginTop: hp(1.5),
    padding: wp(5),
    marginHorizontal: wp(4),
    borderRadius: normalize(20),
    alignItems: 'center',
    backgroundColor: '#EEE7FF',
  },
  impactContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  impactLeft: {
    flex: 1,
    gap: hp(1),
  },
  mealPill: {
    backgroundColor: palette.middlegreen,
    paddingVertical: hp(0.8),
    paddingHorizontal: wp(3.5),
    borderRadius: normalize(20),
    alignSelf: 'flex-start',
  },
  mealText: {
    color: palette.white,
    fontSize: normalize(18),
  },
  bowlImage: {
    width: wp(20),
    height: wp(20),
  },
  actions: {
    gap: hp(1.5),
    paddingHorizontal: wp(4),
    marginTop: hp(1),
  },
  primaryBtn: {
    backgroundColor: palette.primary,
    paddingVertical: hp(1.5),
    borderRadius: normalize(12),
    alignItems: 'center',
  },
  primaryText: {
    color: palette.white,
  },
});
