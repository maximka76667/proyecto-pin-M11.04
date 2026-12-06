import { createIconStore, type StoredIconName } from '@/lib/icon-store';

export type ChoreIconName = StoredIconName;

const CATEGORY_DEFAULT_ICON: Record<string, ChoreIconName> = {
  cleaning: 'broom',
  maintenance: 'tools',
  shopping: 'cart-outline',
  other: 'dots-horizontal',
};

const store = createIconStore(
  'jomis-chore-icons:v1',
  (category) => CATEGORY_DEFAULT_ICON[category] ?? 'dots-horizontal',
);

export const defaultIconForCategory = store.defaultIcon;
export const saveChoreIcon = store.save;
export const removeChoreIcon = store.remove;
export const getChoreIcon = store.get;
export const hasCustomChoreIcon = store.has;
export const useChoreIcons = store.useIcons;
