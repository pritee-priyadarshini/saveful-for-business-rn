import React from 'react';

import { Pill } from '@/components/consolidated/ui';
import { collectionStatusColors, collectionStatusLabel, contributionStatusLabel, missedHandover } from '@/utils/consolidated';
import type { HandoverMethod } from '@/types/consolidated';

type Props = {
  status?: string | null;
  kind?: 'collection' | 'contribution';
  method?: HandoverMethod | null;
  /** For a contribution: the collection's status, so food never handed over reads "Not dropped off". */
  collectionStatus?: string | null;
};

export function CollectionStatusBadge({ status, kind = 'collection', method, collectionStatus }: Props) {
  const missed = kind === 'contribution' && missedHandover(status, collectionStatus);
  const colors = collectionStatusColors(kind === 'collection' ? status : missed ? 'EXPIRED' : statusColorKey(status));
  const label = kind === 'contribution' ? contributionStatusLabel(status, method, collectionStatus) : collectionStatusLabel(status);
  return <Pill label={label} color={colors.color} background={colors.background} dot />;
}

function statusColorKey(status?: string | null): string {
  switch (status) {
    case 'RECEIVED':
    case 'COMPLETED':
      return 'COMPLETED';
    case 'HANDED_OVER':
      return 'PUBLISHED';
    case 'LATE_PENDING_APPROVAL':
      return 'SUBMISSIONS_CLOSED';
    case 'NOT_RECEIVED':
    case 'REJECTED_LATE':
    case 'EXCLUDED':
      return 'EXPIRED';
    case 'WITHDRAWN':
    case 'CANCELLED':
    case 'NO_CONTRIBUTION':
      return 'CANCELLED';
    case 'SUBMITTED':
      return 'AWAITING_ITEM_CHECK';
    default:
      return 'SCHEDULED';
  }
}
