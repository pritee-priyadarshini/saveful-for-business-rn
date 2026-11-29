import React, { useEffect, useState } from 'react';
import { ImageBackground, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/AppText';
import { tabular } from '@/components/consolidated/ui';
import { MFC } from '@/constants/makeFoodCount';
import { makeFoodCountService } from '@/services/makeFoodCount.service';
import type { ImpactFilter } from '@/store/impactStore';
import { buildInsightsQuery, toIsoDate } from '@/store/mfcInsightsStore';
import { palette } from '@/theme/colors';
import type { InsightsOverview } from '@/types/makeFoodCount';
import type { ImpactDisplayStats } from '@/utils/impactData';
import { normalize } from '@/utils/responsive';

/** "All time" for Make Food Count: well before anyone could have recorded. */
const ALL_TIME_FROM = '2020-01-01';

/** The hub's period as the Make Food Count range (YYYY-MM-DD, inclusive). */
export function mfcRangeFor(filter: ImpactFilter): { from: string; to: string } {
  const today = toIsoDate(new Date());
  if (filter.mode === 'custom' && filter.startDate) {
    return { from: filter.startDate, to: filter.endDate ?? today };
  }
  return { from: ALL_TIME_FROM, to: today };
}

/** Make Food Count totals for the hub's period, across everything the user can see. */
function useMfcTotals(filter: ImpactFilter, refreshNonce: number) {
  const [overview, setOverview] = useState<InsightsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { from, to } = mfcRangeFor(filter);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setFailed(false);
    makeFoodCountService
      .getInsights(buildInsightsQuery({ from, to, groupId: null, territoryId: null, clusterId: null, siteId: null }))
      .then((payload) => live && setOverview(payload.overview))
      .catch(() => live && setFailed(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [from, to, refreshNonce]);

  return { overview, loading, failed };
}

const PURPLE_TEXTURE = require('../../../assets/placeholder/purple-bg.png');
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

/** On the eggplant panel: secondary text tinted from the purple, never grey. */
const ON_PURPLE = {
  text: palette.white,
  soft: 'rgba(244, 236, 255, 0.8)',
  faint: 'rgba(244, 236, 255, 0.2)',
  redirected: '#8FE0AE',
};
const CONNECT_INK = '#16301F';
/** Secondary text on the light card, tinted from the kale ink. */
const MUTED_INK = '#4E6356';

const formatNumber = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 1 });

/**
 * Insights for organisations with both modules, sized to sit on one screen.
 * Food Tracking on the eggplant panel (what the kitchen recorded, and how much
 * of it found a next use); Food Redistribution on the light card (what reached
 * charities, and what that made possible). Each whole card opens its page.
 */
export function InsightsHubCards({
  filter,
  stats,
  refreshNonce,
  onOpenTracking,
  onOpenRedistribution,
}: {
  filter: ImpactFilter;
  /** Saveful Connect numbers for the same period. */
  stats: ImpactDisplayStats;
  refreshNonce: number;
  onOpenTracking: () => void;
  onOpenRedistribution: () => void;
}) {
  const mfc = useMfcTotals(filter, refreshNonce);
  const partnersLabel = stats.mode === 'RECEIVER' ? 'Donors' : 'Charities';

  return (
    <View style={styles.stack}>
      <TrackingPanel
        recordedKg={mfc.overview?.recordedKg ?? 0}
        redirectedKg={mfc.overview?.recoveredKg ?? 0}
        notRedirectedKg={mfc.overview?.notRecoveredKg ?? 0}
        loading={mfc.loading && !mfc.overview}
        failed={mfc.failed && !mfc.overview}
        onPress={onOpenTracking}
      />
      <RedistributionCard
        redirectedKg={stats.redistributedKg}
        meals={stats.mealsCreated}
        collections={stats.collectionsCompleted}
        partners={stats.partnersSupported}
        partnersLabel={partnersLabel}
        onPress={onOpenRedistribution}
      />
    </View>
  );
}

// ─── Food Tracking ───────────────────────────────────────────────────────────

