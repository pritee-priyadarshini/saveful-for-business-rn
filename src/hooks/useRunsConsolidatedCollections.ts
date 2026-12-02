import { useConsolidatedAccess } from '@/hooks/useConsolidatedAccess';
import { useConsolidatedStore } from '@/store/consolidatedStore';

/**
 * Whether this user runs a consolidated collection: a manager of a group, or at
 * the host site (where the collection point is). Participating sites don't: they
 * follow their own contributions in Listings. A group still waiting on this
 * user's invitation never counts. Used by the Home card and Updates.
 */
export function useRunsConsolidatedCollections(): { runs: boolean; loading: boolean; canManage: boolean } {
  const { canManage, loading } = useConsolidatedAccess();
  const me = useConsolidatedStore((state) => state.me);
  const invitations = useConsolidatedStore((state) => state.invitations);

  const invitedGroupIds = new Set((invitations ?? []).map((invitation) => invitation.group.id));
  const groupIds = me?.hostedGroupIds
    ? [...(me.managedGroupIds ?? []), ...me.hostedGroupIds]
    : // Older backend: no host information, so every member counts.
      [...(me?.managedGroupIds ?? []), ...(me?.receiverGroupIds ?? [])];

  return {
    runs: groupIds.some((groupId) => !invitedGroupIds.has(groupId)),
    // Wait for invitations too, so nothing flashes up before an invitation hides it.
    loading: loading || invitations == null,
    canManage,
  };
}
