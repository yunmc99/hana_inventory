export const keep = {
  get: (key: string): string | null => localStorage.getItem(key),
  set: (key: string, value: string) => localStorage.setItem(key, value),
  drop: (key: string) => localStorage.removeItem(key),
};