function TrackingPanel({
  recordedKg,
  redirectedKg,
  notRedirectedKg,
  loading,
  failed,
  onPress,
}: {
  recordedKg: number;
  redirectedKg: number;
  notRedirectedKg: number;
  loading: boolean;
  failed: boolean;
  onPress: () => void;
}) {
  const share = recordedKg > 0 ? Math.min(1, redirectedKg / recordedKg) : 0;
  const percent = Math.round(share * 100);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Food Tracking, Make Food Count. ${formatNumber(recordedKg)} kilograms recorded, ${percent}% redirected. Opens food tracking`}
      style={({ pressed }) => [styles.panelShadow, pressed && styles.pressed]}
    >
      <ImageBackground source={PURPLE_TEXTURE} resizeMode="cover" style={styles.panel} imageStyle={styles.panelImage}>
        <ModuleHead
          icon={<Ionicons name="stats-chart" size={normalize(16)} color={MFC.purple} />}
          iconBg={palette.white}
          title="Food Tracking"
          module="Make Food Count"
          titleColor={ON_PURPLE.text}
          moduleColor={ON_PURPLE.soft}
        />

        {failed ? (
          <AppText variant="bodySmall" color={ON_PURPLE.soft}>
            We couldn’t load your food tracking. Pull down to try again.
          </AppText>
        ) : (
          <>
            <View style={styles.heroRow}>
              <Figure value={loading ? '–' : formatNumber(recordedKg)} unit="kg" color={ON_PURPLE.text} />
              <AppText variant="bodySmall" color={ON_PURPLE.soft} style={styles.heroLabel} numberOfLines={2}>
                recorded across your kitchen
              </AppText>
            </View>
            <ShareBar share={loading ? 0 : share} />
            <View style={styles.legendRow}>
              <Legend dot={ON_PURPLE.redirected} label="Redirected" value={`${formatNumber(redirectedKg)} kg · ${percent}%`} />
              <Legend dot={ON_PURPLE.faint} label="Not redirected" value={`${formatNumber(notRedirectedKg)} kg`} />
            </View>
          </>
        )}

        <CardButton label="View food tracking" bg={palette.white} color={MFC.purple} />
      </ImageBackground>
    </Pressable>
  );
}

/** How much of the recorded food found a next use; fills once on arrival. */
function ShareBar({ share }: { share: number }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(share, { duration: reduceMotion ? 0 : 900, easing: EASE_OUT });
  }, [share, reduceMotion, progress]);

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={styles.barTrack}>
      <Animated.View style={[styles.barFill, fill]} />
    </View>
  );
}

function Legend({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <View style={styles.legend}>
      <View style={[styles.legendDot, { backgroundColor: dot }]} />
      <AppText variant="meta" color={ON_PURPLE.soft} numberOfLines={1} style={styles.flexText}>
        {`${label} `}
        <AppText variant="meta" color={ON_PURPLE.text} style={[styles.legendValue, tabular]}>
          {value}
        </AppText>
      </AppText>
    </View>
  );
}

// ─── Food Redistribution ─────────────────────────────────────────────────────

function RedistributionCard({
  redirectedKg,
  meals,
  collections,
  partners,
  partnersLabel,
  onPress,
}: {
  redirectedKg: number;
  meals: number;
  collections: number;
  partners: number;
  partnersLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Food Redistribution, Saveful Connect. ${formatNumber(redirectedKg)} kilograms redirected, ${meals} meals created, ${collections} collections, ${partners} ${partnersLabel.toLowerCase()}. Opens food redistribution`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <ModuleHead
        icon={<MaterialCommunityIcons name="hand-heart-outline" size={normalize(18)} color={palette.white} />}
        iconBg={palette.kale}
        title="Food Redistribution"
        module="Saveful Connect"
        titleColor={CONNECT_INK}
        moduleColor={palette.kale}
      />

      <View style={styles.heroRow}>
        <Figure value={formatNumber(redirectedKg)} unit="kg" color={palette.kale} />
        <AppText variant="bodySmall" color={MUTED_INK} style={styles.heroLabel} numberOfLines={2}>
          redirected to people and animals
        </AppText>
      </View>

      <View style={styles.statRow}>
        <Stat value={formatNumber(meals)} label="Meals" />
        <View style={styles.statDivider} />
        <Stat value={formatNumber(collections)} label="Collections" />
        <View style={styles.statDivider} />
        <Stat value={formatNumber(partners)} label={partnersLabel} />
      </View>

      <CardButton label="View food redistribution" bg={palette.kale} color={palette.white} />
    </Pressable>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="bodyBold" color={CONNECT_INK} style={[styles.statValue, tabular]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="meta" color={MUTED_INK} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

// ─── Shared pieces ───────────────────────────────────────────────────────────

function ModuleHead({
  icon,
  iconBg,
  title,
  module,
  titleColor,
  moduleColor,
}: {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  module: string;
  titleColor: string;
  moduleColor: string;
}) {
  return (
    <View style={styles.head}>
      <View style={[styles.icon, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={styles.flexText}>
        <AppText variant="bodyBold" color={titleColor} style={styles.title} numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="meta" color={moduleColor} style={styles.module} numberOfLines={1}>
          {module}
        </AppText>
      </View>
    </View>
  );
}

/** The card's way in, spelled out. The whole card is the target; this is its label. */
function CardButton({ label, bg, color }: { label: string; bg: string; color: string }) {
  return (
    <View style={[styles.button, { backgroundColor: bg }]}>
      <AppText variant="bodyBold" color={color} style={styles.buttonText} numberOfLines={1}>
        {label}
      </AppText>
      <Ionicons name="arrow-forward" size={normalize(16)} color={color} />
    </View>
  );
}

/** The headline number: large tabular figure with a smaller unit. */
function Figure({ value, unit, color }: { value: string; unit: string; color: string }) {
  return (
    <View style={styles.figure}>
      <AppText variant="bodyBold" color={color} style={[styles.figureValue, tabular]} numberOfLines={1}>
        {value}
      </AppText>
      <AppText variant="bodyBold" color={color} style={styles.figureUnit}>
        {unit}
      </AppText>
    </View>
  );
}

const RADIUS = normalize(22);

const styles = StyleSheet.create({
  stack: { gap: 12 },
  pressed: { opacity: 0.94, transform: [{ scale: 0.99 }] },
  flexText: { flex: 1, minWidth: 0 },

  panelShadow: {
    borderRadius: RADIUS,
    ...Platform.select({
      ios: { shadowColor: '#2A0F45', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 16 },
      android: { elevation: 5 },
    }),
  },
  panel: {
    borderRadius: RADIUS,
    overflow: 'hidden',
    backgroundColor: MFC.purple,
    paddingHorizontal: normalize(18),
    paddingVertical: normalize(16),
    gap: normalize(12),
  },
  panelImage: { borderRadius: RADIUS },

  card: {
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: palette.strokecream,
    backgroundColor: palette.white,
    paddingHorizontal: normalize(18),
    paddingVertical: normalize(16),
    gap: normalize(12),
    ...Platform.select({
      ios: { shadowColor: '#16301F', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.07, shadowRadius: 12 },
      android: { elevation: 2 },
    }),
  },

  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: normalize(34),
    height: normalize(34),
    borderRadius: normalize(11),
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: 'Saveful-Bold', fontSize: normalize(17), lineHeight: normalize(21) },
  module: { fontFamily: 'Saveful-SemiBold', letterSpacing: 0.2 },
  button: {
    minHeight: 44,
    borderRadius: normalize(12),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: normalize(14),
  },
  buttonText: { flexShrink: 1, fontSize: normalize(15) },

  // The number and its words side by side: one line instead of two.
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  figure: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  figureValue: { fontFamily: 'Saveful-Bold', fontSize: normalize(36), lineHeight: normalize(42), letterSpacing: -0.6 },
  figureUnit: { fontFamily: 'Saveful-SemiBold', fontSize: normalize(16) },
  heroLabel: { flex: 1, minWidth: 0, lineHeight: normalize(18) },

  barTrack: {
    height: normalize(8),
    borderRadius: normalize(4),
    backgroundColor: ON_PURPLE.faint,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: normalize(4), backgroundColor: ON_PURPLE.redirected },
  legendRow: { flexDirection: 'row', gap: 12, marginTop: -normalize(2) },
  legend: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendValue: { fontFamily: 'Saveful-Bold' },

  statRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingTop: normalize(12),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: palette.strokecream,
  },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', gap: 1 },
  statValue: { fontFamily: 'Saveful-Bold', fontSize: normalize(20), lineHeight: normalize(25) },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: palette.strokecream },
});
