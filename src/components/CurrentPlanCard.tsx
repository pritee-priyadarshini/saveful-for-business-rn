import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { palette } from '@/theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';
import { selectCanManageBilling, useSubscriptionStore } from '@/store/subscriptionStore';
import { billingCycleLabel, formatBillingDate } from '@/utils/billingHelpers';
import { usePlanCancellation } from '@/hooks/usePlanCancellation';
import { MODULE_LABEL, missingModule, PRODUCT_MODULES } from '@/utils/moduleAccess';
import { MODULE_THEME } from '@/screens/subscription/singleSitePlans';

const ACCENT = palette.kale;

function statusPill(status: string | null, trialEndsAt: string | null) {
  const upper = String(status ?? '').toUpperCase();
  if (upper === 'TRIALING') {
    const ends = formatBillingDate(trialEndsAt);
    return { label: 'Free trial', tone: '#E8F6EC', text: ACCENT, detail: ends ? `Trial ends ${ends}` : null };
  }
  if (upper === 'PAST_DUE') {
    return {
      label: 'Payment due',
      tone: '#FDECEC',
      text: palette.danger,
      detail: 'Update your card to keep your plan active.',
    };
  }
  return { label: 'Active', tone: '#E8F6EC', text: ACCENT, detail: null };
}

/**
 * The plan the organisation is already on. Without this the plans screen reads
 * as a fresh purchase flow to someone who has already bought.
 */
