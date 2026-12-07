import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';

import { AppText } from '@/components/AppText';
import {
  MfcCta,
  MfcEmpty,
  MfcNotice,
  MfcSkeleton,
} from '@/components/makeFoodCount/MfcAppUi';
import { Screen } from '@/components/Screen';
import { MFC } from '@/constants/makeFoodCount';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { showConfirmAlert } from '@/store/appAlertStore';
import { makeFoodCountService, readMfcError } from '@/services/makeFoodCount.service';
import { useMakeFoodCountStore } from '@/store/makeFoodCountStore';
import { useMfcRecordsSite } from '@/hooks/useMfcSiteOptions';
import type { FoodRecord } from '@/types/makeFoodCount';
import { formatKg, MFC_SOURCE_LABELS } from '@/utils/makeFoodCountSummary';
import { normalize, useResponsiveLayout } from '@/utils/responsive';

const PAGE_SIZE = 20;

function sourcesLabel(record: FoodRecord): string {
  return record.sources.map((source) => MFC_SOURCE_LABELS[source]).join(', ');
}


/** "Today", "Yesterday", "4 Dec", or "4 Dec 2025" outside this year. */
function dayLabel(date: Date): string {
  const today = new Date();
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** When a draft was started: "Today, 10:42 am". */
function startedAtLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${dayLabel(date)}, ${time}`;
}

/** The day a saved record was recorded: "3 Dec". */
function savedOnLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dayLabel(date);
}

/**
 * Records for the current site, unfinished drafts first. A draft has Continue and Delete;
 * a saved record opens on its Summary. Drafts aren't in any totals until they're saved.
 */
export function RecentRecordsScreen() {
  const layout = useResponsiveLayout();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { submitting, withLock } = useSubmitLock();

  // The site picked in the header (default site first), not the open draft's site:
  // opening a record must not change which site's records are listed.
  const { siteId } = useMfcRecordsSite();

  const [records, setRecords] = useState<FoodRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await makeFoodCountService.listRecords({ siteId: siteId ?? undefined, limit: PAGE_SIZE });
      setRecords(page.items);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(readMfcError(e).message);
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await makeFoodCountService.listRecords({ siteId: siteId ?? undefined, limit: PAGE_SIZE, cursor: nextCursor });
      setRecords((current) => [...current, ...page.items.filter((item) => !current.some((row) => row.id === item.id))]);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setError(readMfcError(e).message);
    } finally {
      setLoadingMore(false);
    }
  };

  const [openingId, setOpeningId] = useState<number | null>(null);

  const open = (record: FoodRecord) =>
    withLock(async () => {
      setError(null);
      setOpeningId(record.id);
      try {
        await openRecord(record);
      } finally {
        setOpeningId(null);
      }
    });

  const openRecord = async (record: FoodRecord) => {
    // Opening a record replaces the open draft, so make sure the server has the draft first.
    const synced = await useMakeFoodCountStore.getState().flushNow();
    if (!synced) {
      const draft = useMakeFoodCountStore.getState();
      if (draft.writeBlocked === 'unpaid') {
        // It can still be saved once Make Food Count is on the plan — keep it.
        setError(draft.lastError);
        return;
      } else if (draft.writeBlocked) {
        // The server will never take that draft from this account (not allowed, or it's gone),
        // so it must not block opening anything else. It stays on the server as it was.
        draft.clearDraft();
      } else if (draft.syncStatus === 'offline') {
        setError("Your current draft hasn't synced yet. Try again once you're back online.");
        return;
      } else {
        setError(draft.lastError ?? "Your current draft couldn't be saved. Open it to check it, then try again.");
        return;
      }
    }
    const detail = await useMakeFoodCountStore.getState().loadRecord(record.id);
    if (!detail) {
      setError(useMakeFoodCountStore.getState().lastError ?? "We couldn't open that record. Please try again.");
      return;
    }
    // Drafts continue recording; finished records open read-only (no "what next?" again).
    if (detail.record.status === 'DRAFT') navigation.navigate('MfcRecord');
    else navigation.navigate('MfcSummary', { mode: 'view' });
  };

  const [deletingId, setDeletingId] = useState<number | null>(null);

  /** Ask first; deleting a draft cannot be undone. */
  const confirmDelete = (record: FoodRecord) => {
    // The app's own confirm modal (same as everywhere else), in its destructive style.
    showConfirmAlert({
      title: 'Delete this draft?',
      message: `${formatKg(record.totals?.totalKg ?? 0)} so far, started ${startedAtLabel(record.recordedAt)}. This can't be undone.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Keep draft',
      destructive: true,
      onConfirm: () => void deleteDraft(record),
    });
  };

  const deleteDraft = async (record: FoodRecord) => {
    setError(null);
    setDeletingId(record.id);
    try {
      await makeFoodCountService.deleteRecord(record.id);
      setRecords((current) => current.filter((row) => row.id !== record.id));
      // The open draft on this phone was the one deleted: start fresh next time.
      if (useMakeFoodCountStore.getState().recordId === record.id) useMakeFoodCountStore.getState().clearDraft();
    } catch (e) {
      const info = readMfcError(e);
      const routeMissing = info.status === 404 && /^Cannot DELETE/i.test(info.message);
      if (info.status === 404 && !routeMissing) {
        // Already gone (deleted on another phone): the list just catches up.
        setRecords((current) => current.filter((row) => row.id !== record.id));
        if (useMakeFoodCountStore.getState().recordId === record.id) useMakeFoodCountStore.getState().clearDraft();
        return;
      }
      setError(
        info.status === 403
          ? `Only people who work at ${record.siteName || 'this site'} can delete its drafts. You can still open it to look at it.`
          : routeMissing
            ? "Deleting drafts needs the latest server update. Please try again after it's deployed."
            : info.message,
      );
    } finally {
      setDeletingId(null);
    }
  };

  const drafts = records.filter((record) => record.status === 'DRAFT');
  const saved = records.filter((record) => record.status !== 'DRAFT');
  const openRow = (record: FoodRecord) => {
    if (!submitting) void open(record);
  };

  return (
    <Screen transparentTop backgroundColor={MFC.page}>
      <View
        style={[
          styles.page,
          { paddingHorizontal: layout.pagePadH, maxWidth: layout.contentMaxWidth, paddingTop: layout.space(16, 20), paddingBottom: layout.space(32, 40) },
        ]}
      >
        {error ? <MfcNotice tone="danger" title={error} /> : null}

        {loading && records.length === 0 ? (
          <>
            <MfcSkeleton lines={2} />
            <MfcSkeleton lines={2} />
          </>
        ) : records.length === 0 && !error ? (
          <MfcEmpty
            icon="document-text-outline"
            title="No records yet"
            body="Records you save or start will show up here."
          />
        ) : (
          <>
            {drafts.length > 0 ? (
              <View style={styles.section}>
                <View>
                  <AppText variant="bodyBold" color={MFC.ink} style={styles.sectionTitle} accessibilityRole="header">
                    Unfinished drafts
                  </AppText>
                  <AppText variant="meta" color={DRAFT_NOTE} style={styles.sectionNote}>
                    Not counted in your totals until you save them
                  </AppText>
                </View>
                {drafts.map((record) => (
                  <DraftCard
                    key={record.id}
                    record={record}
                    opening={openingId === record.id}
                    deleting={deletingId === record.id}
                    disabled={submitting || deletingId != null}
                    onContinue={() => openRow(record)}
                    onDelete={() => confirmDelete(record)}
                  />
                ))}
              </View>
            ) : null}

            {saved.length > 0 ? (
              <View style={styles.section}>
                <AppText variant="bodyBold" color={MFC.ink} style={styles.sectionTitle} accessibilityRole="header">
                  Saved records
                </AppText>
                {saved.map((record) => (
                  <SavedRow
                    key={record.id}
                    record={record}
                    opening={openingId === record.id}
                    onOpen={() => openRow(record)}
                  />
                ))}
              </View>
            ) : null}

            {nextCursor ? (
              <MfcCta label="Load more" variant="secondary" loading={loadingMore} onPress={() => void loadMore()} />
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}

const DRAFT_NOTE = '#94500A';

// ─── Draft: amount so far, who started it, Continue / Delete ────────────────

function DraftCard({
  record,
  opening,
  deleting,
  disabled,
  onContinue,
  onDelete,
}: {
  record: FoodRecord;
  opening: boolean;
  deleting: boolean;
  disabled: boolean;
  onContinue: () => void;
  onDelete: () => void;
}) {
  const totalKg = record.totals?.totalKg ?? 0;
  const sources = sourcesLabel(record);
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <AppText variant="bodyBold" color={MFC.ink} style={styles.flex} numberOfLines={1}>
          {`${formatKg(totalKg)} so far`}
        </AppText>
        <AppText variant="meta" color={MFC.muted}>
          {startedAtLabel(record.recordedAt)}
        </AppText>
      </View>
      {sources ? (
        <AppText variant="meta" color={MFC.muted} numberOfLines={2}>
          {sources}
        </AppText>
      ) : null}
      {record.createdByName ? (
        <AppText variant="meta" color={MFC.muted} numberOfLines={1}>
          {`Started by ${record.createdByName}`}
        </AppText>
      ) : null}
      <View style={styles.actions}>
        <MfcCta
          label="Continue"
          compact
          loading={opening}
          disabled={disabled && !opening}
          onPress={onContinue}
          style={styles.flex}
          accessibilityLabel={`Continue the ${formatKg(totalKg)} draft`}
        />
        <Pressable
          onPress={onDelete}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Delete the ${formatKg(totalKg)} draft`}
          style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed, disabled && !deleting && styles.dimmed]}
        >
          {deleting ? (
            <ActivityIndicator color={MFC.ink} />
          ) : (
            <AppText variant="bodyBold" color={MFC.ink}>
              Delete
            </AppText>
          )}
        </Pressable>
      </View>
    </View>
  );
}

// ─── Saved: amount, sources, day; opens the read-only summary ───────────────

function SavedRow({
  record,
  opening,
  onOpen,
}: {
  record: FoodRecord;
  opening: boolean;
  onOpen: () => void;
}) {
  const totalKg = record.totals?.totalKg ?? 0;
  const sources = sourcesLabel(record);
  const day = savedOnLabel(record.recordedAt);
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${formatKg(totalKg)}, ${sources}, saved ${day}`}
      accessibilityHint="Opens the record summary."
      style={({ pressed }) => [styles.card, styles.savedRow, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.cardTop}>
          <AppText variant="bodyBold" color={MFC.ink} style={styles.flex} numberOfLines={1}>
            {formatKg(totalKg)}
          </AppText>
          <AppText variant="meta" color={MFC.muted}>
            {day}
          </AppText>
        </View>
        {sources ? (
          <AppText variant="meta" color={MFC.muted} numberOfLines={2}>
            {sources}
          </AppText>
        ) : null}
      </View>
      {opening ? (
        <ActivityIndicator color={MFC.purple} />
      ) : (
        <Ionicons name="chevron-forward" size={normalize(16)} color={MFC.purple} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.88 },
  dimmed: { opacity: 0.5 },
  page: {
    width: '100%',
    alignSelf: 'center',
    gap: normalize(20),
  },
  section: { gap: normalize(10) },
  sectionTitle: { fontSize: normalize(17), lineHeight: normalize(22) },
  sectionNote: { fontFamily: 'Saveful-SemiBold', marginTop: 2 },
  card: {
    gap: normalize(3),
    padding: normalize(14),
    backgroundColor: MFC.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: MFC.panelBorder,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: normalize(8),
    marginTop: normalize(10),
  },
  deleteBtn: {
    minWidth: normalize(84),
    paddingHorizontal: normalize(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C9C2D1',
    backgroundColor: MFC.white,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
