import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { AppText } from '@/components/AppText';
import { IconBubble, cc } from '@/components/consolidated/ui';
import { useConsolidatedHomeRefresh } from '@/hooks/useConsolidatedHomeRefresh';
import { useRunsConsolidatedCollections } from '@/hooks/useRunsConsolidatedCollections';
import { consolidatedService } from '@/services/consolidated.service';
import { palette } from '@/theme/colors';
import type { CollectionListItem } from '@/types/consolidated';
import { formatDateInZone, formatTimeInZone } from '@/utils/consolidated';
import { normalize } from '@/utils/responsive';

/** A collection a charity has taken on: claimed, collected (item check under way) or completed. */
const CLAIMED_STATUSES = ['CLAIMED', 'AWAITING_ITEM_CHECK', 'COMPLETED'];
/** Completed collections stay in Updates for a week. */
const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

function describe(row: CollectionListItem): { title: string; icon: 'heart-outline' | 'checkmark-circle-outline' | 'clipboard-outline' } {
  const charity = row.claim?.charityName || 'A charity';
  if (row.status === 'COMPLETED') return { title: `Collected by ${charity}`, icon: 'checkmark-circle-outline' };
  if (row.status === 'AWAITING_ITEM_CHECK') return { title: `${charity} collected it — checking items`, icon: 'clipboard-outline' };
  return { title: `${charity} will collect`, icon: 'heart-outline' };
}

/**
 * Updates for consolidated collections the user runs (managers and the host site):
 * who claimed it, then when it was collected. The single listing charities see is
 * not one of the site's own listings, so it never shows up among the claim cards.
 */
export function ConsolidatedUpdatesSection({
  style,
  onCount,
}: {
  style?: StyleProp<ViewStyle>;
  /** How many cards are shown, so the screen can drop its "No updates yet". */
  onCount?: (count: number) => void;
}) {
  const navigation = useNavigation<any>();
  const { runs, loading } = useRunsConsolidatedCollections();
  useConsolidatedHomeRefresh();
  const [rows, setRows] = useState<CollectionListItem[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!runs) {
        setRows([]);
        return undefined;
      }
      let cancelled = false;
      Promise.all([
        consolidatedService.listCollections({ tab: 'active', limit: 20 }).catch(() => ({ items: [] as CollectionListItem[] })),
        consolidatedService.listCollections({ tab: 'past', limit: 20 }).catch(() => ({ items: [] as CollectionListItem[] })),
        consolidatedService.listCollections({ tab: 'overdue', limit: 20 }).catch(() => ({ items: [] as CollectionListItem[] })),
      ]).then(([active, past, overdue]) => {
        if (cancelled) return;
        const now = Date.now();
        const seen = new Set<number>();
        const next = [...overdue.items, ...active.items, ...past.items].filter((row) => {
          if (seen.has(row.id) || !CLAIMED_STATUSES.includes(row.status)) return false;
          seen.add(row.id);
          if (row.status !== 'COMPLETED') return true;
          const at = Date.parse(row.claim?.collectedAt || row.times.pickupEndAt || row.scheduledDate);
          return Number.isFinite(at) && now - at < RECENT_MS;
        });
        setRows(next);
      });
      return () => {
        cancelled = true;
      };
    }, [runs]),
  );

  const visible = !loading && runs ? rows : [];
  useEffect(() => {
    onCount?.(visible.length);
  }, [onCount, visible.length]);

  if (!visible.length) return null;

  return (
    <View style={[styles.wrap, style]}>
      <AppText variant="h8" style={styles.heading}>SHARED COLLECTIONS</AppText>
      {visible.map((row) => {
        const { title, icon } = describe(row);
        const pickup = row.times.pickupStartAt
          ? `pickup ${formatTimeInZone(row.times.pickupStartAt, row.timezone)}`
          : null;
        return (
          <Pressable
            key={row.id}
            onPress={() => navigation.navigate('CollectionDashboard', { collectionId: row.id })}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${title}. ${row.group.name}. Opens the collection`}
          >
            <IconBubble name={icon} />
            <View style={styles.copy}>
              <AppText variant="bodyBold" numberOfLines={2}>{title}</AppText>
              <AppText variant="meta" color={palette.stone} numberOfLines={1}>
                {[row.group.name, formatDateInZone(row.scheduledDate || row.times.pickupStartAt, row.timezone), row.status === 'CLAIMED' ? pickup : null]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={normalize(16)} color={palette.primary} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  heading: { letterSpacing: 0.4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: palette.white,
    borderRadius: normalize(16),
    borderWidth: 1,
    borderColor: cc.hairline,
    padding: normalize(14),
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.92 },
});
