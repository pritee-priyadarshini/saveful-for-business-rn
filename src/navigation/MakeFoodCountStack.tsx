import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useUpsellSheetStore } from '@/store/upsellSheetStore';
import { createNativeStackNavigator, type NativeStackNavigationOptions } from '@react-navigation/native-stack';
import * as ScreenOrientation from 'expo-screen-orientation';

import { MfcHeader } from '@/components/makeFoodCount/MfcHeader';
import { useModuleGate } from '@/hooks/useModuleGate';
import { palette } from '@/theme/colors';
import { MfcSitePicker } from '@/components/makeFoodCount/MfcSitePicker';
import { FoodImpactScreen } from '@/screens/makeFoodCount/FoodImpactScreen';
import { RecentRecordsScreen } from '@/screens/makeFoodCount/RecentRecordsScreen';
import { RecordScreen } from '@/screens/makeFoodCount/RecordScreen';
import { SourceDrilldownScreen } from '@/screens/makeFoodCount/SourceDrilldownScreen';
import { SourcesScreen } from '@/screens/makeFoodCount/SourcesScreen';
import { SummaryScreen } from '@/screens/makeFoodCount/SummaryScreen';
import { currentUserId, useMakeFoodCountStore } from '@/store/makeFoodCountStore';
import { useSitesStore } from '@/store/sitesStore';
import { useMfcRecordsSite, useMfcSiteOptions } from '@/hooks/useMfcSiteOptions';
import { MFC } from '@/constants/makeFoodCount';
import type { FoodSource } from '@/types/makeFoodCount';

/** App.tsx locks portrait globally; unlock while MFC is open so iPad landscape works (SPEC §5). */
async function unlockMfcOrientation() {
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    // Needs a native build with expo-screen-orientation.
  }
}

async function restorePortraitOrientation() {
  try {
    if (Platform.OS === 'android') {
      await ScreenOrientation.lockPlatformAsync({
        screenOrientationConstantAndroid: 1,
      });
    } else {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }
  } catch {
    // Ignore — same as App.tsx.
  }
}

export type MakeFoodCountStackParamList = {
  MfcSources: undefined;
  /** source = the tab to open; defaults to the first selected source. */
  MfcRecord: { source?: FoodSource } | undefined;
  /** notice = one-off message after a listing is published ("Listed 7 kg for people"). */
  /** mode 'view': a finished record opened from Recent records, shown read-only. */
  MfcSummary: { notice?: string; mode?: 'view' } | undefined;
  /** view = the tab to open on (overview · happened · redistributed). */
  MfcFoodImpact: { view?: 'overview' | 'happened' | 'redistributed' } | undefined;
  MfcSourceDrilldown: { source: FoodSource };
  MfcRecentRecords: undefined;
};

/** Real sites the user can record for (the virtual head-office placeholder has an id <= 0). */
export { useMfcSiteOptions };

/**
 * Every page is headed "Make Food Count"; the page itself (Food Tracking, Recent
 * records) sits underneath. The recording flow needs no subtitle.
 */
const HEADER_BY_ROUTE: Record<keyof MakeFoodCountStackParamList, { subtitle: string | null; showSite: boolean }> = {
  MfcSources: { subtitle: null, showSite: true },
  MfcRecord: { subtitle: null, showSite: true },
  MfcSummary: { subtitle: null, showSite: true },
  MfcFoodImpact: { subtitle: 'Food Tracking', showSite: true },
  MfcSourceDrilldown: { subtitle: 'Food Tracking', showSite: true },
  MfcRecentRecords: { subtitle: 'Recent records', showSite: true },
};

export function MfcStackHeader({ routeName }: { routeName: string }) {
  const config = HEADER_BY_ROUTE[routeName as keyof MakeFoodCountStackParamList] ?? HEADER_BY_ROUTE.MfcSources;
  const siteId = useMakeFoodCountStore((state) => state.siteId);
  const recordId = useMakeFoodCountStore((state) => state.recordId);
  const options = useMfcSiteOptions();
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    // Cached by the store; makes sure the switcher has sites even when Home never loaded them.
    useSitesStore.getState().fetchOrganisation().catch(() => undefined);
  }, []);

  const recordsSite = useMfcRecordsSite();
  // Recent records filters by its own site choice (default site first) and can always switch;
  // every other page shows the draft's site, which is fixed once the record exists.
  const isRecordsList = routeName === 'MfcRecentRecords';
  const shownSiteId = isRecordsList ? recordsSite.siteId : siteId;
  const current =
    (shownSiteId != null ? options.find((site) => site.id === shownSiteId) : null) ??
    (options.length === 1 ? options[0] : null);
  const canSwitch = options.length > 1 && (isRecordsList || recordId == null);
  const siteName = current?.name ?? (canSwitch ? 'Choose site' : null);

  return (
    <>
      <MfcHeader
        subtitle={config.subtitle}
        siteName={config.showSite ? siteName : null}
        onSitePress={config.showSite && canSwitch ? () => setPickerOpen(true) : undefined}
      />
      <MfcSitePicker
        visible={pickerOpen}
        sites={options}
        selectedId={current?.id ?? null}
        onSelect={(id) => {
          if (isRecordsList) recordsSite.setSiteId(id);
          // The choice belongs to this account: another account signing in on this phone won't inherit it.
          else useMakeFoodCountStore.setState({ siteId: id, ownerUserId: currentUserId() });
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
}

/** Shared by the stack and the dev preview gallery. */
export const mfcStackScreenOptions: NativeStackNavigationOptions = {
  header: ({ route }) => <MfcStackHeader routeName={route.name} />,
  headerShown: true,
  // RestaurantStack locks portrait; Make Food Count also runs on iPad landscape.
  orientation: 'default',
  contentStyle: { backgroundColor: MFC.page },
};

export const MFC_STACK_SCREENS: { name: keyof MakeFoodCountStackParamList; component: React.ComponentType<any> }[] = [
  { name: 'MfcSources', component: SourcesScreen },
  { name: 'MfcRecord', component: RecordScreen },
  { name: 'MfcSummary', component: SummaryScreen },
  { name: 'MfcFoodImpact', component: FoodImpactScreen },
  { name: 'MfcSourceDrilldown', component: SourceDrilldownScreen },
  { name: 'MfcRecentRecords', component: RecentRecordsScreen },
];

const Stack = createNativeStackNavigator<MakeFoodCountStackParamList>();

export function MakeFoodCountStack() {
  const navigation = useNavigation();
  // Every way in (Home card, insights links, What's new, deep links) lands
  // here, so one check covers them all.
  const { locked } = useModuleGate('MFC');

  useEffect(() => {
    void unlockMfcOrientation();
    return () => {
      void restorePortraitOrientation();
    };
  }, []);

  // Not in the plan (reached by a link or notification — cards open the sheet
  // themselves): step back to where the person was and show the sheet there.
  useEffect(() => {
    if (!locked) return;
    if (navigation.canGoBack()) navigation.goBack();
    useUpsellSheetStore.getState().show('MFC');
  }, [locked, navigation]);

  if (locked) return <View style={{ flex: 1, backgroundColor: palette.creme }} />;

  return (
    <Stack.Navigator initialRouteName="MfcSources" screenOptions={mfcStackScreenOptions}>
      {MFC_STACK_SCREENS.map(({ name, component }) => (
        <Stack.Screen key={name} name={name} component={component} />
      ))}
    </Stack.Navigator>
  );
}
