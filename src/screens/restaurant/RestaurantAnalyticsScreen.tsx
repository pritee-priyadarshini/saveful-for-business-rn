import React from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  ImageSourcePropType,
  useWindowDimensions,
  ActivityIndicator,
  RefreshControl,
  type ViewStyle,
} from 'react-native';
import { LineChart } from 'react-native-chart-kit';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '../../components/AppText';
import { Screen } from '../../components/Screen';
import { HeroHeader } from '../../components/HeroHeader';
import { Skeleton } from '../../components/Skeleton';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { useBottomTabPadding, useSafeBottomPadding } from '@/hooks/useBottomTabPadding';
import { useImpactAnalytics } from '@/hooks/useImpactAnalytics';
import { ImpactDateFilter, ImpactPeriodChips } from '@/components/ImpactDateFilter';
import { InsightsHubCards, mfcRangeFor } from '@/components/insights/InsightsHubCards';
import { useMfcInsightsStore } from '@/store/mfcInsightsStore';
import { ImpactSiteSelector } from '@/components/ImpactSiteSelector';
import { SpecificFoodSavings } from '@/components/SpecificFoodSavings';
import { DonationRecipients } from '@/components/DonationRecipients';
import { ImpactReportDownload } from '@/components/ImpactReportDownload';
import { useAppContext } from '../../store/AppContext';
import { selectCanManageBilling, useSubscriptionStore } from '@/store/subscriptionStore';
import {
  canDownloadImpactReports,
  canShowDonationRecipients,
  canShowSpecificFoodSavings,
} from '@/utils/impactAccess';
import { showSubscriptionRequiredPrompt } from '@/utils/subscriptionAccess';
import { isSiteScopedImpactUser } from '@/utils/impactSites';
import { useAuthStore } from '@/store/authStore';
import { useNavigation } from '@react-navigation/native';
import { useConsolidatedAccess } from '@/hooks/useConsolidatedAccess';
import type { ImpactFilter } from '@/store/impactStore';
import type { ChartMetricKey, ImpactDisplayStats } from '@/utils/impactData';
import { toLineChartDatasets } from '@/utils/impactData';

import { palette } from '@/theme/colors';
import { elevation } from '@/theme/elevation';
import { hp, normalize, useResponsiveLayout, wp } from '@/utils/responsive';
import { buildDashboardShellStyles, dashboardChartWidth } from '@/utils/dashboardAdaptive';

const ANALYTICS_ICONS = {
  redistributed: require('../../../assets/placeholder/veggie_basket_icon.png'),
  meals: require('../../../assets/placeholder/cutlery_icon.png'),
  co2: require('../../../assets/placeholder/co2_green_icon.png'),
  money: require('../../../assets/placeholder/money_icon.png'),
  collections: require('../../../assets/placeholder/truck_icon.png'),
  charities: require('../../../assets/placeholder/charity_green.png'),
  people: require('../../../assets/placeholder/people_icon.png'),
  animals: require('../../../assets/placeholder/cow_front.png'),
  foodPeople: require('../../../assets/placeholder/storage_box_green.png'),
  foodAnimals: require('../../../assets/placeholder/storage_box_orange.png'),
  rating: require('../../../assets/placeholder/rating_icon.png'),
};

const formatNumber = (value: number) => value.toLocaleString('en-US');

type TimeRange = 'week' | 'month' | 'year';
type ImpactMetric = 'foodRedistributed' | 'mealsCreated' | 'co2Avoided' | 'collectionsCompleted';

const METRIC_TO_CHART: Record<ImpactMetric, ChartMetricKey> = {
  foodRedistributed: 'food',
  mealsCreated: 'meals',
  co2Avoided: 'co2',
  collectionsCompleted: 'collections',
};

function formatRating(rating: number | null): string {
  return rating != null ? `${rating}/5` : '—';
}

