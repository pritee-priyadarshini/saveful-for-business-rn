import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { IN_APP_PLANS_ENABLED } from '@/config/features';
import { subscriptionsService, type ProductModule } from '@/services/subscriptions.service';
import { getUserFriendlyErrorMessage } from '@/utils/apiError';
import { useAppContext } from '@/store/AppContext';
import { selectCanManageBilling, useSubscriptionStore } from '@/store/subscriptionStore';
import { palette } from '@/theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';
import { getSubscriptionRoute, type SubscriptionRoute } from '@/utils/subscriptionAccess';
import { isModuleOffered, MODULE_LABEL } from '@/utils/moduleAccess';
import {
  MODULE_FALLBACK_COPY,
  MODULE_THEME,
  planCardCopy,
} from '@/screens/subscription/singleSitePlans';
import { PlanTick } from './PlanCardParts';

/** The same artwork as each module's Home card, so the sheet reads as "that card". */
const MODULE_ART: Record<ProductModule, number> = {
  MFC: require('../../../assets/newmfc/make-food-count-home.png'),
  CONNECT: require('../../../assets/newmfc/saveful-connect-home.png'),
};

/** Ticks shown in the sheet — enough to explain the module, not the whole plan card. */
const UPSELL_TICK_COUNT = 4;

/** The website's plans page: plans are bought there, not in the app. */
export const WEBSITE_PLANS_URL = 'https://enterprise.saveful.app/business/plans';

/**
 * Sheet copy from the client's upsell design. Make Food Count is verbatim; Saveful
 * Connect mirrors it for organisations on Make Food Count only.
 */
const UPSELL_COPY: Record<
  ProductModule,
  {
    description: string;
    ticks: string[];
    together: string;
    request: { title: string; body: string };
    admin: { title: string; body: string };
  }
> = {
  MFC: {
    description:
      'Easily track food loss across your kitchen operations, understand where it occurs and identify opportunities to reduce costs.',
    ticks: [
      'Simple food loss tracking – no special equipment required',
      'Record overproduction, spoilage, preparation and plate scraps',
      'Identify trends and opportunities to save',
      'Track your improvements over time',
    ],
    together:
      'Add Make Food Count to your existing Saveful Connect plan to track food loss and redirect surplus food in one simple, connected system.',
    request: {
      title: 'Want to use Make Food Count at your site?',
      body: "Send a request to your organisation's admin manager to add Make Food Count to your plan.",
    },
    admin: {
      title: 'Get more from your Saveful plan.',
      body: 'Add Make Food Count to your existing Saveful Connect subscription and bring food loss tracking and surplus food redistribution together.',
    },
  },
  CONNECT: {
    description:
      'Connect with local charities and recovery partners, coordinate collections and see the difference your surplus food makes.',
    ticks: [
      'List and manage surplus food',
      'Connect with charities and recovery partners',
      'Collection notifications and tracking',
      'Track meals created and CO₂e avoided',
    ],
    together:
      'Add Saveful Connect to your existing Make Food Count plan to track food loss and redirect surplus food in one simple, connected system.',
    request: {
      title: 'Want to use Saveful Connect at your site?',
      body: "Send a request to your organisation's admin manager to add Saveful Connect to your plan.",
    },
    admin: {
      title: 'Get more from your Saveful plan.',
      body: 'Add Saveful Connect to your existing Make Food Count subscription and bring food loss tracking and surplus food redistribution together.',
    },
  },
};

/** What the person should do next, given who they are and the in-app purchase policy. */
export function moduleUpsellMessage(params: {
  module: ProductModule;
  offered: boolean;
  canManageBilling: boolean;
}): string {
  const label = MODULE_LABEL[params.module];
  if (!params.offered) return `${label} isn't available for your type of organisation.`;
  if (!params.canManageBilling) return `Ask your organisation admin to add ${label} to your plan.`;
  if (IN_APP_PLANS_ENABLED) return `Add ${label} to your plan to start using it.`;
  // Plans are sold on the website, not in the app — explain, with no buy link.
  // canManageBilling means this person is the admin, so address them directly.
  return `You can add ${label} to your organisation's plan on the Saveful website.`;
}

/**
 * Explains a module the organisation's plan doesn't include.
 * - `sheet`: the body of the bottom sheet (ModuleUpsellSheet)
 * - `inline`: a small card inside a screen (MFC summary, Food Impact "Redistributed")
 *
 * While IN_APP_PLANS_ENABLED is false it never offers a way to buy.
 */
