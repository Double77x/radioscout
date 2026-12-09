import { useEffect, useRef } from "react";
import { useLocation } from "@tanstack/react-router";
import { parsePlayRequest } from "@/hooks/use-agentic-play";
import { play } from "@/hooks/use-player";
import { isNative } from "@/lib/capacitor";
import { nativeCurrentStation } from "@/lib/native-audio";
import { getSnapshot } from "@/lib/player/store";
import { readAutoplayEnabled, readLastExitState, resolveAutoplayStation } from "@/lib/radio/autoplay";
import { readLastStation } from "@/lib/radio/last-played";
import type { Station } from "@/lib/radio/types";

/** Audible or already-tuning output owns the launch — autoplay stands down. */
function launchBusy(): boolean {
  const status = getSnapshot().status;
  return status === "playing" || status === "loading";
}

/** Saved #1 snapshot, or null when Saved is empty/unreadable. Never rejects. */
async function readFirstFavourite(): Promise<Station | null> {
  try {
    const { listFavourites } = await import("@/lib/radio/store");
    return (await listFavourites())[0]?.snapshot ?? null;
  } catch {
    return null;
  }
}

/**
 * Launch autoplay (APK only): once per WebView realm, start the station the
 * resolver picks from the persisted exit intent. Mounted from `NativeShell`,
 * which never remounts on SPA navigation, so the one-shot is by construction;
 * the ref also covers dev StrictMode double-invocation. Every stand-down —
 * toggle off, a `?play=` deep link, a service session already audible, or a
 * play already in flight — leaves the quick-resume paused row untouched.
 *
 * Cold-start decision by nature: no declarative API can read another
 * realm's exit intent or the native service's current station.
 */
// eslint-disable-next-line react-doctor/effect-needs-cleanup
export function useAutoplayOnLaunch(): void {
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const handled = useRef(false);

  useEffect(() => {
    if (!isNative() || handled.current) return;
    handled.current = true;
    if (!readAutoplayEnabled()) return;
    // An explicit `?play=` link outranks the remembered station.
    if (parsePlayRequest(searchStr).kind !== "none") return;
    if (launchBusy()) return;

    void (async () => {
      // A live service session (car/lock-screen presses the WebView slept
      // through) is adopted by the foreground resync — never restarted here.
      const audible = await nativeCurrentStation().catch(() => null);
      if (audible || launchBusy()) return;
      const exitState = readLastExitState();
      const lastStation = readLastStation();
      // Saved is only read when the resolver can actually fall through to it,
      // so the common resume path never waits on IndexedDB.
      const needsFavourite = exitState === "stopped" || lastStation === null;
      const firstFavourite = needsFavourite ? await readFirstFavourite() : null;
      if (launchBusy()) return;
      const station = resolveAutoplayStation({
        enabled: true,
        native: true,
        exitState,
        lastStation,
        firstFavourite,
      });
      if (station !== null) play(station);
    })().catch(() => {});
  }, [searchStr]);
}