const TIME_RANGES: { key: TimeRange; label: string }[] = [
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

const IMPACT_METRICS: { key: ImpactMetric; label: string; suffix?: string }[] = [
  { key: 'foodRedistributed', label: 'Food', suffix: 'kg' },
  { key: 'mealsCreated', label: 'Meals' },
  { key: 'co2Avoided', label: 'CO₂', suffix: 'kg' },
  { key: 'collectionsCompleted', label: 'Collections' },
];

const chartConfig = {
  backgroundGradientFrom: palette.white,
  backgroundGradientTo: palette.white,
  decimalPlaces: 0,
  color: () => palette.kale,
  labelColor: () => palette.midgray,
  fillShadowGradientFrom: palette.middlegreen,
  fillShadowGradientTo: palette.white,
  fillShadowGradientFromOpacity: 0.3,
  fillShadowGradientToOpacity: 0.01,
  strokeWidth: 2,
  propsForDots: {
    r: '5',
    strokeWidth: '0',
    stroke: palette.kale,
    fill: palette.kale,
  },
  propsForBackgroundLines: {
    strokeDasharray: '4 4',
    stroke: '#D8E8DC',
    strokeWidth: 1,
  },
};

export function RestaurantAnalyticsScreen({
  navigation,
  variant = 'tab',
  hub = false,
}: {
  navigation?: any;
  /** `stack` = opened from Manage Sites or the Insights hub (back overlay; same layout as Insights). */
  variant?: 'tab' | 'stack';
  /**
   * Organisations with both modules: the same header and period, then one card per
   * module (Food Tracking, Food Redistribution) instead of the full Saveful Connect page.
   */
  hub?: boolean;
}) {
  useTransparentStatusBar('light');
  const r = useResponsiveLayout();
  const adaptive = React.useMemo(
    // The stack header carries the same title, line and stats as the tab, plus the
    // back button above them: it needs the full height and room for the button,
    // not the short back-and-title header, or its text rides up under the status bar.
    () => buildDashboardShellStyles(r, { heroPhoneHp: variant === 'stack' ? 23 : 22 }),
    [r, variant],
  );
  const tabBottomPadding = useBottomTabPadding(r.isTablet ? 24 : hp(2));
  const stackBottomPadding = useSafeBottomPadding(r.isTablet ? 32 : hp(4));
  const bottomPadding = variant === 'stack' ? stackBottomPadding : tabBottomPadding;
  const { width } = useWindowDimensions();
  const { currentProfile, selectedRole } = useAppContext();
  const authUser = useAuthStore((state) => state.authUser);
  const entitlements = useSubscriptionStore((s) => s.entitlements);
  const showFoodSavings = canShowSpecificFoodSavings(entitlements);
  const showRecipients = canShowDonationRecipients(entitlements);
  const showReportDownload = canDownloadImpactReports(entitlements);
  const stackNavigation = useNavigation<any>();
  const { inGroup: canOpenCollectionsReport } = useConsolidatedAccess();
  const chartWidth = dashboardChartWidth(r, width);

  const [filter, setFilter] = React.useState<ImpactFilter>({ mode: 'all_time' });
  /** null = All sites (client aggregates per-site impact). */
  const [selectedSiteId, setSelectedSiteId] = React.useState<number | null>(null);
  const [range, setRange] = React.useState<TimeRange>('month');
  const [selectedMetric, setSelectedMetric] = React.useState<ImpactMetric>('foodRedistributed');
  const [refreshing, setRefreshing] = React.useState(false);
  const [foodsRefreshNonce, setFoodsRefreshNonce] = React.useState(0);

  const {
    loading,
    chartLoading,
    sitesLoading,
    stats,
    getChartSeries,
    sites,
    selectedSiteLabel,
    reload,
    filterLabel,
  } = useImpactAnalytics({
    filter,
    chartPeriod: range,
    siteId: selectedSiteId,
  });

  // Site staff with one site: always scope Insights to that site (never the organisation).
  const siteScoped = isSiteScopedImpactUser(authUser);
  React.useEffect(() => {
    if (!siteScoped || sites.length !== 1) return;
    const onlySiteId = sites[0].id;
    if (selectedSiteId !== onlySiteId) setSelectedSiteId(onlySiteId);
  }, [siteScoped, sites, selectedSiteId]);

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
      setFoodsRefreshNonce((n) => n + 1);
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const chartSeries = getChartSeries(METRIC_TO_CHART[selectedMetric]);
  const activeMetric = IMPACT_METRICS.find((m) => m.key === selectedMetric)!;

  const renderMetricCard = (
    icon: ImageSourcePropType,
    value: string,
    label: string,
    accent = palette.kale,
    gridItemStyle?: ViewStyle,
  ) => {
    const card = (
      <View style={[styles.metricCard, adaptive.metricCard]}>
        <View style={[styles.metricIconWrap, { backgroundColor: accent === palette.orange ? '#FFF3E4' : '#E8F3EC' }]}>
          <Image source={icon} style={styles.metricIcon} resizeMode="contain" />
        </View>
        <View style={styles.metricContent}>
          <AppText
            variant="bodyBold"
            style={[styles.metricValue, adaptive.metricValue, { color: accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {value}
          </AppText>
          <AppText variant="caption" style={[styles.metricLabel, adaptive.metricLabel]} numberOfLines={2}>
            {label}
          </AppText>
        </View>
      </View>
    );
    if (gridItemStyle) {
      return <View style={gridItemStyle}>{card}</View>;
    }
    return card;
  };

  const renderImpactMetricsSection = (title: string, stats: ImpactDisplayStats) => {
    const progressFillStyles = StyleSheet.create({
      people: { width: `${stats.peoplePercent}%` },
      animals: { width: `${stats.animalPercent}%` },
    });
    const partnersLabel = stats.mode === 'RECEIVER' ? 'Donors' : 'Charities';

    return (
      <View style={styles.section}>
        <AppText variant="bodyBold" style={[styles.sectionTitle, adaptive.sectionTitle]}>
          {title}
        </AppText>

        <View style={styles.metricsGrid}>
          {r.isTablet ? (
            <View style={adaptive.metricsWrap}>
              {renderMetricCard(
                ANALYTICS_ICONS.redistributed,
                `${formatNumber(stats.redistributedKg)} kg`,
                'Redistributed',
                palette.kale,
                adaptive.metricGridItem,
              )}
              {renderMetricCard(
                ANALYTICS_ICONS.meals,
                formatNumber(stats.mealsCreated),
                'Meals created',
                palette.kale,
                adaptive.metricGridItem,
              )}
              {renderMetricCard(
                ANALYTICS_ICONS.co2,
                `${formatNumber(stats.co2AvoidedKg)} kg`,
                'CO₂ avoided',
                palette.kale,
                adaptive.metricGridItem,
              )}
              {renderMetricCard(
                ANALYTICS_ICONS.money,
                `$${formatNumber(stats.foodSavedMoney)}`,
                'Food saved',
                palette.kale,
                adaptive.metricGridItem,
              )}
              {renderMetricCard(
                ANALYTICS_ICONS.collections,
                formatNumber(stats.collectionsCompleted),
                'Collections',
                palette.kale,
                adaptive.metricGridItem,
              )}
              {renderMetricCard(
                ANALYTICS_ICONS.charities,
                formatNumber(stats.partnersSupported),
                partnersLabel,
                palette.kale,
                adaptive.metricGridItem,
              )}
            </View>
          ) : (
            <>
              <View style={styles.metricsRow}>
                {renderMetricCard(
                  ANALYTICS_ICONS.redistributed,
                  `${formatNumber(stats.redistributedKg)} kg`,
                  'Redistributed',
                )}
                {renderMetricCard(
                  ANALYTICS_ICONS.meals,
                  formatNumber(stats.mealsCreated),
                  'Meals created',
                )}
              </View>

              <View style={styles.metricsRow}>
                {renderMetricCard(
                  ANALYTICS_ICONS.co2,
                  `${formatNumber(stats.co2AvoidedKg)} kg`,
                  'CO₂ avoided',
                )}
                {renderMetricCard(
                  ANALYTICS_ICONS.money,
                  `$${formatNumber(stats.foodSavedMoney)}`,
                  'Food saved',
                )}
              </View>

              <View style={styles.metricsRow}>
                {renderMetricCard(
                  ANALYTICS_ICONS.collections,
                  formatNumber(stats.collectionsCompleted),
                  'Collections',
                )}
                {renderMetricCard(
                  ANALYTICS_ICONS.charities,
                  formatNumber(stats.partnersSupported),
                  partnersLabel,
                )}
              </View>
            </>
          )}

          <View style={styles.impactSplitRow}>
            <View style={[styles.splitCard, styles.peopleSplitCard]}>
              <View style={[styles.splitCardHeader, { backgroundColor: '#F0F8F3' }]}>
                <Image source={ANALYTICS_ICONS.people} style={styles.splitBadgeIcon} resizeMode="contain" />
                <AppText variant="caption" style={styles.splitBadgeTextPeople}>
                  For people
                </AppText>
              </View>
              <View style={styles.splitCardBody}>
                <View style={styles.impactValueRow}>
                  <Image source={ANALYTICS_ICONS.foodPeople} style={styles.impactFoodIcon} resizeMode="contain" />
                  <AppText variant="bodyBold" style={[styles.peopleValue, adaptive.peopleValue]} numberOfLines={1} adjustsFontSizeToFit>
                    {formatNumber(stats.peopleKg)} kg
                  </AppText>
                </View>
                <AppText variant="caption" style={[styles.impactSubLabel, adaptive.impactSubLabel]}>
                  Food donated
                </AppText>
                <View style={styles.progressRow}>
                  <View style={styles.progressTrackPeople}>
                    <View style={[styles.progressFillPeople, progressFillStyles.people]} />
                  </View>
                  <AppText variant="caption" style={styles.percentText}>
                    {stats.peoplePercent}%
                  </AppText>
                </View>
              </View>
            </View>

            <View style={[styles.splitCard, styles.animalsSplitCard]}>
              <View style={[styles.splitCardHeader, { backgroundColor: '#FFF6EC' }]}>
                <Image source={ANALYTICS_ICONS.animals} style={styles.splitBadgeIcon} resizeMode="contain" />
                <AppText variant="caption" style={styles.splitBadgeTextAnimals}>
                  For animals
                </AppText>
              </View>
              <View style={styles.splitCardBody}>
                <View style={styles.impactValueRow}>
                  <Image source={ANALYTICS_ICONS.foodAnimals} style={styles.impactFoodIcon} resizeMode="contain" />
                  <AppText variant="bodyBold" style={[styles.animalsValue, adaptive.animalsValue]} numberOfLines={1} adjustsFontSizeToFit>
                    {formatNumber(stats.animalKg)} kg
                  </AppText>
                </View>
                <AppText variant="caption" style={[styles.impactSubLabel, adaptive.impactSubLabel]}>
                  Feed provided
                </AppText>
                <View style={styles.progressRow}>
                  <View style={styles.progressTrackAnimals}>
                    <View style={[styles.progressFillAnimals, progressFillStyles.animals]} />
                  </View>
                  <AppText variant="caption" style={styles.percentText}>
                    {stats.animalPercent}%
                  </AppText>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.ratingCard}>
            <View style={[styles.metricIconWrap, { backgroundColor: '#FFF8E8' }]}>
              <Image source={ANALYTICS_ICONS.rating} style={styles.ratingIcon} resizeMode="contain" />
            </View>
            <View style={styles.metricContent}>
              <AppText variant="bodyBold" style={[styles.metricValue, adaptive.metricValue]}>
                {formatRating(stats.rating)}
              </AppText>
              <AppText variant="caption" style={[styles.metricLabel, adaptive.metricLabel]}>
                Collection rating
              </AppText>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const renderTimeChip = (key: TimeRange, label: string) => {
    const active = range === key;
    return (
      <Pressable
        key={key}
        onPress={() => setRange(key)}
        style={[
          styles.filterChip,
          adaptive.filterChip,
          active ? styles.filterChipActive : styles.filterChipInactive,
        ]}
      >
        <AppText
          variant="bodyBold"
          style={[
            styles.filterChipText,
            adaptive.filterChipText,
            { color: active ? palette.white : palette.stone },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </AppText>
      </Pressable>
    );
  };

  const renderMetricChip = (key: ImpactMetric, label: string) => {
    const active = selectedMetric === key;
    return (
      <Pressable
        key={key}
        onPress={() => setSelectedMetric(key)}
        style={[
          styles.metricChip,
          adaptive.filterChip,
          active ? styles.filterChipActive : styles.filterChipInactive,
        ]}
      >
        <AppText
          variant="bodyBold"
          style={[
            styles.filterChipText,
            adaptive.filterChipText,
            { color: active ? palette.white : palette.stone },
          ]}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {label}
        </AppText>
      </Pressable>
    );
  };

  if (loading && !refreshing) {
    return (
      <Screen scrollable={false} backgroundColor={palette.creme} transparentTop>
        <StatusBar style="light" translucent backgroundColor="transparent" />
        <ScrollView
          contentContainerStyle={[styles.container, { paddingBottom: bottomPadding }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[palette.primary]}
              tintColor={palette.primary}
            />
          }
        >
          <Skeleton width="100%" height={hp(20)} borderRadius={0} />
          <View style={{ padding: wp(5), gap: hp(1.5) }}>
            <Skeleton width="100%" height={normalize(52)} borderRadius={normalize(14)} />
            <Skeleton width="100%" height={hp(28)} borderRadius={normalize(14)} />
            <Skeleton width="100%" height={hp(32)} borderRadius={normalize(14)} />
          </View>
        </ScrollView>
      </Screen>
    );
  }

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
        <HeroHeader
          source={require('../../../assets/placeholder/kale-header.png')}
          height={adaptive.heroHeight}
          style={adaptive.heroBleed}
        >
          <View
            style={[
              styles.heroContent,
              variant === 'stack' && styles.heroContentWithBack,
              adaptive.heroContent,
            ]}
          >
            {variant === 'stack' ? (
              <Pressable
                onPress={() => stackNavigation.goBack()}
                style={({ pressed }) => [
                  styles.heroBackBtnAbsolute,
                  r.isTablet && { left: r.pagePadH, top: 20 },
                  pressed && styles.pressed,
                ]}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="arrow-back" size={22} color={palette.white} />
              </Pressable>
            ) : null}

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
                  Your insights
                </AppText>
                <AppText
                  variant="bodySmall"
                  style={[styles.heroSubtitle, adaptive.heroSubtitle]}
                  numberOfLines={2}
                >
                  See the difference your food savings make.
                </AppText>
              </View>

              <View style={[styles.heroIconCircle, adaptive.heroIconCircle]}>
                <Ionicons name="bar-chart" size={26} color={palette.eggplant} />
              </View>
            </View>

            <View style={[styles.heroStatsPill, adaptive.heroStatsPill]}>
              <Ionicons name="leaf-outline" size={14} color={palette.white} />
              <AppText
                variant="caption"
                style={[styles.heroStatsText, adaptive.heroStatsText]}
                numberOfLines={1}
              >
                {selectedSiteLabel ? `${selectedSiteLabel} · ` : ''}
                {formatNumber(stats.mealsCreated)} meals · {formatNumber(stats.redistributedKg)} kg ·{' '}
                {filterLabel}
              </AppText>
            </View>
          </View>
        </HeroHeader>

        <View style={[styles.mainContent, adaptive.mainContent]}>
          {variant !== 'stack' && !hub ? (
            <Pressable
              style={({ pressed }) => [
                styles.createBtn,
                adaptive.createBtn,
                pressed && styles.pressed,
              ]}
              onPress={() => {
                if (selectedRole === 'restaurant_multi' && !entitlements?.entitled) {
                  showSubscriptionRequiredPrompt({
                    canManageBilling: selectCanManageBilling(),
                  });
                  return;
                }
                navigation?.navigate('Listings', { screen: 'Surplus' });
              }}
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
          ) : null}

          {hub ? (
            <>
              <ImpactPeriodChips filter={filter} onChange={setFilter} />
              <InsightsHubCards
                filter={filter}
                stats={stats}
                refreshNonce={foodsRefreshNonce}
                onOpenTracking={() => {
                  // Open Food Tracking on the same period the hub shows.
                  if (filter.mode === 'all_time') {
                    useMfcInsightsStore.getState().setPreset('all_time');
                  } else {
                    const { from, to } = mfcRangeFor(filter);
                    useMfcInsightsStore.getState().setRange(from, to);
                  }
                  stackNavigation.navigate('MakeFoodCount', { screen: 'MfcFoodImpact' });
                }}
                onOpenRedistribution={() => stackNavigation.navigate('InsightsRedistribution')}
              />
            </>
          ) : (
          <>
          <View style={styles.siteSelectorSlot}>
            <ImpactSiteSelector
              sites={sites}
              selectedSiteId={selectedSiteId}
              onChange={setSelectedSiteId}
              loading={sitesLoading}
              includeAllSites
              label="Site"
            />
          </View>

          <ImpactDateFilter filter={filter} onChange={setFilter} />

          {canOpenCollectionsReport ? (
            <Pressable
              onPress={() => stackNavigation.navigate('ConsolidatedReport')}
              style={({ pressed }) => [styles.reportLink, pressed && { opacity: 0.9 }]}
            >
              <AppText variant="bodyBold">Consolidated Collections report</AppText>
              <Ionicons name="chevron-forward" size={16} color={palette.primary} />
            </Pressable>
          ) : null}

          {renderImpactMetricsSection(
            filter.mode === 'all_time' ? 'All-time impact' : `Impact · ${filterLabel}`,
            stats,
          )}

          <View style={styles.chartCard}>
            <AppText variant="bodyBold" style={[styles.sectionTitle, adaptive.sectionTitle]}>
              Impact over time
            </AppText>

            <View style={styles.filterRow}>
              {TIME_RANGES.map(({ key, label }) => renderTimeChip(key, label))}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.metricFilterRow}
            >
              {IMPACT_METRICS.map(({ key, label }) => renderMetricChip(key, label))}
            </ScrollView>

            <View style={styles.chartContainer}>
              <LineChart
                key={`${range}-${selectedMetric}-${selectedSiteId ?? 'all'}`}
                data={{
                  labels: chartSeries.labels,
                  datasets: toLineChartDatasets(chartSeries.values),
                }}
                width={chartWidth}
                height={hp(24)}
                yAxisSuffix={activeMetric.suffix ? ` ${activeMetric.suffix}` : ''}
                yLabelsOffset={4}
                chartConfig={{
                  ...chartConfig,
                  decimalPlaces:
                    selectedMetric === 'mealsCreated' ||
                    selectedMetric === 'collectionsCompleted'
                      ? 1
                      : 0,
                }}
                bezier
                fromZero
                segments={4}
                withInnerLines
                withOuterLines={false}
                withVerticalLines
                withHorizontalLines
                style={StyleSheet.flatten([
                  styles.chart,
                  chartLoading && styles.chartDimmed,
                ])}
              />
              {chartLoading ? (
                <View style={styles.chartLoadingOverlay}>
                  <ActivityIndicator size="small" color={palette.kale} />
                </View>
              ) : null}
            </View>
          </View>

          {showFoodSavings ? (
            <SpecificFoodSavings
              filter={filter}
              siteId={selectedSiteId}
              peoplePercent={stats.peoplePercent}
              animalPercent={stats.animalPercent}
              refreshNonce={foodsRefreshNonce}
            />
          ) : null}

          {showRecipients ? (
            <DonationRecipients
              filter={filter}
              filterLabel={filterLabel}
              siteId={selectedSiteId}
              mode={stats.mode}
              refreshNonce={foodsRefreshNonce}
            />
          ) : null}

          {showReportDownload ? (
            <ImpactReportDownload
              stats={stats}
              filter={filter}
              filterLabel={filterLabel}
              siteId={selectedSiteId}
              siteLabel={selectedSiteLabel}
              organisationName={currentProfile.organization}
            />
          ) : null}
          </>
          )}
        </View>
      </ScrollView>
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

  heroContentWithBack: {
    paddingTop: normalize(50),
    paddingBottom: hp(2.2),
  },

  heroBackBtnAbsolute: {
    position: 'absolute',
    top: hp(1.5),
    left: wp(5),
    zIndex: 5,
    width: normalize(40),
    height: normalize(40),
    borderRadius: normalize(20),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.18)',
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

  heroIconCircle: {
    width: normalize(52),
    height: normalize(52),
    borderRadius: normalize(26),
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.soft,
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
    // Breathing room between the green header and the first control.
    paddingTop: hp(2.4),
    gap: hp(1.2),
    paddingBottom: hp(0.8),
  },

  siteSelectorSlot: {
    marginBottom: hp(0.5),
  },


  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.white,
    borderRadius: normalize(14),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingVertical: hp(1.4),
    paddingHorizontal: wp(4),
    marginBottom: hp(1),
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

  section: {
    gap: hp(1.2),
  },

  sectionTitle: {
    fontSize: normalize(16),
    lineHeight: normalize(22),
    textTransform: 'none',
    color: palette.black,
    letterSpacing: 0.2,
  },

  metricsGrid: {
    gap: hp(1.2),
  },

  metricsRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  metricCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: palette.white,
    borderRadius: normalize(14),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(2.2),
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2),
    minHeight: normalize(64),
    ...elevation.flat,
  },

  metricIconWrap: {
    width: normalize(36),
    height: normalize(36),
    borderRadius: normalize(18),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  metricIcon: {
    width: normalize(24),
    height: normalize(24),
  },

  metricContent: {
    flex: 1,
    minWidth: 0,
    gap: hp(0.2),
  },

  metricValue: {
    color: palette.kale,
    textTransform: 'none',
    fontSize: normalize(14),
    lineHeight: normalize(18),
  },

  metricLabel: {
    color: palette.midgray,
    textTransform: 'none',
    fontSize: normalize(11),
    lineHeight: normalize(15),
  },

  impactSplitRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  splitCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: palette.white,
    borderRadius: normalize(14),
    borderWidth: 1,
    overflow: 'hidden',
    ...elevation.flat,
  },

  peopleSplitCard: {
    borderColor: '#C8E0D2',
  },

  animalsSplitCard: {
    borderColor: '#FDDBB0',
  },

  splitCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
    paddingHorizontal: wp(3),
    paddingVertical: hp(0.8),
  },

  splitCardBody: {
    paddingHorizontal: wp(3),
    paddingBottom: hp(1.2),
    gap: hp(0.4),
  },

  splitBadgeIcon: {
    width: normalize(16),
    height: normalize(16),
  },

  splitBadgeTextPeople: {
    color: palette.kale,
    textTransform: 'none',
    fontSize: normalize(12),
    lineHeight: normalize(17),
    fontWeight: '600',
  },

  splitBadgeTextAnimals: {
    color: palette.orange,
    textTransform: 'none',
    fontSize: normalize(12),
    lineHeight: normalize(17),
    fontWeight: '600',
  },

  impactValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(1.5),
    marginTop: hp(0.2),
  },

  impactFoodIcon: {
    width: normalize(18),
    height: normalize(18),
  },

  peopleValue: {
    color: palette.kale,
    textTransform: 'none',
    fontSize: normalize(15),
    lineHeight: normalize(20),
    flexShrink: 1,
  },

  animalsValue: {
    color: palette.orange,
    textTransform: 'none',
    fontSize: normalize(15),
    lineHeight: normalize(20),
    flexShrink: 1,
  },

  impactSubLabel: {
    color: palette.midgray,
    textTransform: 'none',
    fontSize: normalize(11),
    lineHeight: normalize(15),
  },

  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2),
    marginTop: hp(0.3),
  },

  progressTrackPeople: {
    flex: 1,
    height: hp(0.8),
    backgroundColor: '#D8E8DC',
    borderRadius: normalize(100),
    overflow: 'hidden',
  },

  progressFillPeople: {
    height: '100%',
    backgroundColor: palette.kale,
    borderRadius: normalize(100),
  },

  progressTrackAnimals: {
    flex: 1,
    height: hp(0.8),
    backgroundColor: '#F8DEC8',
    borderRadius: normalize(100),
    overflow: 'hidden',
  },

  progressFillAnimals: {
    height: '100%',
    backgroundColor: palette.orange,
    borderRadius: normalize(100),
  },

  percentText: {
    color: palette.midgray,
    fontSize: normalize(12),
    lineHeight: normalize(17),
    textTransform: 'none',
    minWidth: wp(9),
    textAlign: 'right',
  },

  ratingCard: {
    alignSelf: 'flex-start',
    minWidth: '48%',
    backgroundColor: palette.white,
    borderRadius: normalize(14),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingVertical: hp(1.1),
    paddingHorizontal: wp(2.5),
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2),
    ...elevation.flat,
  },

  ratingIcon: {
    width: normalize(24),
    height: normalize(24),
  },

  chartCard: {
    backgroundColor: palette.white,
    borderRadius: normalize(16),
    borderWidth: 1,
    borderColor: palette.strokecream,
    paddingHorizontal: wp(3.5),
    paddingVertical: hp(1.3),
    gap: hp(1),
    ...elevation.flat,
  },

  filterRow: {
    flexDirection: 'row',
    gap: wp(2),
  },

  metricFilterRow: {
    flexDirection: 'row',
    gap: wp(2),
    paddingVertical: hp(0.2),
  },

  filterChip: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 7,
    paddingHorizontal: wp(2),
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 34,
  },

  metricChip: {
    minWidth: 0,
    paddingVertical: 7,
    paddingHorizontal: wp(3),
    borderRadius: 16,
    borderWidth: 1,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },

  filterChipActive: {
    backgroundColor: palette.eggplant,
    borderColor: palette.eggplant,
  },

  filterChipInactive: {
    backgroundColor: palette.white,
    borderColor: palette.strokecream,
  },

  filterChipText: {
    fontSize: normalize(12),
    lineHeight: normalize(16),
    textTransform: 'none',
  },

  chartContainer: {
    width: '100%',
    overflow: 'hidden',
    alignItems: 'center',
    minHeight: hp(24),
    justifyContent: 'center',
  },

  chartEmpty: {
    width: '100%',
    minHeight: hp(20),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(4),
  },

  chartEmptyText: {
    color: palette.midgray,
    textAlign: 'center',
    textTransform: 'none',
  },

  chartLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.45)',
  },

  chartDimmed: {
    opacity: 0.55,
  },

  chart: {
    borderRadius: normalize(12),
    marginLeft: -wp(2),
  },

  pressed: {
    opacity: 0.82,
  },
});
