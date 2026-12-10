import { createFileRoute } from "@tanstack/react-router";

import HomePage from "@/pages/Home";

/** Only non-empty strings survive; absent or malformed params stay undefined. */
function searchString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/**
 * Home search params, hand-validated (no zod): this route file is in the
 * initial bundle, and four optional strings do not justify pulling the
 * validation library into first paint. Unknown params are stripped.
 */
interface HomeSearch {
  q?: string;
  tag?: string;
  station?: string;
  play?: string;
}

function validateHomeSearch(search: Record<string, unknown>): HomeSearch {
  return {
    q: searchString(search.q),
    tag: searchString(search.tag),
    /** Shareable station link (`/?station=<uuid>`) — opens the detail sheet. */
    station: searchString(search.station),
    /** Agentic autoplay (`/?play=<uuid|alias|name>`, or `&play=1` with `?station=`). Stripped after resolving. */
    play: searchString(search.play),
  };
}

export const Route = createFileRoute("/")({
  validateSearch: validateHomeSearch,
  component: HomePage,
});
