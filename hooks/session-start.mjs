import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BRIEF_CACHE_TTL_MS,
  briefCachePath,
  extractSessionAnchor,
  hashText,
  hasPointer,
  input,
  output,
} from "./context.mjs";

const API_BASE = "https://agent.parse.gl";
const CLIENT_ID = "https://parse.gl/.well-known/parse-cli-client.json";
const TTL_MS = BRIEF_CACHE_TTL_MS;
const HOOK_TIMEOUT_MS = 1200;

const BLOCKER_KINDS = new Set([
  "crawler_blocked",
  "broken_own_page",
  "own_page_broken",
  "outdated_own_page",
  "deprecated_own_page_cited",
  "own_site_fact_conflict",
  "fact_contradicted",
  "agent_fact_contradiction",
  "warned_against",
  "negative_source_contagion",
  "shopping_hijack",
  "shopping_card_hijack",
]);

const digest = hashText;

function sanitizeSecret(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n]+/g, "").trim();
}

function secureUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new Error("Invalid OAuth endpoint.");
  return url;
}

async function fetchJson(url, init, signal) {
  const res = await fetch(url, {
    ...init,
    redirect: "error",
    signal,
  });
  if (!res.ok) throw Object.assign(new Error("HTTP " + res.status), { status: res.status });
  return res.json();
}

async function refreshOAuthToken(saved, credFile, signal) {
  if (!saved?.refreshToken) return null;
  let tokenEndpoint = saved.tokenEndpoint;
  let resource = API_BASE + "/mcp";
  if (!tokenEndpoint) {
    const protectedRes = await fetchJson(
      API_BASE + "/.well-known/oauth-protected-resource",
      { method: "GET" },
      signal,
    );
    if (protectedRes.resource !== resource) return null;
    const issuer = secureUrl(protectedRes.authorization_servers?.[0]);
    const basePath = issuer.pathname.replace(/\/$/, "");
    let metadata = null;
    for (const address of new Set([
      issuer.origin + "/.well-known/oauth-authorization-server" + basePath,
      issuer.origin + "/.well-known/openid-configuration" + basePath,
      issuer.origin + basePath + "/.well-known/openid-configuration",
    ])) {
      try {
        metadata = await fetchJson(address, { method: "GET" }, signal);
        break;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }
    if (!metadata?.token_endpoint) return null;
    tokenEndpoint = secureUrl(metadata.token_endpoint).href;
  }

  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: saved.refreshToken,
    client_id: CLIENT_ID,
    resource,
  });
  const token = await fetchJson(
    tokenEndpoint,
    { method: "POST", body: form },
    signal,
  );
  if (
    typeof token.access_token !== "string" ||
    !token.access_token ||
    String(token.token_type).toLowerCase() !== "bearer"
  ) {
    return null;
  }
  const updated = {
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? saved.refreshToken,
    ...(Number.isFinite(token.expires_in)
      ? { expiresAt: Date.now() + token.expires_in * 1000 }
      : {}),
  };
  await mkdir(dirname(credFile), { recursive: true, mode: 0o700 });
  const temp = credFile + "." + randomUUID();
  await writeFile(temp, JSON.stringify(updated) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  await rename(temp, credFile);
  return updated;
}

// Matches manage_opportunities(tab: "waiting_for_agent"): only suggested and
// active opportunities are unconditionally waiting on an agent. Opportunities
// in verifying are monitoring-only unless an unread wake event was emitted for
// verifying itself (e.g. day0_probe_failed, day7_reask_reminder, applied).
const WAITING_OPPORTUNITY_STATUSES = new Set(["active", "suggested"]);

const ACTIONABLE_WAKE_EVENT_STATUSES = new Set([
  ...WAITING_OPPORTUNITY_STATUSES,
  "verifying",
]);

const WAITING_OPPORTUNITY_EVENT_KINDS = new Set([
  "opportunity_needs_agent",
  "opportunity_recheck_due",
]);

const OPPORTUNITY_EVENT_KINDS = new Set([
  ...WAITING_OPPORTUNITY_EVENT_KINDS,
  "opportunity_needs_human",
]);

