import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPACT_CACHE_TTL_MS,
  hasPointerSync,
  inputSync,
  output,
  readBriefCacheSync,
} from "./context.mjs";

/** Deterministic PreCompact hook: re-anchors the brand's `Do not claim`
 * guardrails, active Blocker `iss_` IDs, and known dead ends directly from
 * the cached `get_brief` snapshot so long sessions never drop truth rules or
 * repeat failed outreach after chat compaction. Silent when no cache exists. */
export function preCompact(event) {
  const cwd = resolve(event?.cwd ?? process.cwd());
  if (!hasPointerSync(cwd)) return;
  const cached = readBriefCacheSync(cwd, { ttlMs: COMPACT_CACHE_TTL_MS });
  const anchor = cached?.anchor;
  if (!anchor || typeof anchor !== "object") return;

  const lines = [];
  const brandLabel = anchor.brand?.name
    ? anchor.brand.id
      ? `${anchor.brand.name} (${anchor.brand.id})`
      : anchor.brand.name
    : anchor.brand?.id ?? null;
  lines.push(
    brandLabel ? `[Parse context anchor: ${brandLabel}]` : "[Parse context anchor]",
  );

  if (Array.isArray(anchor.doNotClaim) && anchor.doNotClaim.length > 0) {
    lines.push(
      `Do not claim: ${anchor.doNotClaim.slice(0, 8).map((r) => `"${r}"`).join("; ")}`,
    );
  }
  if (Array.isArray(anchor.openBlockers) && anchor.openBlockers.length > 0) {
    const items = anchor.openBlockers
      .slice(0, 5)
      .map((item) =>
        item.id && item.headline
          ? `${item.id} (${item.headline})`
          : (item.id ?? item.headline),
      )
      .filter(Boolean);
    if (items.length > 0) {
      lines.push(`Open blockers: ${items.join("; ")}`);
    }
  }
  if (Array.isArray(anchor.deadEnds) && anchor.deadEnds.length > 0) {
    const items = anchor.deadEnds
      .slice(0, 4)
      .map((entry) =>
        entry.target ? `${entry.target}: ${entry.summary}` : entry.summary,
      )
      .filter(Boolean);
    if (items.length > 0) {
      lines.push(`Already tried (do not repeat): ${items.join("; ")}`);
    }
  }

  if (lines.length <= 1) return;
  lines.push(
    "Verify live fixes with log_work(issueId, target, kind: \"site_fix\", status: \"shipped\", verify: true) (or status: \"published\" for page_written/page_edit) or parse-gl verify <url> --issue iss_...",
  );
  return output("PreCompact", lines.join("\n"));
}

const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint && process.env.PARSE_NO_HOOKS !== "1") {
  try {
    const message = preCompact(inputSync());
    if (message) console.log(message);
  } catch {
    /* A compaction hook never interrupts the agent. */
  }
}
