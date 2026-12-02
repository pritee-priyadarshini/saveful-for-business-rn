import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { useAppContext } from '@/store/AppContext';
import { useConsolidatedStore } from '@/store/consolidatedStore';
import { isBusinessRole } from '@/utils/consolidated';
import { CONSOLIDATED_PREVIEW } from '@/dev/previewFlag';

/**
 * Keeps Home's Consolidated Collections cards current: re-reads invitations and
 * group access when Home is shown and whenever the app comes back to the front,
 * so an invitation sent while the app was open shows without restarting it.
 */
export function useConsolidatedHomeRefresh() {
  const { selectedRole } = useAppContext();
  const enabled = CONSOLIDATED_PREVIEW || isBusinessRole(selectedRole);

  useFocusEffect(
    useCallback(() => {
      if (enabled) void useConsolidatedStore.getState().refreshHome();
    }, [enabled]),
  );

  useEffect(() => {
    if (!enabled) return undefined;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void useConsolidatedStore.getState().refreshHome();
    });
    return () => sub.remove();
  }, [enabled]);
}
