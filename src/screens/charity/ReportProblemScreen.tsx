import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute } from '@react-navigation/native';

import { AppText } from '@/components/AppText';
import { ActionButton as Button, Surface, cc } from '@/components/consolidated/ui';
import { Screen } from '@/components/Screen';
import { StackHeroHeader } from '@/components/StackHeroHeader';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import { useTransparentStatusBar } from '@/hooks/useTransparentStatusBar';
import { consolidatedService } from '@/services/consolidated.service';
import { palette } from '@/theme/colors';
import type { ProblemReason } from '@/types/consolidated';
import { showErrorAlert } from '@/utils/apiError';
import { formatDateInZone, formatKg, formatWindowInZone } from '@/utils/consolidated';
import { normalize } from '@/utils/responsive';

export type ReportProblemParams = {
  claimId: number;
  pointName: string;
  pickupStartAt?: string | null;
  pickupEndAt?: string | null;
  timezone?: string | null;
  totalKg: number;
};

const REASONS: { value: ProblemReason; label: string }[] = [
  { value: 'FOOD_NOT_SUITABLE', label: 'Food isn’t safe or good enough' },
  { value: 'FOOD_NOT_THERE', label: 'Food wasn’t there' },
  { value: 'NO_ACCESS', label: 'Couldn’t get to the pickup point' },
  { value: 'OTHER', label: 'Something else' },
];

const MAX_PHOTOS = 3;

/**
 * A charity tells Saveful support something went wrong with a pickup. By default
 * support then updates the collection; unticking that keeps it a note, and the
 * charity confirms the collection themselves (for minor issues).
 */
