import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export const POINTER_FILES = [
  ".claude/rules/parse.md",
  ".cursor/rules/parse.mdc",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
];

// SessionStart refreshes the brief peek every 5 minutes so newly created
// opportunities surface quickly, while pre-compact anchors remain valid across
// long sessions.
export const BRIEF_CACHE_TTL_MS = 5 * 60 * 1000;
export const COMPACT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function hashText(text) {
  return createHash("sha256").update(text).digest("hex");
}

export function briefCachePath(cwd, home = homedir()) {
  return join(home, ".cache/parse", "brief-peek-" + hashText(cwd) + ".json");
}

export function readBriefCacheSync(
  cwd,
  { ttlMs = BRIEF_CACHE_TTL_MS, home = homedir() } = {},
) {
  try {
    const raw = readFileSync(briefCachePath(cwd, home), "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const age = Date.now() - Number(parsed.at ?? 0);
    if (!Number.isFinite(age) || age < 0 || age >= ttlMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

function cleanText(value, maxChars = 160) {
  if (typeof value !== "string") return "";
  const trimmed = value.replace(/\s+/gu, " ").trim();
  if (!trimmed) return "";
  return trimmed.length > maxChars
    ? trimmed.slice(0, maxChars - 1) + "…"
    : trimmed;
}

/** The repository's own list of phrases to keep out. Parse sends none. */
export const LOCAL_RULES_FILE = ".parse/rules.json";

/** The phrases in that file. Null when there is no file, which is not the
 * same as a file with none. */
export function readLocalRulesSync(cwd) {
  let raw;
  try {
    raw = readFileSync(join(cwd, LOCAL_RULES_FILE), "utf8");
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed?.rules ?? parsed?.do_not_claim ?? parsed?.doNotClaim);
  return (Array.isArray(list) ? list : [])
    .map((entry) =>
      cleanText(
        typeof entry === "string"
          ? entry
          : (entry?.statement ?? entry?.claim ?? entry?.text ?? ""),
        300,
      ),
    )
    .filter(Boolean);
}

/** Extracts a compact, deterministic session anchor from a `get_brief` reply
 * so `pre-compact` (context re-anchoring) operates synchronously without extra network calls. */
export function extractSessionAnchor(data) {
  if (!data || typeof data !== "object") return null;
  const openBlockers = (
    Array.isArray(data.verifiedIssues) ? data.verifiedIssues : []
  )
    .slice(0, 5)
    .map((issue) => ({
      id: typeof issue?.id === "string" ? issue.id : null,
      kind: typeof issue?.kind === "string" ? issue.kind : null,
      headline: cleanText(issue?.headline ?? issue?.title ?? "", 100),
    }))
    .filter((issue) => issue.id || issue.headline);

  const deadEnds = (
    Array.isArray(data.memory?.deadEnds) ? data.memory.deadEnds : []
  )
    .slice(0, 5)
    .map((entry) => ({
      target: cleanText(entry?.target ?? "", 100) || null,
      summary: cleanText(entry?.summary ?? "", 120),
    }))
    .filter((entry) => entry.summary);

  const brandName = cleanText(
    data.guardrails?.brand_name ??
      data.brands?.[0]?.name ??
      data.brand?.name ??
      "",
    80,
  );
  const brandId =
    typeof data.guardrails?.brand === "string"
      ? data.guardrails.brand
      : typeof data.brands?.[0]?.id === "string"
        ? data.brands[0].id
        : typeof data.brand?.id === "string"
          ? data.brand.id
          : null;

  if (
    !brandName &&
    !brandId &&
    openBlockers.length === 0 &&
    deadEnds.length === 0
  ) {
    return null;
  }

  return {
    ...(brandName || brandId
      ? {
          brand: {
            ...(brandId ? { id: brandId } : {}),
            ...(brandName ? { name: brandName } : {}),
          },
        }
      : {}),
    openBlockers,
    deadEnds,
  };
}

export async function hasPointer(cwd) {
  for (const file of POINTER_FILES) {
    try {
      const text = await readFile(join(cwd, file), "utf8");
      if (
        text.includes("<!-- BEGIN parse-agent -->") ||
        (file.startsWith(".") && text.includes("call Parse (`get_brief`,"))
      )
        return true;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
    }
  }
  return false;
}

export function hasPointerSync(cwd) {
  for (const file of POINTER_FILES) {
    try {
      const text = readFileSync(join(cwd, file), "utf8");
      if (
        text.includes("<!-- BEGIN parse-agent -->") ||
        (file.startsWith(".") && text.includes("call Parse (`get_brief`,"))
      )
        return true;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
    }
  }
  return false;
}

export function output(hookEventName, additionalContext) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName, additionalContext },
  });
}

export async function input() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

export function inputSync() {
  const raw = readFileSync(0, "utf8");
  return JSON.parse(raw || "{}");
}
