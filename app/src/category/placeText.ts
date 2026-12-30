import type { Category, Place } from '@hana/core';

/** "라면과 국수, 봉지라면", or nothing when it is in no category. */
export const placeText = (categories: Category[] | undefined, { categoryId, sub }: Place): string => {
  const name = categories?.find((c) => c.id === categoryId)?.name;
  return name ? [name, sub].filter(Boolean).join(', ') : '';
};
