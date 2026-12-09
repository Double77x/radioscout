/**
 * Desktop audio-visualiser toggle.
 *
 * Opt-in and off by default: the wings need a Web Audio route that the
 * player would otherwise skip whenever leveling is off. Web only, and the
 * component itself gates on laptop width — the APK ignores the key.
 */

/** Persisted toggle (`"1"`/`"0"`, so the generic string hook fits). */
export const VISUALISER_KEY = "radioscout:visualiser";

/**
 * Viewport gate for the wings and their switch: below this width there is
 * nowhere for spectrum wings to spill, so neither renders. Single source
 * so the switch can never offer what the wings cannot show.
 */
export const SPECTRUM_WIDE_QUERY = "(min-width: 1024px)";

/** Stored value → on/off, collapsing garbage to off. Never throws. */
export function visualiserEnabled(value: unknown): boolean {
  return value === "1" || value === 1 || value === true;
}
