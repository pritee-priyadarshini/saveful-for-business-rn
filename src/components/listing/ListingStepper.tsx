import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { palette } from '@/theme/colors';
import { hp, normalize, useResponsiveLayout, wp } from '@/utils/responsive';

type ListingStepperProps<Id extends number> = {
  steps: readonly { id: Id; title: string }[];
  current: Id;
  /** Called for a step the user has already reached; later steps can't be tapped. */
  onSelect: (id: Id) => void;
  /** Fill for reached dots and lines. */
  accent?: string;
};

const IDLE = '#8D8D8D';
const LINE = normalize(3);

/**
 * Numbered dots joined by lines, each with its title centred underneath.
 * Every dot sits in a fixed-width column with its label, so a label is always centred on its circle.
 * The lines run between the columns and reach back under the column padding to touch each dot.
 */
export function ListingStepper<Id extends number>({
  steps,
  current,
  onSelect,
  accent = palette.kale,
}: ListingStepperProps<Id>) {
  const { isTablet } = useResponsiveLayout();
  const dot = isTablet ? 28 : wp(7.2);
  const column = isTablet ? 120 : wp(24);
  const reach = (column - dot) / 2;

  return (
    <View style={[styles.row, isTablet && styles.rowTablet]}>
      {steps.map((entry, index) => {
        const reached = current >= entry.id;
        return (
          <React.Fragment key={entry.id}>
            <View style={[styles.column, { width: column }]}>
              <Pressable
                onPress={() => (entry.id <= current ? onSelect(entry.id) : undefined)}
                accessibilityRole="button"
                accessibilityLabel={`Step ${entry.id}, ${entry.title}`}
                accessibilityState={{ selected: current === entry.id, disabled: entry.id > current }}
                style={[
                  styles.dot,
                  { width: dot, height: dot, borderRadius: dot / 2 },
                  reached && { backgroundColor: accent, borderColor: accent },
                ]}
              >
                <AppText variant="bodyBold" color={reached ? palette.white : palette.stone} style={styles.dotText}>
                  {entry.id}
                </AppText>
              </Pressable>
              <AppText variant="bodyBold" color={palette.black} style={styles.label}>
                {entry.title}
              </AppText>
            </View>

            {index < steps.length - 1 ? (
              <View
                style={[
                  styles.line,
                  { marginTop: (dot - LINE) / 2, marginHorizontal: -reach },
                  current > entry.id && { backgroundColor: accent },
                ]}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    marginTop: hp(1.1),
    alignItems: 'flex-start',
    alignSelf: 'center',
    width: '90%',
  },
  rowTablet: {
    width: '100%',
    maxWidth: 460,
  },
  column: {
    alignItems: 'center',
    // Draw above the lines, so a line never crosses a dot.
    zIndex: 1,
  },
  dot: {
    borderWidth: normalize(2),
    borderColor: IDLE,
    backgroundColor: palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: {
    fontSize: normalize(12),
    lineHeight: normalize(13),
  },
  label: {
    marginTop: normalize(5),
    textAlign: 'center',
    fontSize: normalize(12),
    lineHeight: normalize(14),
  },
  line: {
    flex: 1,
    height: LINE,
    borderRadius: normalize(2),
    backgroundColor: IDLE,
  },
});
