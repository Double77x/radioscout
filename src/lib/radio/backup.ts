import { z } from "zod";
import { setNormalization } from "@/hooks/use-player";
import { isNative } from "@/lib/capacitor";
import { downloadBlob, shareFile } from "@/lib/files";
import { readPlayerPrefs, type PlayerPrefs } from "@/lib/radio/prefs";
import { LANGUAGES_KEY, normalizeLanguages, readLanguages, writeLanguages } from "@/lib/radio/languages";
import { COUNTRIES_KEY, normalizeCountries, readCountries, writeCountries } from "@/lib/radio/countries";
import { normalizeMinBitrate, QUALITY_KEY, readMinBitrate, writeMinBitrate } from "@/lib/radio/quality";
import { readNormalizeEnabled, writeNormalizeEnabled, NORMALIZE_KEY } from "@/lib/radio/normalize";
import {
  radioDb,
  rebuildListeningRollups,
  type FavouriteRow,
  type HistoryRow,
  type ListeningDayRow,
  type ListeningRow,
  type RadioDB,
  type TrackRow,
} from "@/lib/radio/store";
import { FLAVORS, FLAVOR_STORAGE_KEY, readStoredFlavor, writeStoredFlavor, type Flavor } from "@/lib/theme";
import { readVotedIds, writeVotedIds } from "@/lib/radio/votes";

/** v6 adds the station-country filter; v7 adds song history (`tracks`). */
/** v8 adds the colour flavour (`flavor`, default by default). */
/** v9 adds the listening day rollups (`listeningDaily`). */
export const RADIO_BACKUP_VERSION = 9 as const;

/**
 * Versioned envelope for everything RadioScout keeps locally. New feature
 * state joins as new top-level keys (never renames) so old restores keep
 * working and new restores on old builds fail loudly, not silently.
 */
/**
 * Station snapshot shape for restore validation — mirrors `Station` in
 * types.ts, which is hand-parsed there so zod stays out of the initial
 * bundle (this module loads on demand). Keep the field lists in step.
 */
const stationSnapshotSchema = z.object({
  stationuuid: z.string().min(1),
  name: z.string().catch("Unknown station"),
  url: z.string().catch(""),
  url_resolved: z.string().catch(""),
  homepage: z.string().catch(""),
  favicon: z.string().catch(""),
  tags: z.string().catch(""),
  country: z.string().catch(""),
  countrycode: z.string().catch(""),
  state: z.string().catch(""),
  language: z.string().catch(""),
  codec: z.string().catch(""),
  bitrate: z.coerce.number().catch(0),
  hls: z.coerce.number().catch(0),
  votes: z.coerce.number().catch(0),
  clickcount: z.coerce.number().catch(0),
  clicktrend: z.coerce.number().catch(0),
  lastcheckok: z.coerce.number().catch(1),
  languagecodes: z.string().catch(""),
  iso_3166_2: z.string().catch(""),
  ssl_error: z.coerce.number().catch(0),
  geo_lat: z.coerce.number().catch(0),
  geo_long: z.coerce.number().catch(0),
  lastchangetime_iso8601: z.string().catch(""),
  lastcheckoktime_iso8601: z.string().catch(""),
  clicktimestamp_iso8601: z.string().catch(""),
});

const favouriteRowSchema = z.object({
  stationuuid: z.string().min(1),
  snapshot: stationSnapshotSchema,
  saved_at: z.string(),
  sort: z.number(),
});

const historyRowSchema = z.object({
  id: z.number().optional(),
  stationuuid: z.string().min(1),
  snapshot: stationSnapshotSchema,
  played_at: z.string(),
});

const listeningRowSchema = z.object({
  id: z.number().optional(),
  stationuuid: z.string().min(1),
  name: z.string(),
  started_at: z.string(),
  seconds: z.number(),
});

const listeningDayRowSchema = z.object({
  key: z.string().min(1),
  stationuuid: z.string().min(1),
  name: z.string(),
  date: z.string(),
  midnight: z.number(),
  seconds: z.number(),
  plays: z.number(),
  longest: z.number(),
  partSeconds: z.number().array(),
  partPlays: z.number().array(),
  latestAt: z.string(),
});

const trackRowSchema = z.object({
  id: z.number().optional(),
  stationuuid: z.string().min(1),
  title: z.string().min(1),
  kind: z.enum(["track", "programme", "icy"]),
  played_at: z.string(),
});

const prefsSchema = z.object({
  volume: z.number().min(0).max(1),
  muted: z.boolean(),
});

const radioBackupSchema = z.object({
  app: z.literal("radioscout"),
  version: z.number().int(),
  exportedAt: z.string(),
  favourites: favouriteRowSchema.array(),
  history: historyRowSchema.array(),
  prefs: prefsSchema,
  voted: z.string().array(),
  // Absent in v1 backups — worldwide by default, never a restore failure.
  languages: z.string().array().optional().default([]),
  // Absent before v6 — worldwide by default, never a restore failure.
  countries: z.string().array().optional().default([]),
  // Absent before v3 — any quality by default, never a restore failure.
  quality: z.number().optional().default(0),
  // Absent before v4 — no listening time banked, never a restore failure.
  listening: listeningRowSchema.array().optional().default([]),
  // Absent before v9 — rebuilt from the raw sessions on restore.
  listeningDaily: listeningDayRowSchema.array().optional().default([]),
  // Absent before v5 — leveling off by default, never a restore failure.
  normalize: z.boolean().optional().default(false),
  // Absent before v7 — no song history banked, never a restore failure.
  tracks: trackRowSchema.array().optional().default([]),
  // Absent before v8 — default flavour, never a restore failure.
  flavor: z.enum(FLAVORS).optional().default("default"),
});

