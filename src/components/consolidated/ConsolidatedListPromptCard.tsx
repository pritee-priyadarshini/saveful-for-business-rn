import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { IconBubble, cc } from '@/components/consolidated/ui';
import { useRunsConsolidatedCollections } from '@/hooks/useRunsConsolidatedCollections';
import { consolidatedService } from '@/services/consolidated.service';
import { useAuthStore } from '@/store/authStore';
import { palette } from '@/theme/colors';
import type { OpenCollection } from '@/types/consolidated';
import { formatDateInZone, formatTimeInZone } from '@/utils/consolidated';
import { profileSiteIds } from '@/utils/impactSites';
import { hp, normalize, wp } from '@/utils/responsive';

/**
 * Home for a participating site (not running the collection): the next shared
 * collection it can list food for, so a newly scheduled one is seen straight away.
 * Opens List food for that collection.
 */
export function ConsolidatedListPromptCard({ style }: { style?: ViewStyle }) {
  const navigation = useNavigation<any>();
  const authUser = useAuthStore((state) => state.authUser);
  const { runs, loading } = useRunsConsolidatedCollections();
  const [next, setNext] = useState<(OpenCollection & { siteId: number }) | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (loading || runs) {
        setNext(null);
        return undefined;
      }
      const siteIds = profileSiteIds(authUser);
      if (!siteIds.length) return undefined;
      let cancelled = false;
      Promise.all(
        siteIds.map((id) =>
          consolidatedService
            .getOpenCollectionsForSite(id)
            .then((items) => items.map((item) => ({ ...item, siteId: id })))
            .catch(() => [] as (OpenCollection & { siteId: number })[]),
        ),
      )
        .then((rows) => {
          if (cancelled) return;
          // Still to answer, before its deadline; the soonest first.
          const due = rows
            .flat()
            .filter((row) => !row.lateAllowed && !row.respondedNothing)
            .sort((a, b) => Date.parse(a.submissionsCloseAt) - Date.parse(b.submissionsCloseAt));
          setNext(due[0] ?? null);
        });
      return () => {
        cancelled = true;
      };
    }, [authUser, loading, runs]),
  );

  if (loading || runs || !next) return null;

  return (
    <Pressable
      // Straight to List food for this collection (the same screen the collection's "List food" opens).
      onPress={() =>
        navigation.navigate('Tabs', {
          screen: 'Listings',
          params: {
            screen: 'CreateListing',
            params: { consolidatedCollectionId: next.id, consolidatedSiteId: next.siteId },
            initial: false,
          },
        })
      }
      style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Shared collection, ${next.groupName}. List your food`}
    >
      <IconBubble name="basket-outline" />
      <View style={styles.copy}>
        <AppText variant="bodyBold">List food for the shared collection</AppText>
        <AppText variant="meta" color={palette.stone} numberOfLines={2}>
          {`${next.groupName} · ${formatDateInZone(next.scheduledDate || next.handoverStartAt, next.timezone)} · list by ${formatTimeInZone(next.submissionsCloseAt, next.timezone)}`}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={normalize(16)} color={palette.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(3),
    backgroundColor: cc.tint,
    borderWidth: 1,
    borderColor: cc.tintBorder,
    borderRadius: normalize(16),
    paddingHorizontal: wp(4),
    paddingVertical: hp(1.6),
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.92 },
});
