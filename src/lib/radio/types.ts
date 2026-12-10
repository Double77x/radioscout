import { isRecord } from "../utils";

/**
 * Station model. Clean-room TS port of RadioDroid's
 * `DataRadioStation.DecodeJson()` field set — same radio-browser.info
 * JSON, none of the Parcelable baggage.
 *
 * Hand-parsed (`parseStation` below) rather than zod-validated: this
 * module sits in the initial bundle via the player engine, and zod stays
 * in the lazy chunks. Backup restore validation mirrors this shape with
 * zod in `backup.ts` — keep the field lists in step.
 */
export interface Station {
  stationuuid: string;
  name: string;
  /** Direct stream URL (may be a playlist; resolve via `json/url/` first). */
  url: string;
  /** Server-resolved stream URL when the API provides one. */
  url_resolved: string;
  homepage: string;
  favicon: string;
  tags: string;
  country: string;
  countrycode: string;
  state: string;
  language: string;
  codec: string;
  bitrate: number;
  hls: number;
  votes: number;
  clickcount: number;
  clicktrend: number;
  lastcheckok: number;
  /** Extended backend fields (absent on older mirrors — all default safe). */
  languagecodes: string;
  iso_3166_2: string;
  ssl_error: number;
  geo_lat: number;
  geo_long: number;
  lastchangetime_iso8601: string;
  lastcheckoktime_iso8601: string;
  clicktimestamp_iso8601: string;
}

/** Defaults for every field — applied to stored snapshots saved before newer keys existed. */
export const EMPTY_STATION: Station = {
  stationuuid: "",
  name: "Unknown station",
  url: "",
  url_resolved: "",
  homepage: "",
  favicon: "",
  tags: "",
  country: "",
  countrycode: "",
  state: "",
  language: "",
  codec: "",
  bitrate: 0,
  hls: 0,
  votes: 0,
  clickcount: 0,
  clicktrend: 0,
  lastcheckok: 1,
  languagecodes: "",
  iso_3166_2: "",
  ssl_error: 0,
  geo_lat: 0,
  geo_long: 0,
  lastchangetime_iso8601: "",
  lastcheckoktime_iso8601: "",
  clicktimestamp_iso8601: "",
};

/** Fill defaults for snapshots persisted before newer schema keys existed. */
export function withStationDefaults(snapshot: Partial<Station>): Station {
  return { ...EMPTY_STATION, ...snapshot };
}

/** String field with default: non-string values fall back. */
function stringField(row: Record<string, unknown>, key: string, fallback: string): string {
  const value = row[key];
  return typeof value === "string" ? value : fallback;
}

/** Coerced number field with default: numeric strings coerce, NaN falls back. */
function numberField(row: Record<string, unknown>, key: string, fallback: number): number {
  const coerced = Number(row[key]);
  return Number.isNaN(coerced) ? fallback : coerced;
}

/** Parse one station; null when the row is missing its uuid. */
export function parseStation(row: unknown): Station | null {
  if (!isRecord(row)) return null;
  if (Array.isArray(row)) return null;
  const record: Record<string, unknown> = row;
  const stationuuid = record.stationuuid;
  if (typeof stationuuid !== "string" || stationuuid.length === 0) return null;
  const parsed: Station = {
    stationuuid,
    name: stringField(record, "name", "Unknown station"),
    url: stringField(record, "url", ""),
    url_resolved: stringField(record, "url_resolved", ""),
    homepage: stringField(record, "homepage", ""),
    favicon: stringField(record, "favicon", ""),
    tags: stringField(record, "tags", ""),
    country: stringField(record, "country", ""),
    countrycode: stringField(record, "countrycode", ""),
    state: stringField(record, "state", ""),
    language: stringField(record, "language", ""),
    codec: stringField(record, "codec", ""),
    bitrate: numberField(record, "bitrate", 0),
    hls: numberField(record, "hls", 0),
    votes: numberField(record, "votes", 0),
    clickcount: numberField(record, "clickcount", 0),
    clicktrend: numberField(record, "clicktrend", 0),
    lastcheckok: numberField(record, "lastcheckok", 1),
    languagecodes: stringField(record, "languagecodes", ""),
    iso_3166_2: stringField(record, "iso_3166_2", ""),
    ssl_error: numberField(record, "ssl_error", 0),
    geo_lat: numberField(record, "geo_lat", 0),
    geo_long: numberField(record, "geo_long", 0),
    lastchangetime_iso8601: stringField(record, "lastchangetime_iso8601", ""),
    lastcheckoktime_iso8601: stringField(record, "lastcheckoktime_iso8601", ""),
    clicktimestamp_iso8601: stringField(record, "clicktimestamp_iso8601", ""),
  };
  const clean = splitQualityFromName(parsed.name);
  const apiCodec = /^unknown$/i.test(parsed.codec) ? "" : parsed.codec;
  return {
    ...parsed,
    name: clean.name,
    bitrate: parsed.bitrate > 0 ? parsed.bitrate : clean.bitrate,
    codec: apiCodec === "" ? clean.codec : apiCodec,
  };
}