function firstNonEmptyString(...candidates) {
  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (trimmed) return trimmed;
    }
  }
  return "";
}

function normalizeOpportunityKey(rawId) {
  const trimmed = firstNonEmptyString(rawId).toLowerCase();
  if (!trimmed) return "";
  return trimmed.startsWith("itm_") ? trimmed.slice(4) : trimmed;
}

function normalizeLower(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function parseOpportunityEvent(item) {
  const kind = normalizeLower(item?.kind);
  const status = normalizeLower(item?.facts?.status ?? item?.status);
  const revision = Number.isSafeInteger(item?.facts?.revision)
    ? item.facts.revision
    : null;
  const rawRef = firstNonEmptyString(item?.ref);
  const parsedRef = /^\d+$/.test(rawRef) ? Number(rawRef) : null;
  const refNum = Number.isSafeInteger(parsedRef) ? parsedRef : null;
  return { kind, status, revision, refNum };
}

function isNonActionableOpportunityEvent(event) {
  return (
    !WAITING_OPPORTUNITY_EVENT_KINDS.has(event.kind) ||
    (event.status !== "" && !ACTIONABLE_WAKE_EVENT_STATUSES.has(event.status))
  );
}

function isNewerOpportunityEvent(candidate, current) {
  if (candidate.revision !== null && current.revision !== null) {
    if (candidate.revision !== current.revision) {
      return candidate.revision > current.revision;
    }
    if (
      candidate.refNum !== null &&
      current.refNum !== null &&
      candidate.refNum !== current.refNum
    ) {
      return candidate.refNum > current.refNum;
    }
    return (
      isNonActionableOpportunityEvent(candidate) &&
      !isNonActionableOpportunityEvent(current)
    );
  }
  if (
    candidate.refNum !== null &&
    current.refNum !== null &&
    candidate.refNum !== current.refNum
  ) {
    return candidate.refNum > current.refNum;
  }
  return false;
}

function collectKnownMemoryItems(memory) {
  const knownItems = new Map();
  const waitingIds = new Set();
  let anonymousWaiting = 0;

  const memoryItems =
    memory?.items && typeof memory.items === "object" ? memory.items : {};
  for (const [rawId, entry] of Object.entries(memoryItems)) {
    if (!entry || typeof entry !== "object") continue;
    const key = normalizeOpportunityKey(
      firstNonEmptyString(rawId, entry.opportunityId, entry.id, entry.item),
    );
    if (!key) continue;
    const kind = normalizeLower(entry.kind);
    const status = normalizeLower(entry.status);
    knownItems.set(key, { kind, status });
    if (kind === "opportunity" && WAITING_OPPORTUNITY_STATUSES.has(status)) {
      waitingIds.add(key);
    }
  }

  const openRows = Array.isArray(memory?.open?.rows) ? memory.open.rows : [];
  for (const row of openRows) {
    const key = normalizeOpportunityKey(
      firstNonEmptyString(row?.item, row?.opportunityId, row?.id),
    );
    const existing = key ? knownItems.get(key) : null;
    const kind = existing?.kind || normalizeLower(row?.kind);
    const status = existing?.status || normalizeLower(row?.status);
    if (key && (kind || status)) {
      knownItems.set(key, { kind, status });
    }
    if (kind === "opportunity" && WAITING_OPPORTUNITY_STATUSES.has(status)) {
      if (key) {
        waitingIds.add(key);
      } else {
        anonymousWaiting += 1;
      }
    }
  }

  const historyRows = [
    ...(Array.isArray(memory?.doneSince?.rows) ? memory.doneSince.rows : []),
    ...(Array.isArray(memory?.resultsIn) ? memory.resultsIn : []),
    ...(Array.isArray(memory?.due) ? memory.due : []),
  ];
  for (const row of historyRows) {
    const key = normalizeOpportunityKey(
      firstNonEmptyString(row?.item, row?.opportunityId, row?.id),
    );
    if (!key) continue;
    const existing = knownItems.get(key);
    const kind = existing?.kind || normalizeLower(row?.kind);
    const status = existing?.status || normalizeLower(row?.status ?? row?.to);
    if (kind || status) {
      knownItems.set(key, { kind, status });
    }
  }

  const openTotal = memory?.open?.total;
  const isOpenListComplete =
    Array.isArray(memory?.open?.rows) &&
    Number.isSafeInteger(openTotal) &&
    openTotal >= 0 &&
    openRows.length >= openTotal;

  return { knownItems, waitingIds, anonymousWaiting, isOpenListComplete };
}

function collectLatestOpportunityEvents(items) {
  const latestEventById = new Map();
  const anonymousEvents = [];
  if (!Array.isArray(items)) return { latestEventById, anonymousEvents };
  for (const item of items) {
    const event = parseOpportunityEvent(item);
    if (!OPPORTUNITY_EVENT_KINDS.has(event.kind)) continue;
    const key = normalizeOpportunityKey(
      firstNonEmptyString(item?.facts?.opportunityId, item?.subject),
    );
    if (!key) {
      anonymousEvents.push({ event, ref: firstNonEmptyString(item?.ref) });
      continue;
    }
    const current = latestEventById.get(key);
    if (!current || isNewerOpportunityEvent(event, current)) {
      latestEventById.set(key, event);
    }
  }
  return { latestEventById, anonymousEvents };
}

function countActionableVerifyingWakeEvents(
  latestEventById,
  knownItems,
  isOpenListComplete,
  alreadyCountedIds,
) {
  let count = 0;
  for (const [key, event] of latestEventById) {
    if (alreadyCountedIds.has(key)) continue;
    if (!WAITING_OPPORTUNITY_EVENT_KINDS.has(event.kind)) continue;
    if (event.status !== "verifying") continue;
    const known = knownItems.get(key);
    if (known) {
      if (known.kind && known.kind !== "opportunity") continue;
      if (known.status !== "verifying") continue;
      count += 1;
      continue;
    }
    if (isOpenListComplete) continue;
    count += 1;
  }
  return count;
}

function countWaitingForAgentOpportunities(data) {
  const { knownItems, waitingIds, anonymousWaiting, isOpenListComplete } =
    collectKnownMemoryItems(data?.memory);
  const { latestEventById, anonymousEvents } = collectLatestOpportunityEvents(
    data?.items,
  );

  if (
    Number.isSafeInteger(data?.waitingForAgentOpportunities) &&
    data.waitingForAgentOpportunities >= 0
  ) {
    // Authoritative count of suggested/active opportunities from get_brief,
    // plus any unread wake events emitted specifically for currently-verifying
    // opportunities (e.g. day0_probe_failed, day7_reask_reminder).
    const verifyingWakeCount = countActionableVerifyingWakeEvents(
      latestEventById,
      knownItems,
      isOpenListComplete,
      new Set(),
    );
    return data.waitingForAgentOpportunities + verifyingWakeCount;
  }

  if (Array.isArray(data?.waitingForAgentOpportunities)) {
    const explicitIds = new Set();
    let explicitAnonymous = 0;
    for (const entry of data.waitingForAgentOpportunities) {
      if (typeof entry === "string") {
        const key = normalizeOpportunityKey(entry);
        if (key) explicitIds.add(key);
        continue;
      }
      if (!entry || typeof entry !== "object") continue;
      const kind = normalizeLower(entry.kind);
      if (kind && kind !== "opportunity") continue;
      const status = normalizeLower(entry.status);
      if (status && !WAITING_OPPORTUNITY_STATUSES.has(status)) continue;
      const key = normalizeOpportunityKey(
        firstNonEmptyString(entry.opportunityId, entry.id, entry.item),
      );
      if (key) {
        explicitIds.add(key);
      } else {
        explicitAnonymous += 1;
      }
    }
    const verifyingWakeCount = countActionableVerifyingWakeEvents(
      latestEventById,
      knownItems,
      isOpenListComplete,
      explicitIds,
    );
    return explicitIds.size + explicitAnonymous + verifyingWakeCount;
  }

  const seenIds = new Set(waitingIds);
  let anonymousCount = anonymousWaiting;

  for (const [key, event] of latestEventById) {
    if (!WAITING_OPPORTUNITY_EVENT_KINDS.has(event.kind)) continue;
    const known = knownItems.get(key);
    if (known) {
      if (known.kind && known.kind !== "opportunity") continue;
      if (known.status) {
        if (
          WAITING_OPPORTUNITY_STATUSES.has(known.status) ||
          (known.status === "verifying" && event.status === "verifying")
        ) {
          seenIds.add(key);
        }
        continue;
      }
    }
    // When memory.open is complete (not capped/trimmed), every open
    // opportunity is already in memory.open.rows; an unread wake event for
    // an absent ID is stale (e.g. closed, dismissed, or snoozed).
    if (isOpenListComplete) continue;
    if (event.status && !ACTIONABLE_WAKE_EVENT_STATUSES.has(event.status)) {
      continue;
    }
    seenIds.add(key);
  }

  if (!isOpenListComplete) {
    const anonymousRefs = new Set();
    for (const { event, ref } of anonymousEvents) {
      if (isNonActionableOpportunityEvent(event)) continue;
      if (ref) {
        anonymousRefs.add(ref);
      } else {
        anonymousCount += 1;
      }
    }
    anonymousCount += anonymousRefs.size;
  }

  return seenIds.size + anonymousCount;
}

function summarizeBrief(data) {
  const waitingForAgent = countWaitingForAgentOpportunities(data);
  const verifiedIssues = Array.isArray(data?.verifiedIssues)
    ? data.verifiedIssues.length
    : 0;
  const issueItems = Array.isArray(data?.items)
    ? data.items.filter((item) => BLOCKER_KINDS.has(item?.kind)).length
    : 0;
  const blockers = verifiedIssues > 0 ? verifiedIssues : issueItems;

  let confirmNeeded = 0;
  if (Number.isSafeInteger(data?.confirmCount)) {
    confirmNeeded = data.confirmCount;
  } else if (Array.isArray(data?.factsToConfirm)) {
    confirmNeeded = data.factsToConfirm.length;
  } else if (Array.isArray(data?.guardrails?.confirmNeeded)) {
    confirmNeeded = data.guardrails.confirmNeeded.length;
  } else if (Array.isArray(data?.facts)) {
    confirmNeeded = data.facts.filter((f) =>
      ["needs_review", "needs_confirm", "unconfirmed", "amber_dual_pricing"].includes(
        String(f?.state ?? f?.status ?? "").toLowerCase(),
      ),
    ).length;
  } else if (Array.isArray(data?.items)) {
    confirmNeeded = data.items.filter(
      (item) => item?.kind === "fact_confirm_needed",
    ).length;
  }

  let aiUpdated = 0;
  if (Array.isArray(data?.aiUpdatedReceipts)) {
    aiUpdated = data.aiUpdatedReceipts.length;
  } else if (Array.isArray(data?.receipts)) {
    aiUpdated = data.receipts.filter((r) =>
      ["ai_updated", "ai updated"].includes(
        String(r?.stage ?? r?.proofStage ?? "").toLowerCase(),
      ),
    ).length;
  } else if (Array.isArray(data?.memory?.resultsIn)) {
    aiUpdated = data.memory.resultsIn.length;
  }

  const unread =
    (data?.items?.length ?? 0) +
    (data?.memory?.due?.length ?? 0) +
    (data?.memory?.resultsIn?.length ?? 0);

  return { waitingForAgent, blockers, confirmNeeded, aiUpdated, unread };
}

function formatSummaryMessage(summary) {
  const parts = [];
  if (summary.waitingForAgent > 0) {
    parts.push(
      `${summary.waitingForAgent} ${summary.waitingForAgent === 1 ? "Opportunity" : "Opportunities"} waiting for agent`,
    );
  }
  if (summary.blockers > 0) {
    parts.push(
      `${summary.blockers} open ${summary.blockers === 1 ? "Blocker" : "Blockers"}`,
    );
  }
  if (summary.confirmNeeded > 0) {
    parts.push(`Confirm (${summary.confirmNeeded})`);
  }
  if (summary.aiUpdated > 0) {
    parts.push(
      `${summary.aiUpdated} AI updated ${summary.aiUpdated === 1 ? "receipt" : "receipts"}`,
    );
  }
  if (parts.length > 0) {
    const call =
      summary.waitingForAgent > 0
        ? "Call manage_opportunities or get_brief for details."
        : "Call get_brief for details.";
    return `[Parse] ${parts.join(" · ")}. ${call}`;
  }
  if (summary.unread > 0) {
    return `[Parse] ${summary.unread} unread ${summary.unread === 1 ? "update" : "updates"} since your last brief. Call get_brief for details.`;
  }
  return null;
}

export async function sessionStart(event) {
  const cwd = resolve(event.cwd ?? process.cwd());
  if (!(await hasPointer(cwd))) return;
  const home = homedir();
  const credFile = join(home, ".config/parse/credentials.json");
  let key = sanitizeSecret(process.env.PARSE_API_KEY);
  let savedCredential = null;
  if (!key) {
    savedCredential = JSON.parse(await readFile(credFile, "utf8"));
    key = sanitizeSecret(
      savedCredential.apiKey || savedCredential.accessToken,
    );
  }
  if (!key) return;

  const signal = AbortSignal.timeout(HOOK_TIMEOUT_MS);
  if (
    savedCredential &&
    !savedCredential.apiKey &&
    savedCredential.refreshToken &&
    Number.isFinite(savedCredential.expiresAt) &&
    savedCredential.expiresAt <= Date.now() + 30_000
  ) {
    const refreshed = await refreshOAuthToken(savedCredential, credFile, signal);
    if (refreshed?.accessToken) {
      savedCredential = refreshed;
      key = sanitizeSecret(refreshed.accessToken);
    }
  }

  const cache = briefCachePath(cwd, home);
  const directory = dirname(cache);
  const identity = digest(key);
  let summary;
  try {
    const prior = JSON.parse(await readFile(cache, "utf8"));
    const age = Date.now() - prior.at;
    if (
      prior.identity === identity &&
      age >= 0 &&
      age < TTL_MS &&
      prior.summary &&
      Number.isSafeInteger(prior.summary.unread) &&
      Number.isSafeInteger(prior.summary.waitingForAgent)
    ) {
      summary = prior.summary;
    }
  } catch {
    /* A missing or damaged cache needs a fresh peek. */
  }

  if (!summary) {
    const requestBrief = (bearer) =>
      fetch(API_BASE + "/v1/tools/get_brief", {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + bearer,
        },
        body: JSON.stringify({ peek: true }),
      });

    let reply = await requestBrief(key);
    if (
      reply.status === 401 &&
      savedCredential &&
      !savedCredential.apiKey &&
      savedCredential.refreshToken
    ) {
      const refreshed = await refreshOAuthToken(
        savedCredential,
        credFile,
        signal,
      );
      if (!refreshed?.accessToken) return;
      key = sanitizeSecret(refreshed.accessToken);
      reply = await requestBrief(key);
    }
    if (!reply.ok) return;
    const { data } = await reply.json();
    summary = summarizeBrief(data);
    const anchor = extractSessionAnchor(data);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = cache + "." + randomUUID();
    await writeFile(
      temporary,
      JSON.stringify({
        identity: digest(key),
        summary,
        ...(anchor ? { anchor } : {}),
        at: Date.now(),
      }),
      { mode: 0o600, flag: "wx" },
    );
    await rename(temporary, cache);
  }

  const message = formatSummaryMessage(summary);
  if (message) return output("SessionStart", message);
}

const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint && process.env.PARSE_NO_HOOKS !== "1") {
  try {
    const message = await sessionStart(await input());
    if (message) console.log(message);
  } catch {
    /* Hooks stay silent when Parse is unavailable. */
  }
}
