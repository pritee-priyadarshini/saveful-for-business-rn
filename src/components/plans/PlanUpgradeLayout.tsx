import React from 'react';
import { StyleSheet, View } from 'react-native';

import { CurrentPlanCard } from '@/components/CurrentPlanCard';
import type { AvailablePlan, Entitlements } from '@/services/subscriptions.service';
import { formatPlanPrice, fromApiBillingCycle, type UpgradeOffer } from '@/utils/billingHelpers';
import { hp } from '@/utils/responsive';
import type { BillingCycle } from '@/screens/subscription/singleSitePlans';

import { CompletePlanCard } from './CompletePlanCard';
import { ModulePlanCard, type PlanCardAction } from './ModulePlanCard';
import { PlanUpgradeBanner } from './PlanUpgradeBanner';

/**
 * What the org pays now each cycle, for the current-plan summary: its plan's
 * price on the cycle it is billed on, times its billed sites for per-site plans.
 */
export function currentPlanCharge(
  offer: UpgradeOffer,
  entitlements: Entitlements | null | undefined,
  siteCount: number,
): { amount: string; period: 'month' | 'year' } | null {
  const billed = fromApiBillingCycle(entitlements?.billingCycle);
  const unit = billed === 'annual' ? offer.current.priceAnnual : offer.current.priceMonthly;
  if (unit == null) return null;
  const sites = offer.current.isPerSite
    ? Math.max(1, entitlements?.quantity ?? 0, Math.floor(siteCount) || 0)
    : 1;
  return {
    amount: formatPlanPrice(Number(unit) * sites, offer.current.currency),
    period: billed === 'annual' ? 'year' : 'month',
  };
}

/** Upgrade design, top row: the current plan in brief, then the pitch for the missing module. */
export function UpgradeTopRow({
  offer,
  charge,
  sideBySide,
}: {
  offer: UpgradeOffer;
  charge: { amount: string; period: 'month' | 'year' } | null;
  sideBySide: boolean;
}) {
  return (
    <View style={[styles.topRow, sideBySide && styles.row]}>
      {charge ? (
        <CurrentPlanCard compact={charge} style={sideBySide ? styles.summary : null} />
      ) : (
        <CurrentPlanCard style={sideBySide ? styles.summary : null} />
      )}
      <PlanUpgradeBanner offer={offer} style={sideBySide ? styles.banner : null} />
    </View>
  );
}

/**
 * Upgrade design, the plans: the current module first, the other module, then
 * Complete Solution as the recommended upgrade — side by side on wide screens.
 */
export function UpgradeCardsRow({
  offer,
  plans,
  cycle,
  sideBySide,
  actionFor,
  isCurrentPlan,
}: {
  offer: UpgradeOffer;
  plans: AvailablePlan[];
  cycle: BillingCycle;
  sideBySide: boolean;
  actionFor: (plan: AvailablePlan) => PlanCardAction;
  isCurrentPlan: (plan: AvailablePlan) => boolean;
}) {
  const modules = plans.filter(
    (plan) => !plan.contactSalesOnly && plan.module !== 'COMPLETE' && plan.scope === offer.current.scope,
  );
  const ordered = [
    ...modules.filter((plan) => plan.id === offer.current.id),
    ...modules.filter((plan) => plan.id !== offer.current.id),
  ];
  const column = sideBySide ? styles.column : null;

  return (
    <View style={[styles.cards, sideBySide && styles.row]}>
      {ordered.map((plan) => (
        <ModulePlanCard
          key={plan.id}
          plan={plan}
          cycle={cycle}
          action={actionFor(plan)}
          isCurrent={isCurrentPlan(plan)}
          upgradeLayout
          style={column}
        />
      ))}
      <CompletePlanCard
        plan={offer.complete}
        cycle={cycle}
        action={actionFor(offer.complete)}
        isCurrent={isCurrentPlan(offer.complete)}
        upgrade={offer}
        style={column}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: {
    gap: hp(1.2),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  summary: {
    flex: 1,
  },
  banner: {
    flex: 2,
  },
  cards: {
    gap: hp(1.6),
  },
  column: {
    flex: 1,
    minWidth: 0,
  },
});