export function ModuleUpsellPanel({
  module,
  variant = 'sheet',
  onClose,
  onOpenPlans,
  closeLabel = 'OK',
  style,
}: {
  module: ProductModule;
  variant?: 'sheet' | 'inline';
  /** Shows a close button (sheet only). */
  onClose?: () => void;
  /** Opens a plans screen; only used while IN_APP_PLANS_ENABLED is true. */
  onOpenPlans?: (route: SubscriptionRoute) => void;
  closeLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { selectedRole } = useAppContext();
  const plans = useSubscriptionStore((s) => s.plans);
  const canManageBilling = selectCanManageBilling();
  const offered = isModuleOffered(selectedRole, module);
  const inline = variant === 'inline';

  const theme = MODULE_THEME[module];
  const label = MODULE_LABEL[module];

  // The org's own plan copy when the catalogue is loaded, else the design copy.
  const copy = useMemo(() => {
    const plan = plans.find((p) => p.module === module && !p.contactSalesOnly);
    if (plan) return planCardCopy(plan);
    const fallback = MODULE_FALLBACK_COPY[module];
    return { ...fallback, ticks: fallback.features, allowances: [] };
  }, [module, plans]);

  const message = moduleUpsellMessage({ module, offered, canManageBilling });
  const upsell = UPSELL_COPY[module];
  const nextStep = canManageBilling ? upsell.admin : upsell.request;
  const [request, setRequest] = useState<{ state: 'idle' | 'sending' | 'sent' | 'error'; message?: string }>({
    state: 'idle',
  });

  const sendRequest = async () => {
    setRequest({ state: 'sending' });
    try {
      const result = await subscriptionsService.requestModule(module);
      setRequest({ state: 'sent', message: result.message });
    } catch (error) {
      setRequest({ state: 'error', message: getUserFriendlyErrorMessage(error, 'We could not send your request. Please try again.') });
    }
  };
  const openWebsitePlans = () => {
    void Linking.openURL(WEBSITE_PLANS_URL);
    onClose?.();
  };
  const plansRoute = getSubscriptionRoute(selectedRole);
  const canAddInApp =
    IN_APP_PLANS_ENABLED && offered && canManageBilling && plansRoute != null && onOpenPlans != null;

  return (
    <View
      style={[
        inline ? [styles.inlineCard, { backgroundColor: theme.tint, borderColor: theme.border }] : styles.sheetBody,
        style,
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.artWrap, inline && styles.artWrapInline, { backgroundColor: theme.tint }]}>
          <Image source={MODULE_ART[module]} style={styles.art} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
        <View style={styles.headerCopy}>
          <View style={[styles.lockPill, { backgroundColor: theme.color }]}>
            <Ionicons name="lock-closed" size={normalize(10)} color={palette.white} />
            <AppText color={palette.white} style={styles.lockText}>
              Not on your plan
            </AppText>
          </View>
          <AppText color={theme.color} style={[styles.title, inline && styles.titleInline]}>
            {label}
          </AppText>
          <AppText color={theme.color} style={styles.tagline}>
            {copy.tagline}
          </AppText>
        </View>
      </View>

      {inline ? null : (
        <>
          <AppText color={palette.midgray} style={styles.description}>
            {upsell.description}
          </AppText>
          <View style={styles.ticks}>
            {upsell.ticks.slice(0, UPSELL_TICK_COUNT).map((tick) => (
              <PlanTick key={tick} label={tick} color={theme.color} />
            ))}
          </View>
          {offered ? (
            <View style={styles.together}>
              <AppText color={theme.color} style={styles.togetherTitle}>
                Even better together.
              </AppText>
              <AppText color={palette.midgray} style={styles.bundleNote}>
                {upsell.together}
              </AppText>
            </View>
          ) : null}
        </>
      )}

      {!inline && offered ? (
        <>
          <View style={[styles.messageBox, { backgroundColor: theme.tint }]}>
            <View style={styles.flex}>
              <AppText color={theme.color} style={styles.nextTitle}>
                {nextStep.title}
              </AppText>
              <AppText color={palette.black} style={styles.nextBody}>
                {request.state === 'sent' || request.state === 'error' ? request.message : nextStep.body}
              </AppText>
            </View>
          </View>

          {canManageBilling ? (
            <Pressable
              onPress={openWebsitePlans}
              style={({ pressed }) => [styles.primary, styles.primaryRow, { backgroundColor: theme.color }, pressed && styles.pressed]}
              accessibilityRole="link"
              accessibilityLabel="View plans and pricing on the Saveful website"
            >
              <AppText color={palette.white} style={styles.primaryText}>
                View plans & pricing
              </AppText>
              <Ionicons name="open-outline" size={normalize(16)} color={palette.white} />
            </Pressable>
          ) : request.state === 'sent' ? null : (
            <Pressable
              onPress={() => void sendRequest()}
              disabled={request.state === 'sending'}
              style={({ pressed }) => [styles.primary, { backgroundColor: theme.color }, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Send request to admin"
            >
              {request.state === 'sending' ? (
                <ActivityIndicator color={palette.white} />
              ) : (
                <AppText color={palette.white} style={styles.primaryText}>
                  Send request to admin
                </AppText>
              )}
            </Pressable>
          )}

          {onClose ? (
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.secondary, { borderColor: theme.color }, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={request.state === 'sent' ? 'Done' : 'Not now'}
            >
              <AppText color={theme.color} style={styles.primaryText}>
                {request.state === 'sent' ? 'Done' : 'Not now'}
              </AppText>
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <View style={[styles.messageBox, inline && styles.messageBoxInline]}>
            <Ionicons name="information-circle-outline" size={normalize(18)} color={palette.stone} />
            <AppText color={palette.black} style={styles.messageText}>
              {message}
            </AppText>
          </View>

          {canAddInApp ? (
            <Pressable
              onPress={() => plansRoute && onOpenPlans?.(plansRoute)}
              style={({ pressed }) => [styles.primary, { backgroundColor: theme.color }, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`Add ${label}`}
            >
              <AppText color={palette.white} style={styles.primaryText}>
                {`Add ${label}`}
              </AppText>
            </Pressable>
          ) : null}

          {onClose && !inline ? (
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                canAddInApp ? styles.secondary : styles.primary,
                canAddInApp ? { borderColor: theme.color } : { backgroundColor: theme.color },
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
            >
              <AppText color={canAddInApp ? theme.color : palette.white} style={styles.primaryText}>
                {closeLabel}
              </AppText>
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetBody: {
    gap: hp(1.2),
  },
  inlineCard: {
    borderWidth: 1,
    borderRadius: normalize(16),
    padding: wp(4),
    gap: hp(1),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3.5),
  },
  artWrap: {
    width: normalize(92),
    height: normalize(92),
    borderRadius: normalize(18),
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  artWrapInline: {
    width: normalize(64),
    height: normalize(64),
    borderRadius: normalize(14),
  },
  art: {
    width: '100%',
    height: '100%',
  },
  headerCopy: {
    flex: 1,
    gap: hp(0.4),
  },
  lockPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: normalize(999),
    paddingHorizontal: wp(2.2),
    paddingVertical: hp(0.3),
  },
  lockText: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(10),
    textTransform: 'none',
  },
  title: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(21),
    textTransform: 'none',
  },
  titleInline: {
    fontSize: normalize(17),
  },
  tagline: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
  },
  description: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(13.5),
    lineHeight: normalize(19),
    textTransform: 'none',
  },
  ticks: {
    gap: hp(0.7),
  },
  flex: {
    flex: 1,
  },
  together: {
    gap: 2,
  },
  togetherTitle: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(14),
    textTransform: 'none',
  },
  nextTitle: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(14.5),
    lineHeight: normalize(20),
    textTransform: 'none',
  },
  nextBody: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(13.5),
    lineHeight: normalize(19),
    marginTop: 2,
    textTransform: 'none',
  },
  primaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  bundleNote: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(12.5),
    lineHeight: normalize(17),
    textTransform: 'none',
  },
  messageBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: wp(2),
    backgroundColor: palette.creme,
    borderRadius: normalize(12),
    padding: wp(3.5),
  },
  messageBoxInline: {
    backgroundColor: palette.white,
  },
  messageText: {
    flex: 1,
    fontFamily: 'Saveful-SemiBold',
    fontSize: normalize(13.5),
    lineHeight: normalize(19),
    textTransform: 'none',
  },
  primary: {
    minHeight: normalize(48),
    borderRadius: normalize(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: {
    minHeight: normalize(48),
    borderRadius: normalize(12),
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(15),
    textTransform: 'none',
  },
  pressed: {
    opacity: 0.85,
  },
});
