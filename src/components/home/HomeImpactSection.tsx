import React, { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { MFC_ENABLED } from '@/config/features';
import { useModuleGate } from '@/hooks/useModuleGate';
import { useDashboardStore } from '@/store/dashboardStore';
import { useMakeFoodCountStore } from '@/store/makeFoodCountStore';
import { useMfcInsightsStore } from '@/store/mfcInsightsStore';
import { palette } from '@/theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';

const IMPACT_ICONS = {
  food: require('../../../assets/placeholder/storage_box_green.png'),
  collections: require('../../../assets/placeholder/truck_icon.png'),
  co2: require('../../../assets/placeholder/co2_green_icon.png'),
  recorded: require('../../../assets/placeholder/storage_box_orange.png'),
};

const IMPACT_TILE_MIN = 112;
const IMPACT_GAP = 10;

function impactTileWidth(rowWidth: number, count: number): ViewStyle {
  if (rowWidth <= 0) return { width: IMPACT_TILE_MIN };
  const shared = (rowWidth - 4 - IMPACT_GAP * (count - 1)) / count;
  const width = shared >= IMPACT_TILE_MIN ? shared : Math.max(IMPACT_TILE_MIN, (rowWidth - 4 - IMPACT_GAP * 2) / 2.5);
  return { width, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' };
}

/** "Your impact so far" — the same block on single-site and multi-site home. */
export function HomeImpactSection() {
  const navigation = useNavigation<any>();
  const businessImpact = useDashboardStore((state) => state.businessImpact);
  const fetchBusinessImpact = useDashboardStore((state) => state.fetchBusinessImpact);
  const homeImpact = useMakeFoodCountStore((state) => state.homeImpact);
  const mfcGate = useModuleGate('MFC');
  const mfcActive = MFC_ENABLED && !mfcGate.locked;
  const [impactRowWidth, setImpactRowWidth] = useState(0);

  const impact = businessImpact ?? {
    kgSaved: 0,
    mealsCreated: 0,
    charitiesSupported: 0,
    collectionsCompleted: 0,
    co2SavedKg: 0,
    moneySaved: 0,
    currency: 'USD',
  };

  const formatImpactValue = (value: number) =>
    value.toLocaleString('en-US', { maximumFractionDigits: 1 });

  const impactStats = [
    ...(mfcActive
      ? [{
          key: 'recorded',
          icon: IMPACT_ICONS.recorded,
          value: formatImpactValue(homeImpact?.recordedKg ?? 0),
          unit: 'kg',
          label: 'Food recorded',
          tint: '#FFF4E8',
        }]
      : []),
    {
      key: 'food',
      icon: IMPACT_ICONS.food,
      value: formatImpactValue(mfcActive ? (homeImpact?.divertedKg ?? impact.kgSaved) : impact.kgSaved),
      unit: 'kg',
      label: mfcActive ? 'Food diverted' : 'Food saved',
      tint: '#E8F8EE',
    },
    {
      key: 'collections',
      icon: IMPACT_ICONS.collections,
      value: formatImpactValue(mfcActive ? (homeImpact?.collections ?? impact.collectionsCompleted) : impact.collectionsCompleted),
      unit: '',
      label: 'Collections',
      tint: '#F0EBFF',
    },
    {
      key: 'co2',
      icon: IMPACT_ICONS.co2,
      value: formatImpactValue(mfcActive ? (homeImpact?.co2AvoidedKg ?? impact.co2SavedKg) : impact.co2SavedKg),
      unit: 'kg',
      label: 'CO₂ avoided',
      tint: '#FFF4E8',
    },
  ];

  useFocusEffect(
    useCallback(() => {
      fetchBusinessImpact(true).catch(() => undefined);
      if (mfcActive) void useMakeFoodCountStore.getState().loadHomeImpact();
    }, [fetchBusinessImpact, mfcActive]),
  );

  return (
    <View style={styles.impactSection}>
      <View style={styles.sectionHeading}>
        <Image
          source={require('../../../assets/placeholder/Illustration.png')}
          style={styles.sectionHeadingBg}
          resizeMode="contain"
        />
        <AppText variant="heading" style={styles.sectionHeadingText} numberOfLines={2}>
          Your impact so far
        </AppText>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.impactScroll}
        onLayout={(event) => setImpactRowWidth(event.nativeEvent.layout.width)}
        contentContainerStyle={styles.impactRow}
      >
        {impactStats.map((stat) => (
          <View
            key={stat.key}
            style={[
              styles.impactStatCard,
              { backgroundColor: stat.tint },
              impactTileWidth(impactRowWidth, impactStats.length),
            ]}
          >
            <View style={styles.impactIconWrap}>
              <Image source={stat.icon} style={styles.impactIcon} resizeMode="contain" />
            </View>
            <View style={styles.impactValueRow}>
              <AppText variant="h7" style={styles.impactValue} numberOfLines={1} adjustsFontSizeToFit>
                {stat.value}
              </AppText>
              {stat.unit ? (
                <AppText variant="caption" color={palette.textMuted}>
                  {stat.unit}
                </AppText>
              ) : null}
            </View>
            <AppText variant="caption" color={palette.textMuted} style={styles.impactLabel} numberOfLines={2}>
              {stat.label}
            </AppText>
          </View>
        ))}
      </ScrollView>

      <Pressable
        style={({ pressed }) => [styles.insightsLink, pressed && styles.pressed]}
        onPress={() =>
          mfcActive
            ? (() => {
                // "Your impact so far" is all time: open Food Tracking on the same period so the totals match.
                useMfcInsightsStore.getState().setPreset('all_time');
                navigation.navigate('MakeFoodCount', { screen: 'MfcFoodImpact' });
              })()
            : navigation.navigate('Insights')
        }
      >
        <View style={styles.insightsLinkLeft}>
          <Ionicons name="bar-chart-outline" size={normalize(20)} color={palette.primary} />
          <AppText variant="bodyBold" color={palette.primary} numberOfLines={1} style={styles.insightsLinkText}>
            View detailed insights
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={normalize(18)} color={palette.primary} />
      </Pressable>

      <Pressable
        style={({ pressed }) => [styles.calculationRow, pressed && styles.pressed]}
        onPress={() => navigation.navigate('Calculation')}
      >
        <AppText variant="body" color={palette.textMuted} style={styles.calculationText}>
          About our calculations
        </AppText>
        <Ionicons name="chevron-forward" size={normalize(18)} color={palette.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  impactSection: { gap: hp(1.6), marginTop: hp(0.5) },
  sectionHeading: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: hp(11),
    paddingVertical: hp(2),
    paddingHorizontal: wp(2),
    width: '100%',
  },
  sectionHeadingBg: {
    position: 'absolute',
    width: wp(88),
    height: hp(10),
    alignSelf: 'center',
  },
  sectionHeadingText: {
    textAlign: 'center',
    textTransform: 'none',
    fontSize: normalize(20),
    lineHeight: normalize(26),
    paddingHorizontal: wp(4),
    zIndex: 1,
  },
  impactScroll: { marginHorizontal: -2, alignSelf: 'stretch', flexGrow: 0 },
  impactRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'stretch',
    paddingHorizontal: 2,
    gap: IMPACT_GAP,
  },
  impactStatCard: {
    borderRadius: normalize(18),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingVertical: hp(1.8),
    paddingHorizontal: wp(1.5),
    alignItems: 'center',
    gap: hp(0.6),
  },
  impactIconWrap: {
    width: normalize(40),
    height: normalize(40),
    borderRadius: normalize(20),
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  impactIcon: { width: normalize(28), height: normalize(28) },
  impactValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: wp(1) },
  impactValue: { textTransform: 'none', fontSize: normalize(20), lineHeight: normalize(26) },
  impactLabel: {
    textAlign: 'center',
    textTransform: 'none',
    fontSize: normalize(11),
    lineHeight: normalize(15),
    width: '100%',
  },
  insightsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.white,
    borderRadius: normalize(14),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingVertical: hp(1.5),
    paddingHorizontal: wp(4),
  },
  insightsLinkLeft: { flexDirection: 'row', alignItems: 'center', gap: wp(2.5), flex: 1, minWidth: 0 },
  insightsLinkText: { flex: 1, minWidth: 0, textTransform: 'none' },
  calculationRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: wp(1),
    paddingVertical: hp(1),
  },
  calculationText: { textTransform: 'none', fontSize: normalize(14), lineHeight: normalize(20) },
  pressed: { opacity: 0.92 },
});