export type RadioBackupPayload = {
  app: "radioscout";
  version: typeof RADIO_BACKUP_VERSION;
  exportedAt: string;
  favourites: FavouriteRow[];
  history: HistoryRow[];
  prefs: PlayerPrefs;
  voted: string[];
  languages: string[];
  countries: string[];
  quality: number;
  listening: ListeningRow[];
  listeningDaily: ListeningDayRow[];
  normalize: boolean;
  tracks: TrackRow[];
  flavor: Flavor;
};

export function radioBackupFilename(now: Date = new Date()): string {
  return `radioscout-backup-${now.toISOString().split("T")[0]}.json`;
}

/** Snapshot everything worth keeping into a portable payload. */
export async function collectRadioBackup(database: RadioDB = radioDb): Promise<RadioBackupPayload> {
  const [favourites, history, listening, listeningDaily, tracks] = await Promise.all([
    database.favourites.toArray(),
    database.history.orderBy("id").toArray(),
    database.listening.orderBy("id").toArray(),
    database.listeningDaily.toArray(),
    database.tracks.orderBy("id").toArray(),
  ]);
  return {
    app: "radioscout",
    version: RADIO_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    favourites,
    history,
    prefs: readPlayerPrefs(),
    voted: readVotedIds(),
    languages: readLanguages(),
    countries: readCountries(),
    quality: readMinBitrate(),
    listening,
    listeningDaily,
    normalize: readNormalizeEnabled(),
    tracks,
    flavor: readStoredFlavor(),
  };
}

/**
 * Notify same-tab persisted-state subscribers (the Home filter hooks read
 * through `useSyncExternalStore`, so without this a restore wouldn't apply
 * until reload). Guarded — backup also runs in non-DOM test environments.
 */
function notifyRestoredFilter(key: string): void {
  try {
    if (typeof globalThis.dispatchEvent === "function" && typeof StorageEvent !== "undefined") {
      globalThis.dispatchEvent(new StorageEvent("storage", { key }));
    }
  } catch {
    // Notification is best-effort; the values are already written.
  }
}

/**
 * Validate + replace local radio state. Throws a human-readable Error for
 * foreign files and newer envelope versions. Returns the prefs so the
 * caller can apply them to the live player.
 */
export async function restoreRadioBackup(payload: unknown, database: RadioDB = radioDb): Promise<PlayerPrefs> {
  const parsed = radioBackupSchema.safeParse(payload);
  if (!parsed.success) throw new Error("That file isn't a RadioScout backup.");
  if (parsed.data.version > RADIO_BACKUP_VERSION) {
    throw new Error("That backup needs a newer RadioScout — update first, then restore.");
  }
  const {
    favourites,
    history,
    prefs,
    voted,
    languages,
    countries,
    quality,
    listening,
    listeningDaily,
    normalize,
    tracks,
    flavor,
  } = parsed.data;
  await database.transaction(
    "rw",
    [database.favourites, database.history, database.listening, database.listeningDaily, database.tracks],
    async () => {
      await database.favourites.clear();
      await database.history.clear();
      await database.listening.clear();
      await database.listeningDaily.clear();
      await database.tracks.clear();
      await database.favourites.bulkPut(favourites);
      const withoutIds = history.map(({ id: _dropped, ...row }) => row);
      await database.history.bulkPut(withoutIds);
      const sessionsWithoutIds = listening.map(({ id: _dropped, ...row }) => row);
      await database.listening.bulkPut(sessionsWithoutIds);
      await database.listeningDaily.bulkPut(listeningDaily);
      const tracksWithoutIds = tracks.map(({ id: _dropped, ...row }) => row);
      await database.tracks.bulkPut(tracksWithoutIds);
    },
  );
  // Envelopes without rollups carry only the raw sessions; fold them back in.
  if (listeningDaily.length === 0 && listening.length > 0) {
    await rebuildListeningRollups(database);
  }
  writeVotedIds(voted);
  writeLanguages(normalizeLanguages(languages));
  writeCountries(normalizeCountries(countries));
  writeMinBitrate(normalizeMinBitrate(quality));
  writeNormalizeEnabled(normalize);
  setNormalization(normalize);
  // Flavour applies through the provider's storage subscription (same
  // channel as the filter keys below) — no reload needed.
  writeStoredFlavor(flavor);
  notifyRestoredFilter(FLAVOR_STORAGE_KEY);
  notifyRestoredFilter(LANGUAGES_KEY);
  notifyRestoredFilter(COUNTRIES_KEY);
  notifyRestoredFilter(QUALITY_KEY);
  notifyRestoredFilter(NORMALIZE_KEY);
  return prefs;
}

/** Share sheet on native, file download on web. Mirrors the household backup. */
export async function exportRadioBackup(database: RadioDB = radioDb): Promise<"shared" | "downloaded"> {
  const payload = await collectRadioBackup(database);
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const filename = radioBackupFilename();
  if (isNative()) {
    await shareFile(filename, blob);
    return "shared";
  }
  downloadBlob(filename, blob);
  return "downloaded";
}
