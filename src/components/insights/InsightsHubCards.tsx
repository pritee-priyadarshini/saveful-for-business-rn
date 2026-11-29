import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { tabular } from '@/components/consolidated/ui';
import { MFC } from '@/constants/makeFoodCount';
import { makeFoodCountService } from '@/services/makeFoodCount.service';
import type { ImpactFilter } from '@/store/impactStore';
import { buildInsightsQuery, toIsoDate } from '@/store/mfcInsightsStore';
import { palette } from '@/theme/colors';
import type { InsightsOverview } from '@/types/makeFoodCount';
import type { ImpactDisplayStats } from '@/utils/impactData';
import { formatKg } from '@/utils/makeFoodCountSummary';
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

const formatNumber = (value: number) => value.toLocaleString('en-US');

/**
 * Insights for organisations with both modules: one card per module, each with
 * its headline numbers and a way into its full page.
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
      <HubCard
        accent={MFC.purple}
        icon={<Ionicons name="stats-chart" size={normalize(22)} color={palette.white} />}
        title="Food Tracking"
        module="Make Food Count"
        intro="Food recorded across your kitchen operations."
        linkLabel="View food tracking"
        onPress={onOpenTracking}
        footnote="Includes overproduction, spoilage, preparation and plate scraps."
      >
        {mfc.loading && !mfc.overview ? (
          <ActivityIndicator color={MFC.purple} style={styles.loader} />
        ) : mfc.failed && !mfc.overview ? (
          <AppText variant="bodySmall" color={palette.midgray}>
            We couldn’t load your food tracking. Pull down to try again.
          </AppText>
        ) : (
          <View style={styles.statRow}>
            <Stat label="Total recorded" value={formatKg(mfc.overview?.recordedKg ?? 0)} />
            <Stat label="Redirected" value={formatKg(mfc.overview?.recoveredKg ?? 0)} />
          </View>
        )}
      </HubCard>

      <HubCard
        accent={palette.kale}
        icon={<MaterialCommunityIcons name="hand-heart-outline" size={normalize(24)} color={palette.white} />}
        title="Food Redistribution"
        module="Saveful Connect"
        intro="Food redirected and the impact you’ve created."
        linkLabel="View food redistribution"
        onPress={onOpenRedistribution}
      >
        <View style={styles.statRow}>
          <Stat label="Redirected" value={`${formatNumber(stats.redistributedKg)} kg`} />
          <Stat label="Meals created" value={formatNumber(stats.mealsCreated)} />
        </View>
        <View style={styles.statRow}>
          <Stat label="Collections" value={formatNumber(stats.collectionsCompleted)} />
          <Stat label={partnersLabel} value={formatNumber(stats.partnersSupported)} />
        </View>
      </HubCard>
    </View>
  );
}

function HubCard({
  accent,
  icon,
  title,
  module,
  intro,
  linkLabel,
  onPress,
  footnote,
  children,
}: {
  accent: string;
  icon: React.ReactNode;
  title: string;
  module: string;
  intro: string;
  linkLabel: string;
  onPress: () => void;
  footnote?: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${module}. ${linkLabel}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: accent }]}>{icon}</View>
        <View style={styles.headCopy}>
          <AppText variant="bodyBold" color={accent} style={styles.title} numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="bodySmall" color={accent} numberOfLines={1}>
            {module}
          </AppText>
        </View>
        <View style={styles.chevron}>
          <Ionicons name="chevron-forward" size={normalize(16)} color={accent} />
        </View>
      </View>

      <AppText variant="bodySmall" color={palette.midgray}>
        {intro}
      </AppText>

      {children}

      {footnote ? (
        <AppText variant="meta" color={palette.midgray}>
          {footnote}
        </AppText>
      ) : null}

      <View style={styles.link}>
        <AppText variant="bodyBold" color={accent} style={styles.linkText}>
          {linkLabel}
        </AppText>
        <Ionicons name="chevron-forward" size={normalize(14)} color={accent} />
      </View>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <AppText variant="bodySmall" color={palette.midgray}>
        {label}
      </AppText>
      <AppText variant="bodyBold" color={palette.black} style={[styles.statValue, tabular]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14 },
  card: {
    borderRadius: normalize(18),
    borderWidth: 1,
    borderColor: palette.strokecream,
    backgroundColor: palette.white,
    padding: normalize(16),
    gap: 12,
    ...Platform.select({
      ios: { shadowColor: palette.black, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  pressed: { opacity: 0.9 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: {
    width: normalize(44),
    height: normalize(44),
    borderRadius: normalize(13),
    alignItems: 'center',
    justifyContent: 'center',
  },
  headCopy: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Saveful-Bold', fontSize: normalize(18) },
  chevron: {
    width: normalize(30),
    height: normalize(30),
    borderRadius: normalize(15),
    backgroundColor: palette.creme,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statRow: { flexDirection: 'row', gap: 12 },
  stat: { flex: 1, minWidth: 0, gap: 2 },
  statValue: { fontSize: normalize(20) },
  loader: { alignSelf: 'flex-start', marginVertical: 8 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  linkText: { fontSize: normalize(15) },
});
