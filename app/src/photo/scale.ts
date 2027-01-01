/** The most that one side may have: the shorter one of a page, the longer one of a picture. */
export type Limit = { short: number } | { long: number };

/** How much smaller a photo has to become. Never larger. */
export const scaleFor = (width: number, height: number, limit: Limit) => Math.min(1, 'short' in limit ? limit.short / Math.min(width, height) : limit.long / Math.max(width, height));