export function CurrentPlanCard({
  showActions = true,
  compact,
  style,
}: {
  showActions?: boolean;
  /**
   * The upgrade design's small summary: name, sites and billing, and what the org
   * pays each cycle. Status, renewal and cancel stay underneath, smaller.
   */
  compact?: { amount: string; period: 'month' | 'year' } | null;
  style?: StyleProp<ViewStyle>;
}) {
  const entitlements = useSubscriptionStore((s) => s.entitlements);
  const canManageBilling = selectCanManageBilling();
  const { cancelPlan, resumePlan, canCancel, canResume, busy } = usePlanCancellation();

  if (!entitlements?.entitled || !entitlements.billingRequired) return null;

  const name =
    entitlements.planDisplayName || entitlements.planName || 'Your plan';
  const pill = statusPill(entitlements.status, entitlements.trialEndsAt);
  const missing = missingModule(entitlements);

  const meta: string[] = [];
  if (entitlements.billingCycle) {
    meta.push(`Billed ${billingCycleLabel(entitlements.billingCycle)}`);
  }
  if (entitlements.quantity != null && entitlements.quantity > 0) {
    meta.push(`${entitlements.quantity} ${entitlements.quantity === 1 ? 'site' : 'sites'}`);
  }

  const periodEnd = formatBillingDate(entitlements.currentPeriodEnd);
  const planModule = entitlements.planModule ?? (entitlements.modules.length === 1 ? entitlements.modules[0] : 'COMPLETE');
  const accent = MODULE_THEME[planModule].color;
  const renewLine = entitlements.cancelAtPeriodEnd
    ? periodEnd
      ? `Access ends ${periodEnd}`
      : 'Cancels at the end of this period'
    : periodEnd
      ? `Renews ${periodEnd}`
      : null;

  const action =
    showActions && canManageBilling && entitlements.hasBillingAccount && (canCancel || canResume) ? (
      <Pressable
        style={styles.actionBtn}
        onPress={canResume ? resumePlan : cancelPlan}
        disabled={busy}
        accessibilityRole="button"
      >
        <AppText style={[styles.actionText, canResume ? styles.resumeText : styles.cancelText]}>
          {canResume ? 'Resume plan' : 'Cancel plan'}
        </AppText>
      </Pressable>
    ) : null;

  if (compact) {
    const sites = entitlements.quantity != null && entitlements.quantity > 0 ? entitlements.quantity : null;
    const summary = [
      sites ? `${sites} ${sites === 1 ? 'site' : 'sites'}` : null,
      // "Monthly billing" / "Yearly billing", as in the design.
      entitlements.billingCycle
        ? `${billingCycleLabel(entitlements.billingCycle).replace(/^./, (c) => c.toUpperCase())} billing`
        : null,
    ]
      .filter(Boolean)
      .join(' - ');
    return (
      <View style={[styles.compactWrap, { borderColor: MODULE_THEME[planModule].border, backgroundColor: MODULE_THEME[planModule].tint }, style]}>
        <View style={styles.compactRow}>
          <View style={styles.headCopy}>
            <AppText color={palette.stone} style={styles.compactEyebrow}>
              Your current plan
            </AppText>
            <AppText color={accent} style={styles.compactName}>
              {name}
            </AppText>
            {summary ? (
              <AppText color={palette.midgray} style={styles.compactMeta}>
                {summary}
              </AppText>
            ) : null}
          </View>
          <View style={[styles.compactDivider, { backgroundColor: MODULE_THEME[planModule].border }]} />
          <View>
            <AppText color={accent} style={styles.compactAmount}>
              {compact.amount}
            </AppText>
            <AppText color={palette.midgray} style={styles.compactMeta}>
              {`per ${compact.period}`}
            </AppText>
          </View>
        </View>
        {pill.detail || renewLine ? (
          <AppText color={pill.detail ? pill.text : palette.midgray} style={[styles.hint, styles.noCaps]}>
            {pill.detail ?? renewLine}
          </AppText>
        ) : null}
        {action}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.headRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="checkmark-circle" size={normalize(20)} color={ACCENT} />
        </View>
        <View style={styles.headCopy}>
          <AppText color={palette.stone} style={styles.eyebrow}>
            Your current plan
          </AppText>
          <AppText color={palette.black} style={styles.planName}>
            {name}
          </AppText>
        </View>
        <View style={[styles.pill, { backgroundColor: pill.tone }]}>
          <AppText style={[styles.pillText, { color: pill.text }]}>{pill.label}</AppText>
        </View>
      </View>

      {/* Which modules the plan includes — "Make Food Count · Saveful Connect". */}
      {entitlements.modules.length ? (
        <View style={styles.chips}>
          {PRODUCT_MODULES.filter((module) => entitlements.modules.includes(module)).map((module) => (
            <View
              key={module}
              style={[styles.chip, { backgroundColor: MODULE_THEME[module].tint, borderColor: MODULE_THEME[module].border }]}
            >
              <AppText color={MODULE_THEME[module].color} style={styles.chipText}>
                {MODULE_LABEL[module]}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {missing ? (
        <AppText color={palette.midgray} style={styles.detail}>
          {`${MODULE_LABEL[missing]} isn't in your plan. Complete Solution includes both.`}
        </AppText>
      ) : null}

      {pill.detail ? (
        <AppText color={pill.text} style={styles.detail}>
          {pill.detail}
        </AppText>
      ) : null}

      {meta.length || renewLine ? (
        <AppText color={palette.midgray} style={styles.meta}>
          {[...meta, renewLine].filter(Boolean).join(' · ')}
        </AppText>
      ) : null}

      <AppText color={palette.midgray} style={styles.hint}>
        {entitlements.cancelAtPeriodEnd
          ? 'Resume below to keep your plan, or choose a different plan to start again.'
          : 'Choose a different plan below to upgrade or change your subscription.'}
      </AppText>

      {showActions && canManageBilling && !entitlements.hasBillingAccount ? (
        // Set up by Saveful directly: no self-serve cancel, which would end it immediately.
        <AppText color={palette.midgray} style={styles.hint}>
          This plan is managed by Saveful. Contact Saveful support to change or cancel it.
        </AppText>
      ) : null}

      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  compactWrap: {
    borderWidth: 1,
    borderRadius: normalize(14),
    paddingHorizontal: wp(4),
    paddingVertical: hp(1.3),
    gap: hp(0.5),
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(4),
  },
  compactEyebrow: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(12),
    textTransform: 'none',
  },
  compactName: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(17),
    textTransform: 'none',
  },
  compactDivider: {
    width: 1.5,
    alignSelf: 'stretch',
    borderRadius: 1,
  },
  compactMeta: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(12.5),
    textTransform: 'none',
  },
  noCaps: {
    textTransform: 'none',
  },
  compactAmount: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(22),
    textTransform: 'none',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: wp(1.5),
  },
  chip: {
    borderWidth: 1,
    borderRadius: normalize(999),
    paddingHorizontal: wp(2.5),
    paddingVertical: hp(0.3),
  },
  chipText: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(11),
    textTransform: 'none',
  },
  wrap: {
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: normalize(16),
    paddingHorizontal: wp(4),
    paddingVertical: hp(1.6),
    marginBottom: hp(1.6),
    gap: hp(0.6),
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2.5),
  },
  iconWrap: {
    width: normalize(34),
    height: normalize(34),
    borderRadius: normalize(17),
    backgroundColor: '#E8F6EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(10.5),
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  planName: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(17),
  },
  pill: {
    borderRadius: normalize(20),
    paddingHorizontal: wp(2.8),
    paddingVertical: hp(0.4),
  },
  pillText: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(10.5),
  },
  detail: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(12),
  },
  meta: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(12),
  },
  hint: {
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(11.5),
    lineHeight: normalize(16),
  },
  actionBtn: {
    alignSelf: 'flex-start',
    minHeight: normalize(32),
    justifyContent: 'center',
    paddingVertical: hp(0.3),
  },
  actionText: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(13),
    textTransform: 'none',
  },
  cancelText: {
    color: palette.danger,
  },
  resumeText: {
    color: ACCENT,
  },
});
