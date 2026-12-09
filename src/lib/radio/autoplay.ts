import type { Station } from "@/lib/radio/types";

/**
 * Launch autoplay (APK only, opt-in). The toggle and the last exit intent
 * live here so the resolver stays pure: the player store persists intent on
 * every steady-state transition, and the launch hook only reads.
 *
 * Intent semantics the resolver encodes: paused/playing means the listener
 * left mid-session, so the last station resumes; stopped is a deliberate
 * clear, so the curated first Saved station plays instead. Unknown intent
 * (killed during loading, pre-feature install) resolves to the last station
 * when there is one, else Saved #1.
 */

/** Persisted toggle (`"1"`/`"0"`, so the generic string hook fits). */
export const AUTOPLAY_KEY = "radioscout:autoplay";

/** Persisted exit intent: where the previous session left the player. */
const LAST_EXIT_KEY = "radioscout:last-exit-state";

export type LastExitState = "playing" | "paused" | "stopped";

/** Stored value → on/off, collapsing garbage to off. Never throws. */
export function autoplayEnabled(value: unknown): boolean {
  return value === "1" || value === 1 || value === true;
}

/** Toggle state, off during prerender. Never throws. */
export function readAutoplayEnabled(): boolean {
  if (globalThis.window === undefined) return false;
  try {
    return autoplayEnabled(globalThis.localStorage?.getItem(AUTOPLAY_KEY));
  } catch {
    return false;
  }
}

/** Replace the toggle (settings switch). Never throws. */
export function writeAutoplayEnabled(enabled: boolean): void {
  try {
    globalThis.localStorage?.setItem(AUTOPLAY_KEY, enabled ? "1" : "0");
  } catch {
    // Private mode etc — the toggle just won't survive reloads.
  }
}

/** Snapshot status → persisted intent. Loading/error keep the prior intent. */
export function lastExitStateForStatus(status: string): LastExitState | null {
  if (status === "playing") return "playing";
  if (status === "paused") return "paused";
  if (status === "idle") return "stopped";
  return null;
}

/** Stored value → intent, collapsing garbage to null. Never throws. */
export function lastExitStateFrom(value: unknown): LastExitState | null {
  return value === "playing" || value === "paused" || value === "stopped" ? value : null;
}

/** Last exit intent, or null (prerender / never written / corrupt). Never throws. */
export function readLastExitState(): LastExitState | null {
  if (globalThis.window === undefined) return null;
  try {
    return lastExitStateFrom(globalThis.localStorage?.getItem(LAST_EXIT_KEY));
  } catch {
    return null;
  }
}

/** Remember where this session left the player (store emits). Never throws. */
export function writeLastExitState(state: LastExitState): void {
  try {
    globalThis.localStorage?.setItem(LAST_EXIT_KEY, state);
  } catch {
    // Private mode etc — intent just won't survive reloads.
  }
}

export interface AutoplayResolutionInput {
  enabled: boolean;
  /** Platform gate: autoplay exists only in the native shell. */
  native: boolean;
  exitState: LastExitState | null;
  lastStation: Station | null;
  firstFavourite: Station | null;
}

/** The station a cold launch should start with, or null to stay silent. Pure. */
export function resolveAutoplayStation(input: AutoplayResolutionInput): Station | null {
  if (!input.enabled || !input.native) return null;
  if (input.exitState === "stopped") return input.firstFavourite;
  return input.lastStation ?? input.firstFavourite;
}
