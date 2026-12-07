import type { ImageSourcePropType } from 'react-native';

/**
 * The food-handling icons the listing form's option tiles use. Summaries and the
 * charity's Collection details use these same pictures, so a fridge is always the same fridge.
 */
export type StorageLabel = 'Fridge' | 'Freezer' | 'Ambient' | 'Hot';

export const STORAGE_ICONS: Record<StorageLabel, ImageSourcePropType> = {
  Fridge: require('../../assets/placeholder/fridge_icon.png'),
  Freezer: require('../../assets/placeholder/freezer_icon.png'),
  Ambient: require('../../assets/placeholder/ambient_temp_icon.png'),
  Hot: require('../../assets/placeholder/heating_icon.png'),
};

export const REHEAT_ICON: ImageSourcePropType = require('../../assets/placeholder/heating_icon.png');
export const NO_REHEAT_ICON: ImageSourcePropType = require('../../assets/placeholder/no_heating_icon.png');
export const ALLERGEN_ICON: ImageSourcePropType = require('../../assets/placeholder/allergen_icon.png');

/** The icon for a storage choice; a listing with none picked shows the fridge. */
export function storageIcon(label?: string | null): ImageSourcePropType {
  return STORAGE_ICONS[(label ?? '') as StorageLabel] ?? STORAGE_ICONS.Fridge;
}

/** Storage labels from a listing's needs* flags, in the form's order. */
export function storageLabelsOf(listing: {
  needsRefrigeration?: boolean | null;
  needsFreezer?: boolean | null;
  needsAmbient?: boolean | null;
  needsHot?: boolean | null;
}): StorageLabel[] {
  const labels: StorageLabel[] = [];
  if (listing.needsRefrigeration) labels.push('Fridge');
  if (listing.needsFreezer) labels.push('Freezer');
  if (listing.needsAmbient) labels.push('Ambient');
  if (listing.needsHot) labels.push('Hot');
  return labels;
}
