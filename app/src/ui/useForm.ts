import { useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';

/** What was typed when a person left without saving and then took that back, and what it was typed over. */
const kept = new Map<string, { before: object; form: object }>();

/**
 * A form that opens under a `key`. However the person leaves it, by a button or by a swipe, typed words
 * are not lost without a word: a note says `lost`, and `open` leads back to them.
 */
export function useForm<T extends object>(key: string, start: T, lost: string, open: () => void) {
  const toast = useToast();
  // The page behind goes on being read while the form is open. What the person started from must stay still.
  const [{ before, form }, setBoth] = useState(() => (kept.get(key) as { before: T; form: T } | undefined) ?? { before: start, form: start });
  const unsaved = useRef<T | null>(null);
  useEffect(() => {
    kept.delete(key);
    return () => {
      const typed = unsaved.current;
      if (typed) toast.show(lost, () => (kept.set(key, { before, form: typed }), open()));
    };
  }, []);
  useEffect(() => {
    unsaved.current = JSON.stringify(form) === JSON.stringify(before) ? null : form;
  }, [form, before]);
  return { before, form, change: (part: Partial<T>) => setBoth((now) => ({ ...now, form: { ...now.form, ...part } })), saved: () => void (unsaved.current = null) };
}
