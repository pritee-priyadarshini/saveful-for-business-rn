import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/AppText';
import { palette } from '@/theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';
import type { AvailablePlan } from '@/services/subscriptions.service';
import { planPriceForCycle, type UpgradeOffer } from '@/utils/billingHelpers';
import { MODULE_LABEL } from '@/utils/moduleAccess';
import {
  COMPLETE_LIST_HEADING,
  MODULE_THEME,
  UPGRADE_COPY,
  planCardCopy,
  type BillingCycle,
} from '@/screens/subscription/singleSitePlans';
import {
  PlanAllowances,
  PlanCtaButton,
  PlanPill,
  PlanPrice,
  PlanTick,
  planCardStyles,
  planListStyle,
} from './PlanCardParts';
import type { PlanCardAction } from './ModulePlanCard';

/**
 * Full-width Complete Solution card: pitch and price on the left, "Everything
 * in both modules, plus:" on the right (stacked on phones), closing line and
 * CTA underneath.
 *
 * With `upgrade` (the org is on one module) it becomes the upgrade pitch from
 * the plans design: "Recommended upgrade", "Only A$30 more per site/month",
 * the saving against buying both modules, and the org's new total.
 */
export function CompletePlanCard({
  plan,
  cycle,
  action,
  isCurrent,
  twoColumn,
  estimate,
  upgrade,
  style,
}: {
  plan: AvailablePlan;
  cycle: BillingCycle;
  action: PlanCardAction;
  isCurrent?: boolean;
  /** Side-by-side columns — tablets and wide screens. */
  twoColumn?: boolean;
  /** Per-site total for the org, e.g. "3 sites · A$297/month". */
  estimate?: string | null;
  /** The org is on one module: pitch this card as the upgrade. */
  upgrade?: UpgradeOffer | null;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = MODULE_THEME.COMPLETE;
  const copy = planCardCopy(plan);
  const price = planPriceForCycle(plan, cycle);
  const offer = upgrade && !isCurrent ? upgrade : null;
  const badge = isCurrent ? null : offer ? UPGRADE_COPY.completeBadge : plan.badge;
  const ticks = offer?.saving ? [...copy.ticks, UPGRADE_COPY.saving(offer.saving, offer.unit)] : copy.ticks;

  return (
    <View
      style={[
        planCardStyles.card,
        { backgroundColor: theme.tint, borderColor: isCurrent ? theme.color : theme.border },
        isCurrent && styles.current,
        style,
      ]}
    >
      <View style={[styles.columns, twoColumn && styles.columnsRow]}>
        <View style={[styles.column, styles.pitch]}>
          <View style={styles.pills}>
            {isCurrent ? <PlanPill label="Your plan" background={theme.color} /> : null}
            {badge ? <PlanPill label={badge} background={theme.color} /> : null}
          </View>
          <View>
            <AppText color={theme.color} style={planCardStyles.title}>
              {plan.displayName}
            </AppText>
            {offer ? (
              <AppText color={theme.color} style={styles.subtitle}>
                {UPGRADE_COPY.completeSubtitle(MODULE_LABEL[offer.current.module], MODULE_LABEL[offer.missing])}
              </AppText>
            ) : null}
          </View>
          <AppText color={theme.color} style={planCardStyles.tagline}>
            {copy.tagline}
          </AppText>
          {offer ? (
            // "A$99 per site/month | Only A$30 more per site/month"
            <View style={styles.priceSplit}>
              <View style={styles.priceSide}>
                <PlanPrice amount={price.amount} suffix="" color={theme.color} />
                <AppText color={palette.midgray} style={styles.unit}>
                  {offer.unit}
                </AppText>
              </View>
              <View style={[styles.priceDivider, { backgroundColor: theme.border }]} />
              <View style={styles.priceSide}>
                <AppText color={theme.color} style={styles.onlyMore}>
                  {UPGRADE_COPY.onlyMore(offer.extra)}
                </AppText>
                <AppText color={palette.midgray} style={styles.unit}>
                  {offer.unit}
                </AppText>
              </View>
            </View>
          ) : (
            <PlanPrice amount={price.amount} suffix={price.suffix} color={theme.color} />
          )}
          {estimate && !offer ? (
            <AppText color={palette.stone} style={planCardStyles.estimate}>
              {estimate}
            </AppText>
          ) : null}
          <AppText color={palette.midgray} style={planCardStyles.description}>
            {copy.description}
          </AppText>
          <PlanAllowances allowances={copy.allowances} color={theme.color} />
        </View>

        <View style={styles.column}>
          <AppText color={theme.color} style={styles.listHeading}>
            {COMPLETE_LIST_HEADING}
          </AppText>
          <View style={planListStyle}>
            {ticks.map((tick) => (
              <PlanTick key={tick} label={tick} color={theme.color} />
            ))}
          </View>
        </View>
      </View>

      <AppText color={theme.color} style={planCardStyles.closing}>
        {copy.closingLine}
      </AppText>

      {offer && offer.perSite ? (
        <View style={styles.newTotal}>
          <AppText color={palette.midgray} style={styles.newTotalLabel}>
            {UPGRADE_COPY.newTotal(offer.period, offer.sites, offer.perSite)}
          </AppText>
          <View style={styles.newTotalRow}>
            <AppText color={theme.color} style={styles.newTotalAmount}>
              {offer.newTotal}
            </AppText>
            <AppText color={palette.midgray} style={styles.unit}>
              {` per ${offer.period}`}
            </AppText>
          </View>
        </View>
      ) : null}

      <View style={[styles.ctaBlock, twoColumn && styles.ctaBlockWide]}>
        <PlanCtaButton
          label={action.label}
          theme={theme}
          onPress={action.onPress}
          disabled={action.disabled}
        />
        {action.hint ? (
          <AppText color={theme.color} style={planCardStyles.hint}>
            {action.hint}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(15),
    lineHeight: normalize(20),
    textTransform: 'none',
  },
  priceSplit: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: wp(3),
  },
  priceSide: {
    flexShrink: 1,
    justifyContent: 'flex-end',
  },
  priceDivider: {
    width: 1.5,
    borderRadius: 1,
  },
  onlyMore: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(19),
    lineHeight: normalize(24),
    textTransform: 'none',
  },
  unit: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(13),
    textTransform: 'none',
  },
  newTotal: {
    gap: 2,
  },
  newTotalLabel: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(13),
    textTransform: 'none',
  },
  newTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  newTotalAmount: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(22),
    textTransform: 'none',
  },
  current: {
    borderWidth: 2,
  },
  columns: {
    gap: hp(1.6),
  },
  columnsRow: {
    flexDirection: 'row',
    gap: wp(4),
  },
  column: {
    flex: 1,
    gap: hp(1),
  },
  pitch: {
    gap: hp(0.9),
  },
  pills: {
    flexDirection: 'row',
    gap: 6,
  },
  listHeading: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(14),
    textTransform: 'none',
  },
  ctaBlock: {
    gap: hp(0.5),
  },
  ctaBlockWide: {
    alignSelf: 'flex-end',
    minWidth: '45%',
  },
});
