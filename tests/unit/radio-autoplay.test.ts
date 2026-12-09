import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  AUTOPLAY_KEY,
  autoplayEnabled,
  lastExitStateForStatus,
  lastExitStateFrom,
  readAutoplayEnabled,
  readLastExitState,
  resolveAutoplayStation,
  writeAutoplayEnabled,
  writeLastExitState,
  type LastExitState,
} from "@/lib/radio/autoplay";
import { emit } from "@/lib/player/store";
import { EMPTY_STATION, type Station } from "@/lib/radio/types";

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mutable record view of a global for stub install/restore
const globalScope = globalThis as unknown as { window?: unknown; localStorage?: Storage };
const backing = new Map<string, string>();

function installStorageStub(): void {
  backing.clear();
  globalScope.window = globalThis;
  globalScope.localStorage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => {
      backing.clear();
    },
    get length() {
      return backing.size;
    },
    key: (index: number) => [...backing.keys()][index] ?? null,
  };
}

afterEach(() => {
  delete globalScope.window;
  delete globalScope.localStorage;
});

const LAST: Station = { ...EMPTY_STATION, stationuuid: "auto-last", name: "Last FM" };
const FIRST: Station = { ...EMPTY_STATION, stationuuid: "auto-first", name: "First FM" };

describe("autoplayEnabled", () => {
  it("reads the persisted on/off strings", () => {
    expect(autoplayEnabled("1")).toBe(true);
    expect(autoplayEnabled("0")).toBe(false);
  });

  it("accepts the number and boolean forms a backup may hold", () => {
    expect(autoplayEnabled(1)).toBe(true);
    expect(autoplayEnabled(true)).toBe(true);
    expect(autoplayEnabled(0)).toBe(false);
    expect(autoplayEnabled(false)).toBe(false);
  });

  // The toggle starts streams unasked on the APK, so anything unexpected
  // must fail closed rather than surprise a listener at launch.
  it("collapses garbage to off", () => {
    for (const value of [null, undefined, "", "yes", "true", 2, -1, {}, []]) {
      expect(autoplayEnabled(value)).toBe(false);
    }
  });
});

describe("read/writeAutoplayEnabled", () => {
  it("is off during prerender, where there is no storage to read", () => {
    delete globalScope.window;
    delete globalScope.localStorage;
    expect(readAutoplayEnabled()).toBe(false);
  });

  it("round-trips a written toggle under its own key", () => {
    installStorageStub();
    writeAutoplayEnabled(true);
    expect(backing.get(AUTOPLAY_KEY)).toBe("1");
    expect(readAutoplayEnabled()).toBe(true);
    writeAutoplayEnabled(false);
    expect(backing.get(AUTOPLAY_KEY)).toBe("0");
    expect(readAutoplayEnabled()).toBe(false);
  });

  it("never throws when storage is unavailable", () => {
    installStorageStub();
    globalScope.localStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        // no-op: this stub exists to prove the throwing paths, not to store
      },
      clear: () => {
        // no-op, same reason
      },
      get length() {
        return 0;
      },
      key: () => null,
    };
    expect(() => {
      writeAutoplayEnabled(true);
    }).not.toThrow();
    expect(readAutoplayEnabled()).toBe(false);
  });
});

describe("last exit intent", () => {
  it("maps steady snapshot statuses and leaves transient ones alone", () => {
    expect(lastExitStateForStatus("playing")).toBe("playing");
    expect(lastExitStateForStatus("paused")).toBe("paused");
    expect(lastExitStateForStatus("idle")).toBe("stopped");
    expect(lastExitStateForStatus("loading")).toBeNull();
    expect(lastExitStateForStatus("error")).toBeNull();
  });

  it("collapses garbage to null", () => {
    for (const value of [null, undefined, "", "stop", "PAUSED", 1, true, {}]) {
      expect(lastExitStateFrom(value)).toBeNull();
    }
    expect(lastExitStateFrom("paused")).toBe("paused");
  });

  it("round-trips a written intent and reads null when unwritten", () => {
    installStorageStub();
    expect(readLastExitState()).toBeNull();
    writeLastExitState("stopped");
    expect(readLastExitState()).toBe("stopped");
    writeLastExitState("playing");
    expect(readLastExitState()).toBe("playing");
  });

  it("is persisted by player emits on steady-state transitions only", () => {
    installStorageStub();
    emit({ status: "playing" });
    expect(readLastExitState()).toBe("playing");
    // Loading keeps the prior intent — a tune-in must not erase it.
    emit({ status: "loading" });
    expect(readLastExitState()).toBe("playing");
    emit({ status: "paused" });
    expect(readLastExitState()).toBe("paused");
    emit({ status: "idle", station: null });
    expect(readLastExitState()).toBe("stopped");
  });
});

describe("resolveAutoplayStation", () => {
  const base = {
    enabled: true,
    native: true,
    exitState: null as LastExitState | null,
    lastStation: LAST,
    firstFavourite: FIRST,
  };

  it("stays silent when the toggle is off or the platform is web", () => {
    expect(resolveAutoplayStation({ ...base, enabled: false })).toBeNull();
    expect(resolveAutoplayStation({ ...base, native: false })).toBeNull();
  });

  it("resumes the last station after pause or listen", () => {
    expect(resolveAutoplayStation({ ...base, exitState: "paused" })).toBe(LAST);
    expect(resolveAutoplayStation({ ...base, exitState: "playing" })).toBe(LAST);
  });

  it("plays Saved #1 after an explicit stop, even with a last station stored", () => {
    expect(resolveAutoplayStation({ ...base, exitState: "stopped" })).toBe(FIRST);
    expect(resolveAutoplayStation({ ...base, exitState: "stopped", lastStation: null })).toBe(FIRST);
    expect(resolveAutoplayStation({ ...base, exitState: "stopped", firstFavourite: null })).toBeNull();
  });

  it("falls through to Saved #1 once there is no last station to resume", () => {
    expect(resolveAutoplayStation({ ...base, exitState: "paused", lastStation: null })).toBe(FIRST);
    expect(resolveAutoplayStation({ ...base, exitState: null, lastStation: null })).toBe(FIRST);
  });

  it("resumes the last station when the exit intent is unknown", () => {
    expect(resolveAutoplayStation(base)).toBe(LAST);
  });

  it("stays silent when there is nothing to play", () => {
    expect(resolveAutoplayStation({ ...base, lastStation: null, firstFavourite: null })).toBeNull();
  });
});
