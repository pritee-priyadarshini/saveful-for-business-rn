import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';

import { AppText } from '@/components/AppText';
import { ActionButton as Button } from '@/components/consolidated/ui';
import { Screen } from '@/components/Screen';
import { StackHeroHeader } from '@/components/StackHeroHeader';
import { DeclarationCheckbox } from '@/components/consolidated/DeclarationCheckbox';
import { PendingChangeBanner } from '@/components/consolidated/PendingChangeBanner';
import { Divider, InfoRow, SectionTitle, Surface, cc } from '@/components/consolidated/ui';
import { GuideHeaderRight, GuideTarget, tours, useScreenGuide } from '@/components/guide';
import { normalize } from '@/utils/responsive';
import { PostCollectSurveyModal } from '@/screens/charity/components/postCollectSurveyModal';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { claimsService } from '@/services/claims.service';
import { consolidatedService } from '@/services/consolidated.service';
import { showConfirmAlert } from '@/store/appAlertStore';
import { palette } from '@/theme/colors';
import { showErrorAlert } from '@/utils/apiError';
import { formatKg, formatWindowInZone } from '@/utils/consolidated';
import type { ItemCheckView } from '@/types/consolidated';

/** One item being collected. The charity confirms the whole collection, so there's nothing to edit. */
type Line = {
  id: number;
  name: string;
  qtyKg: number;
  quantityDescription?: string | null;
};