export function ReportProblemScreen() {
  useTransparentStatusBar('light');
  const navigation = useNavigation<any>();
  const params = useRoute<any>().params as ReportProblemParams;
  const { submitting, withLock } = useSubmitLock();

  const [reason, setReason] = useState<ProblemReason | null>(null);
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [supportHandles, setSupportHandles] = useState(true);
  const [sent, setSent] = useState<{ supportHandles: boolean } | null>(null);

  const day = formatDateInZone(params.pickupStartAt, params.timezone);
  const window = formatWindowInZone(params.pickupStartAt, params.pickupEndAt, params.timezone);
  const pickupTitle = [params.pointName, day].filter(Boolean).join(', ');
  const needsDetails = reason === 'OTHER' && !details.trim();
  const canSend = reason != null && !needsDetails;

  const addPhotos = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
    });
    if (!result.canceled) {
      setPhotos((current) => [...current, ...result.assets.map((asset) => asset.uri)].slice(0, MAX_PHOTOS));
    }
  };

  const send = () => {
    if (!reason || !canSend) return;
    void withLock(async () => {
      try {
        await consolidatedService.reportProblem(params.claimId, { reason, details, supportHandles, photos });
        setSent({ supportHandles });
      } catch (err) {
        showErrorAlert(err, 'Could not send your report');
      }
    });
  };

  const done = () => {
    // Support is handling it: leave the confirm screen too. Otherwise back to confirm it.
    if (sent?.supportHandles && navigation.getState?.()?.index >= 2) navigation.pop(2);
    else navigation.goBack();
  };

  if (sent) {
    return (
      <Screen scrollable backgroundColor={palette.creme} transparentTop contentStyle={styles.screen}>
        <StackHeroHeader title="Report a problem" />
        <View style={styles.body}>
          <AppText variant="h6" style={styles.thanksTitle}>Thanks for letting us know</AppText>
          <AppText variant="body1">Saveful support has your report and will contact you about this pickup.</AppText>
          <AppText variant="body1">
            {sent.supportHandles
              ? 'You don’t need to confirm the collection. We’ll update it once we’ve spoken.'
              : 'You can now go back and confirm the collection as usual.'}
          </AppText>
          <Surface tone="warn" style={styles.gap4}>
            <AppText variant="bodyBold">{pickupTitle}</AppText>
            <AppText variant="bodySmall" color={DANGER_TEXT}>
              {sent.supportHandles ? 'Problem reported' : 'Problem noted'}
            </AppText>
          </Surface>
          <Button label={sent.supportHandles ? 'Done' : 'Back to confirm collection'} onPress={done} style={styles.cta} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scrollable keyboardAware backgroundColor={palette.creme} transparentTop contentStyle={styles.screen}>
      <StackHeroHeader title="Report a problem" subtitle="Tell Saveful support what went wrong" />
      <View style={styles.body}>
        <Surface tone="tint" style={styles.gap4}>
          <AppText variant="bodyBold">{pickupTitle}</AppText>
          <AppText variant="bodySmall">{`${window}, about ${formatKg(params.totalKg)} kg`}</AppText>
          <AppText variant="meta" color={palette.stone}>We’ll include these pickup details for you.</AppText>
        </Surface>

        <AppText variant="bodyBold" style={styles.heading}>What’s the problem?</AppText>
        <View style={styles.gap8} accessibilityRole="radiogroup">
          {REASONS.map((option) => {
            const selected = reason === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setReason(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.option, selected && styles.optionOn]}
              >
                <View style={[styles.radio, selected && styles.radioOn]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
                <AppText variant="body1" style={styles.flex}>{option.label}</AppText>
              </Pressable>
            );
          })}
        </View>

        <AppText variant="bodyBold" style={styles.heading}>
          {reason === 'OTHER' ? 'Tell us what happened' : 'Tell us what happened (optional)'}
        </AppText>
        <TextInput
          value={details}
          onChangeText={setDetails}
          placeholder="For example, which food and what was wrong"
          placeholderTextColor={palette.stone}
          multiline
          maxLength={1000}
          style={styles.input}
        />

        {photos.length ? (
          <View style={styles.photos}>
            {photos.map((uri, index) => (
              <View key={uri} style={styles.photoWrap}>
                <Image source={{ uri }} style={styles.photo} />
                <Pressable
                  onPress={() => setPhotos((current) => current.filter((_, i) => i !== index))}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove photo ${index + 1}`}
                  style={styles.photoRemove}
                  hitSlop={8}
                >
                  <Ionicons name="close" size={normalize(14)} color={palette.white} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {photos.length < MAX_PHOTOS ? (
          <Button
            label={photos.length ? 'Add another photo' : 'Add a photo'}
            icon="camera-outline"
            variant="secondary"
            onPress={() => void addPhotos()}
          />
        ) : null}

        <Pressable
          onPress={() => setSupportHandles((value) => !value)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: supportHandles }}
          style={[styles.tick, supportHandles && styles.tickOn]}
        >
          <View style={[styles.box, supportHandles && styles.boxOn]}>
            {supportHandles ? <Ionicons name="checkmark" size={normalize(15)} color={palette.white} /> : null}
          </View>
          <View style={styles.flex}>
            <AppText variant="bodyBold">Saveful will update this collection for us</AppText>
            <AppText variant="meta" color={palette.midgray}>
              Untick if it’s minor and you’ll still confirm the collection yourself.
            </AppText>
          </View>
        </Pressable>

        <AppText variant="meta" color={palette.midgray} style={styles.leaveNote}>
          Please leave behind any food you think is unsafe.
        </AppText>
        <Button
          label="Send to Saveful support"
          icon="send-outline"
          onPress={send}
          loading={submitting}
          disabled={!canSend}
        />
      </View>
    </Screen>
  );
}

const DANGER_TEXT = '#9A3412';

const styles = StyleSheet.create({
  screen: { paddingBottom: 48 },
  body: { paddingHorizontal: normalize(16), paddingTop: normalize(4), gap: normalize(12) },
  flex: { flex: 1, minWidth: 0 },
  gap4: { gap: 4 },
  gap8: { gap: 8 },
  heading: { marginTop: normalize(4) },
  thanksTitle: { textTransform: 'none', marginTop: normalize(8) },
  cta: { marginTop: normalize(12) },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: cc.radiusSm,
    borderWidth: 1.5,
    borderColor: cc.hairline,
    backgroundColor: palette.white,
  },
  optionOn: { borderColor: palette.primary },
  radio: {
    width: normalize(20),
    height: normalize(20),
    borderRadius: normalize(10),
    borderWidth: 1.5,
    borderColor: palette.stone,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: palette.primary },
  radioDot: {
    width: normalize(10),
    height: normalize(10),
    borderRadius: normalize(5),
    backgroundColor: palette.primary,
  },
  input: {
    minHeight: normalize(96),
    textAlignVertical: 'top',
    borderWidth: 1.5,
    borderColor: cc.hairline,
    borderRadius: cc.radiusSm,
    padding: 12,
    color: palette.black,
    backgroundColor: palette.white,
  },
  photos: { flexDirection: 'row', gap: 10 },
  photoWrap: { width: normalize(76), height: normalize(76) },
  photo: { width: '100%', height: '100%', borderRadius: cc.radiusSm },
  photoRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: normalize(22),
    height: normalize(22),
    borderRadius: normalize(11),
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: cc.radiusSm,
    borderWidth: 1.5,
    borderColor: cc.hairline,
    backgroundColor: palette.white,
  },
  tickOn: { borderColor: palette.kale, backgroundColor: cc.tint },
  box: {
    width: normalize(24),
    height: normalize(24),
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: palette.kale,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.white,
  },
  boxOn: { backgroundColor: palette.kale },
  leaveNote: { textAlign: 'center', marginTop: normalize(4) },
});
