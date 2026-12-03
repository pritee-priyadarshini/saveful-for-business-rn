import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { MFC } from '@/constants/makeFoodCount';
import { palette } from '@/theme/colors';
import { normalize } from '@/utils/responsive';

/** Saveful eggplant, on every Make Food Count screen; the page beneath is the brand cream. */
const HEADER_BG = palette.eggplant;
/** Breathing room under the status bar and below the row, so the bar never feels cramped. */
const HEADER_GAP_TOP = 6;

type Props = {
  title?: string;
  /** The page within Make Food Count, under the title (e.g. "Food Tracking"). */
  subtitle?: string | null;
  /** Current site, shown on the right. */
  siteName?: string | null;
  /** Opens the site switcher. Without it the site name is plain text. */
  onSitePress?: () => void;
  /** False at the root of a tab (e.g. Insights, for Make Food Count only plans): nothing to go back to. */
  showBack?: boolean;
};

/**
 * Compact top bar for Make Food Count: back, title and site on one 56pt row.
 * Eggplant bar with a white title; the controls sit on white so they read as buttons.
 */
export function MfcHeader({ title = 'Make Food Count', subtitle, siteName, onSitePress, showBack = true }: Props) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const site = siteName?.trim();

  // The first Make Food Count screen has nothing under it in its own stack: leave the flow.
  const onBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.getParent()?.goBack();
  };

  const siteContent = site ? (
    <>
      <Ionicons name="location" size={normalize(13)} color={MFC.purple} />
      <AppText variant="meta" color={MFC.purple} numberOfLines={1} style={styles.siteText}>
        {site}
      </AppText>
      {onSitePress ? <Ionicons name="chevron-down" size={normalize(13)} color={MFC.purple} /> : null}
    </>
  ) : null;

  return (
    <>
      <StatusBar style="light" translucent backgroundColor="transparent" />
      <View style={[styles.bar, { paddingTop: insets.top + HEADER_GAP_TOP }]}>
        <View style={styles.row}>
          {showBack ? (
          <Pressable
            onPress={onBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={normalize(24)} color={palette.white} />
          </Pressable>
          ) : null}
          <View style={styles.titleBlock}>
            <AppText variant="bodyBold" color={palette.white} style={styles.title} numberOfLines={1} accessibilityRole="header">
              {title}
            </AppText>
            {subtitle ? (
              <AppText variant="bodySmall" color="rgba(255,255,255,0.82)" style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {site && onSitePress ? (
            <Pressable
              onPress={onSitePress}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Site: ${site}. Change site`}
              style={({ pressed }) => [styles.site, pressed && styles.pressed]}
            >
              {siteContent}
            </Pressable>
          ) : site ? (
            <View style={styles.site} accessible accessibilityLabel={`Site: ${site}`}>
              {siteContent}
            </View>
          ) : null}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: HEADER_BG,
    paddingBottom: 4,
  },
  row: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: normalize(16),
  },
  // A plain white arrow on the eggplant bar; the 44pt box keeps it easy to tap.
  back: {
    width: 44,
    height: 44,
    marginLeft: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Saveful-Bold', fontSize: normalize(17) },
  subtitle: { fontFamily: 'Saveful-SemiBold', fontSize: normalize(13), marginTop: -1 },
  site: {
    maxWidth: '46%',
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: MFC.white,
  },
  siteText: { flexShrink: 1, fontFamily: 'Saveful-SemiBold' },
  pressed: { opacity: 0.75 },
});
