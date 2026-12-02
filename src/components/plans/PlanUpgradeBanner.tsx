import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { palette } from '@/theme/colors';
import { hp, normalize, wp } from '@/utils/responsive';
import { MODULE_LABEL } from '@/utils/moduleAccess';
import type { UpgradeOffer } from '@/utils/billingHelpers';
import { MODULE_THEME, UPGRADE_COPY } from '@/screens/subscription/singleSitePlans';

/** Solid light tints, so the banner reads lilac / mint on the cream page (the card tints are too faint here). */
const BANNER_TINT = { MFC: '#F1E8FB', CONNECT: '#E3F2E8' } as const;

/**
 * "Add Make Food Count for just A$30 more per site / month." — the top-of-screen
 * pitch for an org on one module, in the colour of the module they would gain.
 */
export function PlanUpgradeBanner({ offer, style }: { offer: UpgradeOffer; style?: StyleProp<ViewStyle> }) {
  const theme = MODULE_THEME[offer.missing];
  return (
    <View
      style={[styles.wrap, { backgroundColor: BANNER_TINT[offer.missing], borderColor: theme.border }, style]}
      accessible
      accessibilityRole="summary"
    >
      <View style={[styles.icon, { backgroundColor: palette.white }]}>
        <Ionicons name="trending-up" size={normalize(24)} color={theme.color} />
      </View>
      <View style={styles.copy}>
        <AppText color={theme.color} style={styles.title}>
          {UPGRADE_COPY.bannerTitle(MODULE_LABEL[offer.missing], offer.extra, offer.unit)}
        </AppText>
        <AppText color={palette.midgray} style={styles.body}>
          {UPGRADE_COPY.bannerBody[offer.missing]}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3.5),
    borderWidth: 1,
    borderRadius: normalize(14),
    paddingHorizontal: wp(4),
    paddingVertical: hp(1.4),
  },
  icon: {
    width: normalize(44),
    height: normalize(44),
    borderRadius: normalize(12),
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  title: {
    fontFamily: 'Saveful-Bold',
    fontSize: normalize(15),
    lineHeight: normalize(20),
    textTransform: 'none',
  },
  body: {
    fontFamily: 'Saveful-Regular',
    fontSize: normalize(13),
    lineHeight: normalize(18),
    textTransform: 'none',
  },
});