export function PickupCheckScreen() {
  useTransparentStatusBar('light');
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const claimId = Number(route.params?.claimId);
  const { submitting, withLock } = useSubmitLock();
  const [view, setView] = useState<ItemCheckView | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [acceptedDeclaration, setAcceptedDeclaration] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acked, setAcked] = useState(false);
  const [survey, setSurvey] = useState(false);

  // Reloads on focus too: coming back from Report a problem may have changed what this can show.
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    consolidatedService.getItemCheck(claimId).then((next) => {
      if (cancelled) return;
      setView(next);
      setLines(next.items.map((item) => ({
        id: item.masterFoodItemId,
        name: item.name,
        qtyKg: item.qtyKg,
        quantityDescription: item.quantityDescription,
      })));
    }).catch((err) => showErrorAlert(err, 'Could not load items'));
    return () => { cancelled = true; };
  }, [claimId]));

  const submit = () => {
    if (!view) return;
    if (view.pendingChange && !acked) {
      setError('Please confirm the pickup change first.');
      return;
    }
    if (!acceptedDeclaration) {
      setError('Please confirm before submitting.');
      return;
    }
    setError(null);
    void withLock(async () => {
      try {
        await consolidatedService.submitItemCheck(claimId, {
          // Confirming means everything listed was collected and accepted.
          items: lines.map((line) => ({
            masterFoodItemId: line.id,
            acceptedQtyKg: line.qtyKg,
            rejectedQtyKg: 0,
            unavailableQtyKg: 0,
          })),
          declaration: { version: view.declaration.version, accepted: true },
        });
        setSurvey(true);
      } catch (err) {
        showErrorAlert(err, 'Could not submit');
      }
    });
  };

  const totalKg = lines.reduce((sum, line) => sum + line.qtyKg, 0);
  const guide = useScreenGuide(tours.pickupCheckTour, { ready: view != null && !survey });

  return (
    <Screen scrollable backgroundColor={palette.creme} transparentTop contentStyle={styles.screen}>
      <StackHeroHeader
        title="Confirm collection"
        subtitle="Check the food, then confirm you’ve collected it"
        right={<GuideHeaderRight onGuide={guide.start} />}
      />
      {!view ? <ActivityIndicator color={palette.kale} style={styles.loader} /> : (
        <View style={styles.body}>
          <Surface style={styles.gap10}>
            <InfoRow icon="location-outline" label="Pickup location" value={view.pointName} sub={view.pointAddress} />
            <Divider />
            <InfoRow icon="time-outline" label="Pickup window" value={formatWindowInZone(view.pickupStartAt, view.pickupEndAt, view.timezone)} />
          </Surface>

          {view.pendingChange && !acked ? (
            <PendingChangeBanner
              claimId={claimId}
              changeId={view.pendingChange.id}
              summary={view.pendingChange.summary}
              onAcknowledged={() => setAcked(true)}
              onCancelPickup={() => {
                showConfirmAlert({
                  title: 'Cancel pickup?',
                  message: 'This pickup will be cancelled.',
                  confirmLabel: 'Cancel pickup',
                  destructive: true,
                  onConfirm: async () => {
                    try {
                      await claimsService.cancelClaim(claimId);
                      navigation.goBack();
                    } catch (err) {
                      showErrorAlert(err, 'Could not cancel pickup');
                    }
                  },
                });
              }}
            />
          ) : null}

          <GuideTarget id="pickup.summary">
            <SectionTitle title="What you're collecting" />
            <Surface style={styles.list}>
              {lines.map((line, index) => (
                <React.Fragment key={line.id}>
                  {index > 0 ? <Divider /> : null}
                  <View style={styles.itemRow}>
                    <View style={styles.flex}>
                      <AppText variant="bodyBold">{line.name}</AppText>
                      {line.quantityDescription ? (
                        <AppText variant="meta" color={palette.stone}>{line.quantityDescription}</AppText>
                      ) : null}
                    </View>
                    <AppText variant="bodyBold" color={palette.kale}>{formatKg(line.qtyKg)} kg</AppText>
                  </View>
                </React.Fragment>
              ))}
              <View style={[styles.itemRow, styles.totalRow]}>
                <AppText variant="bodyBold">Total</AppText>
                <AppText variant="bodyBold" color={palette.kale}>{formatKg(totalKg)} kg</AppText>
              </View>
            </Surface>
          </GuideTarget>

          {view.problemReport ? (
            <Surface tone="warn" style={styles.gap4}>
              <AppText variant="bodyBold">Problem reported</AppText>
              <AppText variant="bodySmall" color={palette.midgray}>
                Saveful support has your report and will contact you. You don’t need to confirm this
                collection; we’ll update it once we’ve spoken.
              </AppText>
            </Surface>
          ) : (
          <>
          <Pressable
            onPress={() =>
              navigation.navigate('ReportProblem', {
                claimId,
                pointName: view.pointName,
                pickupStartAt: view.pickupStartAt,
                pickupEndAt: view.pickupEndAt,
                timezone: view.timezone,
                totalKg,
              })
            }
            accessibilityRole="link"
            style={styles.reportLink}
            hitSlop={8}
          >
            <AppText variant="bodyBold" color={palette.primary} style={styles.underline}>Report a problem</AppText>
          </Pressable>

          <GuideTarget id="pickup.confirm" style={styles.gap12}>
            <DeclarationCheckbox
              title="Charity declaration"
              declaration={view.declaration}
              checked={acceptedDeclaration}
              onChange={(value) => { setAcceptedDeclaration(value); setError(null); }}
              error={error}
            />
            <Button label="Confirm pickup" icon="checkmark-circle-outline" onPress={submit} loading={submitting} />
          </GuideTarget>
          </>
          )}
        </View>
      )}
      <PostCollectSurveyModal
        visible={survey}
        claimId={claimId}
        businessName={view?.pointName}
        startAtRating
        items={lines.filter((line) => line.qtyKg > 0).map((line) => ({
          id: String(line.id),
          name: line.name,
          quantity: line.qtyKg,
        }))}
        onClose={() => {
          setSurvey(false);
          navigation.goBack();
        }}
        onSubmitted={() => {
          setSurvey(false);
          navigation.goBack();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingBottom: 48 },
  loader: { marginTop: 24 },
  body: { paddingHorizontal: normalize(16), paddingTop: normalize(4), gap: normalize(12) },
  flex: { flex: 1, minWidth: 0 },
  gap4: { gap: 4 },
  gap10: { gap: 10 },
  reportLink: { alignSelf: 'center', paddingVertical: 4 },
  underline: { textDecorationLine: 'underline' },
  gap12: { gap: 12 },
  list: { gap: 10 },
  itemRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  totalRow: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: cc.hairline,
  },
});
