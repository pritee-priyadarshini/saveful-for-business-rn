import React from 'react';
import { StyleSheet, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { MfcHeader } from '@/components/makeFoodCount/MfcHeader';
import { MFC_ENABLED } from '@/config/features';
import { MFC } from '@/constants/makeFoodCount';
import { useModuleGate } from '@/hooks/useModuleGate';
import { FoodImpactScreen } from '@/screens/makeFoodCount/FoodImpactScreen';
import { SourceDrilldownScreen } from '@/screens/makeFoodCount/SourceDrilldownScreen';
import { RestaurantAnalyticsScreen } from '@/screens/restaurant/RestaurantAnalyticsScreen';
import type { FoodSource } from '@/types/makeFoodCount';

import { MfcStackHeader } from './MakeFoodCountStack';

export type InsightsStackParamList = {
  InsightsHome: undefined;
  /** The full Saveful Connect page, opened from the hub. */
  InsightsRedistribution: undefined;
  /** Food Tracking's category page, when Food Tracking is the tab itself (Make Food Count only). */
  MfcSourceDrilldown: { source: FoodSource };
};

const Stack = createNativeStackNavigator<InsightsStackParamList>();

/**
 * What the Insights tab opens depends on the organisation's modules:
 * - both: a hub with one card per module (Food Tracking, Food Redistribution);
 * - Make Food Count only: Food Tracking itself;
 * - Saveful Connect only: the Saveful Connect insights page.
 */
function InsightsHome({ navigation }: { navigation: any }) {
  const mfc = useModuleGate('MFC');
  const connect = useModuleGate('CONNECT');
  const hasMfc = MFC_ENABLED && !mfc.locked && !mfc.hidden;
  const hasConnect = !connect.locked;

  if (hasMfc && !hasConnect) {
    return (
      <View style={styles.mfcRoot}>
        <MfcHeader subtitle="Food Tracking" showBack={false} />
        <FoodImpactScreen />
      </View>
    );
  }
  return <RestaurantAnalyticsScreen navigation={navigation} hub={hasMfc && hasConnect} />;
}

function InsightsRedistribution({ navigation }: { navigation: any }) {
  return <RestaurantAnalyticsScreen navigation={navigation} variant="stack" />;
}

export function InsightsTab() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="InsightsHome" component={InsightsHome} />
      <Stack.Screen name="InsightsRedistribution" component={InsightsRedistribution} />
      <Stack.Screen
        name="MfcSourceDrilldown"
        component={SourceDrilldownScreen}
        options={{
          headerShown: true,
          header: ({ route }) => <MfcStackHeader routeName={route.name} />,
          contentStyle: { backgroundColor: MFC.page },
        }}
      />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  mfcRoot: { flex: 1, backgroundColor: MFC.page },
});
