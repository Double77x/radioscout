import { useEffect, useState } from "react";

/**
 * Settled copy of `value`: the returned value only changes after `delayMs`
 * without a further change, so a burst of keystrokes produces one settled
 * value (and downstream, one fetch) instead of one per keystroke. The
 * initial value is returned immediately, so a direct load with the value
 * already present (e.g. a shared `/?q=` link) does not wait.
 *
 * Justification for useEffect: the debounce timer is a genuine subscription
 * whose lifetime must track `value` and end on unmount. The value may be
 * derived (router search params) with no event handler owning the update,
 * which rules out a handler-owned timer; `useDeferredValue` is not a
 * substitute here because it does not guarantee a quiet period, so it
 * would not reliably reduce requests.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = globalThis.setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [value, delayMs]);

  return debouncedValue;
}