/** Parse a station list, dropping malformed rows (mirrors DecodeJson #2). */
export function parseStations(payload: unknown): Station[] {
  if (!Array.isArray(payload)) return [];
  const out: Station[] = [];
  for (const row of payload) {
    const station = parseStation(row);
    if (station) out.push(station);
  }
  return out;
}

/**
 * Upstream rows sometimes carry playlist junk (seen 2026-09-20: a stored
 * `url` of `...aac??direct=true&...%20#EXTINF:0,Absolute%2080s` — a doubled
 * `?` plus an M3U `#EXTINF` line fused onto the query). Browsers request that
 * verbatim, so strip it before handing a URL to `<audio>`. Idempotent — safe
 * on already-clean URLs.
 */
export function sanitizeStreamUrl(raw: string): string {
  if (raw === "") return "";
  let url = raw.trim();
  if (url === "") return "";
  // M3U playlist line fused onto the URL (literal or %20-encoded space).
  const extinf = url.search(/#EXTINF/i);
  if (extinf >= 0) url = url.slice(0, extinf);
  // Whitespace/newlines from concatenated playlist lines; fragments are never
  // sent to a stream server, so drop those too.
  const boundary = url.search(/[\s#]/);
  if (boundary >= 0) url = url.slice(0, boundary);
  url = url.trim().replace(/(?<trail>\s|%20)+$/i, "");
  // Doubled `?` from `base + "?" + query` joins (`..aac??direct=true`).
  url = url.replaceAll(/\?{2,}/g, "?").replaceAll("?&", "?");
  return url;
}

/** Port of `Utils.urlIndicatesHlsStream()` — HLS needs native handling. */
export function isHlsUrl(streamUrl: string): boolean {
  return /.*\.m3u8(?<suffix>[#?\s].*)?$/.test(sanitizeStreamUrl(streamUrl));
}

/**
 * `true` for plain-`http://` streams. Unplayable from an `https://` page
 * (mixed-content block on web, cleartext block in the APK WebView) — callers
 * should say so instead of showing a generic failure.
 */
export function isInsecureHttpStream(streamUrl: string): boolean {
  return /^http:\/\//i.test(sanitizeStreamUrl(streamUrl));
}

/** Best-known playable URL without a network round-trip (sanitized). */
export function pickPlayableUrl(station: Station): string {
  return canonicalStreamUrl(station.url_resolved || station.url);
}

/**
 * Hosts verified to serve the same stream over TLS when the directory still
 * lists `http://` (checked 2026-09-23: BBC HLS on Akamai 301s http→https and
 * plays, yet both `url` and `url_resolved` stay http; Global's
 * media-the.musicradio.com serves byte-identical Icecast audio + ICY
 * metadata over TLS — the directory can't prove the upgrade, so the client
 * canonicalizes it). Exact-host allowlist on purpose: blind scheme-swaps on
 * unverified hosts surface as misleading TLS errors. Verify a candidate by
 * loading its https variant directly before adding it here.
 *
 * Every entry must be a MEDIA playlist whose segment lines are relative, so
 * the https upgrade carries to the segments. A host serving a MASTER
 * playlist whose variants are absolute `http://` URLs must never be added:
 * the upgrade only reaches the master, the demuxer then follows its body to
 * http variants, and the page logs a mixed-content warning per variant and
 * per segment. `a.files.bbci.co.uk` is exactly that shape (BBC Afrique and
 * Arabic Radio live there) — it stays out deliberately, and those stations
 * are reachable through their Akamai rows instead.
 */
const HTTPS_UPGRADE_HOSTS = new Set([
  "as-hls-ww-live.akamaized.net",
  "as-hls-ww.live.cf.md.bbci.co.uk",
  "media-the.musicradio.com",
]);

/** Lowercase hostname of an absolute URL, or "" when unparseable. Never throws. */
export function hostOfUrl(raw: string): string {
  try {
    return new URL(raw.trim()).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** `true` when the URL's host is a verified https-upgrade host. */
export function isHttpsUpgradeHost(raw: string): boolean {
  return HTTPS_UPGRADE_HOSTS.has(hostOfUrl(raw));
}

/**
 * Canonical stream URL: sanitize, then rewrite `http://` → `https://` for
 * verified upgrade hosts only. Idempotent. Unknown hosts pass through
 * untouched (the web loader still blind-upgrades on secure pages; the
 * native service keeps the original URL for those).
 */
export function canonicalStreamUrl(raw: string): string {
  const clean = sanitizeStreamUrl(raw);
  if (/^http:\/\//i.test(clean) && isHttpsUpgradeHost(clean)) {
    return clean.replace(/^http:\/\//i, "https://");
  }
  return clean;
}

/**
 * Rewrite `http://` to `https://` when the current page is itself secure.
 * Browsers auto-upgrade (or block) insecure subresources on `https://` pages
 * with a console warning per request — an HLS playlist fans out into a
 * warning per segment — so upgrade at the source instead. No-op on `http://`
 * pages (local dev) and during SSR, where there is no page protocol. Never
 * applied to the native-service URL: Media3 plays plain HTTP fine, and an
 * upgrade could break HTTP-only stations there.
 */
export function upgradeInsecureUrl(raw: string): string {
  if (!/^http:\/\//i.test(raw)) return raw;
  if (globalThis.window === undefined) return raw;
  if (globalThis.window.location?.protocol !== "https:") return raw;
  return raw.replace(/^http:\/\//i, "https://");
}

/**
 * `true` when the URL can actually load from an `https://` page or the APK
 * WebView: a non-empty `https://` URL. Plain-`http://` streams never play
 * there (Chrome auto-upgrades them onto legacy edges whose TLS aborts; the
 * WebView blocks cleartext outright), and empty URLs play nowhere.
 */
export function isPlayableStreamUrl(streamUrl: string): boolean {
  return /^https:\/\//i.test(sanitizeStreamUrl(streamUrl));
}

/**
 * Drop rows that can never play (unverified HTTP-only or missing URL).
 * `http://` rows on verified upgrade hosts survive as canonical `https://`
 * (see `canonicalStreamUrl`). Discovery lists only — favourites/history
 * keep the user's saved rows (tapping one explains why it won't play
 * instead of silently vanishing).
 */
export function filterPlayableStations(stations: Station[]): Station[] {
  return stations.filter((station) => isPlayableStreamUrl(pickPlayableUrl(station)));
}

const QUALITY_PATTERN = /\b(?<rate>\d+(?:\.\d+)?)\s*(?:k|kbps|kb\/s)\b/i;
const BRACKET_GROUP_PATTERN = /\((?<paren>[^()]*)\)|\[(?<square>[^[\]]*)\]/g;
const CODEC_PATTERN = /\b(?<codec>mp3|aac\+|aac|ogg|opus|flac|wma|m4a|wav)(?![a-zA-Z0-9])/i;

function tidyTitle(raw: string): string {
  return raw
    .replaceAll(/\s{2,}/g, " ")
    .replace(/\s+[-–—:|/]\s*$/u, "")
    .trim();
}

/** Pull a bitrate + codec out of one bracket group; null when nothing useful inside. */
function parseBracketGroup(inner: string): { bitrate: number; codec: string; rest: string } {
  const rate = QUALITY_PATTERN.exec(inner);
  const codec = CODEC_PATTERN.exec(inner);
  const bitrate = rate?.groups?.rate ? Math.round(Number(rate.groups.rate)) : 0;
  let rest = inner;
  if (rate) rest = rest.replace(rate[0], "");
  if (codec?.groups?.codec) rest = rest.replace(codec[0], "");
  rest = tidyTitle(rest.replaceAll(/[-–—:|/,]/g, " "));
  return {
    bitrate: Number.isFinite(bitrate) ? bitrate : 0,
    codec: codec?.groups?.codec ? codec.groups.codec.toUpperCase() : "",
    rest,
  };
}

/**
 * Titles often carry stream facts ("BBC Radio 1 128K", "Classic Vinyl HD
 * 320k AAC", "Jazz FM (128kbps MP3)") while the API reports 0/UNKNOWN.
 * Split those tokens out: clean title + bitrate/codec for the subtitle.
 * Bare codec words are only trusted inside brackets ("MP3 Radio" keeps its
 * name); bare `128K`-style rates are distinctive enough anywhere. Guards
 * callsigns like "102.5 KZOK" (no boundary after the K, so no match).
 */
export function splitQualityFromName(raw: string): { name: string; bitrate: number; codec: string } {
  let name = raw;
  let bitrate = 0;
  let codec = "";
  name = name.replaceAll(BRACKET_GROUP_PATTERN, (_group, paren: string, square: string) => {
    const parsed = parseBracketGroup(paren ?? square ?? "");
    if (parsed.bitrate > 0 && bitrate === 0) bitrate = parsed.bitrate;
    if (parsed.codec !== "" && codec === "") codec = parsed.codec;
    // Drop the brackets only when nothing meaningful remains inside.
    return parsed.rest === "" ? " " : `(${parsed.rest})`;
  });
  const bare = QUALITY_PATTERN.exec(name);
  if (bare?.groups?.rate && bitrate === 0) {
    const parsed = Math.round(Number(bare.groups.rate));
    if (Number.isFinite(parsed)) bitrate = parsed;
  }
  if (bare) name = name.replace(bare[0], "");
  name = tidyTitle(name);
  if (name === "") return { name: raw, bitrate: 0, codec: "" };
  return { name, bitrate, codec };
}
