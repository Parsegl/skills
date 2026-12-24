// Generated from shared/robots-parser.ts, shared/robots-access.ts, shared/site-readability.ts, shared/agent-readiness.ts, and shared/do-not-claim-check.ts by npm run docs:skill.
export const PROBE_MIN_VISIBLE_CHARS = 500;
export const ENGINE_CRAWLERS_BY_PLATFORM = {
  "chatgpt_search": [
    "OAI-SearchBot"
  ],
  "google_ai_mode": [
    "Googlebot"
  ],
  "perplexity": [
    "PerplexityBot"
  ],
  "claude": [
    "Claude-SearchBot"
  ]
};
export const BLOCKING_ENGINE_CRAWLERS = ["OAI-SearchBot","Googlebot","PerplexityBot","Claude-SearchBot"];
export const AGENT_DISCOVERY_PATHS = {
  "mcpJson": "/.well-known/mcp.json",
  "mcpServerCard": "/.well-known/mcp/server-card.json",
  "agentCard": "/.well-known/agent-card.json",
  "llmsTxt": "/llms.txt"
};
export const COMMERCE_DISCOVERY_PATHS = {
  "pricingJson": "/.well-known/pricing.json",
  "ucp": "/.well-known/ucp"
};
export const AGENT_DISCOVERY_RELS = ["mcp","agent-card","llms-txt","api-catalog"];

/**
 * Pure RFC 9309 robots.txt parser and path matcher with zero external imports,
 * shared by `shared/robots-access.ts` and the standalone `parse-gl` CLI.
 *
 * Matching follows RFC 9309 for one path: a crawler obeys the groups naming
 * its product token (case-insensitive, several groups combine), else the `*`
 * groups; of the rules matching the path, the longest wins, and a tie goes to
 * Allow. `*` matches any run of characters and a trailing `$` anchors the end.
 */
const MAX_ROBOTS_RULES = 5_000;
const MAX_ROBOTS_RULE_LENGTH = 2_048;
/** `line.replace(/#.*$/, "")`: from the first `#` after the last line end the
 * split left in the line. The pattern itself goes over the line again from
 * every `#` when such an end stands behind them. */
function withoutComment(line) {
    const lastEnd = Math.max(line.lastIndexOf("\r"), line.lastIndexOf("\u2028"), line.lastIndexOf("\u2029"));
    const at = line.indexOf("#", lastEnd + 1);
    return at < 0 ? line : line.slice(0, at);
}
function parseRobots(text) {
    const groups = [];
    let current = null;
    let lastWasAgent = false;
    let totalRules = 0;
    text.split(/\r?\n/).forEach((rawLine, index) => {
        const line = withoutComment(rawLine).trim();
        const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
        if (!match)
            return;
        const field = (match[1] ?? "").toLowerCase();
        const value = (match[2] ?? "").trim();
        if (field === "user-agent") {
            if (!current || !lastWasAgent) {
                current = { agents: [], rules: [] };
                groups.push(current);
            }
            current.agents.push(value.toLowerCase());
            lastWasAgent = true;
            return;
        }
        if (field !== "allow" && field !== "disallow")
            return;
        lastWasAgent = false;
        if (!current ||
            !value.startsWith("/") ||
            value.length > MAX_ROBOTS_RULE_LENGTH ||
            totalRules >= MAX_ROBOTS_RULES)
            return;
        totalRules++;
        current.rules.push({
            allow: field === "allow",
            path: normalizedRobotsPath(value),
            line: index + 1,
        });
    });
    return groups;
}
/** RFC 9309: compare UTF-8 escapes and decode only unreserved ASCII octets. */
function normalizedRobotsPath(value) {
    return value
        .replace(/[\uD800-\uDFFF]/gu, "\uFFFD")
        .replace(/%[0-9a-f]{2}|[^\x00-\x7f]/giu, (part) => {
        if (!part.startsWith("%"))
            return encodeURIComponent(part);
        const character = String.fromCharCode(Number.parseInt(part.slice(1), 16));
        return /^[a-z0-9._~-]$/i.test(character) ? character : part.toUpperCase();
    });
}
/** RFC 9309's wildcard (`*`) and end anchor (`$`): each part between stars at
 * its first place after the one before, the last at the end when anchored. */
function ruleMatches(pattern, path) {
    const anchored = pattern.endsWith("$");
    const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
    const first = parts[0] ?? "";
    if (parts.length === 1)
        return anchored ? path === first : path.startsWith(first);
    if (!path.startsWith(first))
        return false;
    let at = first.length;
    const last = parts.length - 1;
    for (let index = 1; index < last; index += 1) {
        const part = parts[index] ?? "";
        const found = path.indexOf(part, at);
        if (found < 0)
            return false;
        at = found + part.length;
    }
    const end = parts[last] ?? "";
    return anchored
        ? path.length - end.length >= at && path.endsWith(end)
        : path.indexOf(end, at) >= 0;
}
function groupsFor(groups, agent) {
    const token = agent.toLowerCase();
    const own = groups.filter((group) => group.agents.includes(token));
    return own.length > 0
        ? own
        : groups.filter((group) => group.agents.includes("*"));
}
/** The rule that decides `path` for the agent; null when none matches. */
function decidingRule(rules, path) {
    let best = null;
    const normalizedPath = normalizedRobotsPath(path);
    for (const rule of rules) {
        if (!ruleMatches(rule.path, normalizedPath))
            continue;
        if (!best ||
            rule.path.length > best.path.length ||
            (rule.path.length === best.path.length && rule.allow && !best.allow))
            best = rule;
    }
    return best;
}
/** Whether the named crawler may read this path under the site's own rules. */
export function robotsAllowsPath(text, agent, path) {
    if (!text)
        return true;
    const rules = groupsFor(parseRobots(text), agent).flatMap((group) => group.rules);
    return decidingRule(rules, path)?.allow !== false;
}
/**
 * The agents, in the order given, that robots.txt keeps off the site root,
 * each with the line that does it. A missing robots.txt (null) blocks none.
 */
export function robotsRootBlocks(robotsText, agents) {
    if (!robotsText)
        return [];
    const groups = parseRobots(robotsText);
    return agents.flatMap((agent) => {
        const rule = decidingRule(groupsFor(groups, agent).flatMap((group) => group.rules), "/");
        return rule && !rule.allow ? [{ agent, line: rule.line }] : [];
    });
}
/**
 * Every (agent, path) robots.txt keeps off, each with the line that does it,
 * agents in the order given, then paths in the order given. RFC 9309 for each
 * path: the agent's own groups (else `*`), the longest matching rule, a tie
 * to Allow. A missing robots.txt (null) blocks none.
 */
export function robotsPathBlocks(robotsText, agents, paths) {
    if (!robotsText)
        return [];
    const groups = parseRobots(robotsText);
    return agents.flatMap((agent) => {
        const rules = groupsFor(groups, agent).flatMap((group) => group.rules);
        return paths.flatMap((path) => {
            const rule = decidingRule(rules, path);
            return rule && !rule.allow ? [{ agent, path, line: rule.line }] : [];
        });
    });
}

/**
 * Deterministic `Do not claim` guardrail checker shared across the worker
 * (`verify-issue.ts`), CLI (`parse-gl facts check` / `ci` / `verify`), and
 * Claude/editor plugin hooks (`post-edit.mjs`).
 *
 * Pure TypeScript with zero Node built-in imports so `npm run docs:skill`
 * can transpile it cleanly into `ci-rules.generated.mjs` for both `cli-npm`
 * and `plugins/parse-agent`.
 */
const NEGATION_PREFIX = /\b(?:do\s+not|don['’]t|does\s+not|doesn['’]t|did\s+not|didn['’]t|not\s+offer(?:ed|ing)?|not\s+support(?:ed|ing)?|not\s+include(?:d|s)?|not\s+available|no\s+longer|without|never|cannot|can['’]t|no|not|unavailable|unsupported|excludes?|excluding)\s+(?:(?:offer|support|include|provide|have|claim|currently)\s+)?(?:a\s+|an\s+|any\s+|the\s+)?$/i;
const LEADING_RULE_NEGATION = /^(?:(?:we|the\s+brand|the\s+company)\s+)?(?:do\s+not|don['’]t|does\s+not|doesn['’]t|never|cannot|can['’]t)\s+(?:offer|support|include|provide|have|claim|sell|serve|target)\s+(?:a\s+|an\s+|any\s+|the\s+)?|^(?:not\s+offered|not\s+supported|not\s+our\s+buyer|do\s+not\s+claim)\s*[:\-–—]\s*|^(?:no|not)\s+(?:longer\s+)?(?:a\s+|an\s+|any\s+)?/i;
function extensionOf(filePath) {
    const clean = filePath.split(/[?#]/u, 1)[0] ?? "";
    const dot = clean.lastIndexOf(".");
    if (dot < 0)
        return "";
    return clean.slice(dot).toLowerCase();
}
function stripMarkupPreserveLines(content, filePath, forceHtml = false) {
    const ext = extensionOf(filePath);
    if (forceHtml || ext === ".html" || ext === ".htm") {
        return String(content)
            .replace(/<!--[\s\S]*?-->/gu, (block) => block.replace(/[^\n]/gu, " "))
            .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/giu, (block) => block.replace(/[^\n]/gu, " "))
            .replace(/<[^>]+>/gu, " ");
    }
    return String(content)
        .replace(/```[\s\S]*?```/gu, (block) => block.replace(/[^\n]/gu, " "))
        .replace(/[*_`~]/gu, "");
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
function tokenizeRule(text) {
    return text
        .trim()
        .split(/[^a-z0-9]+/iu)
        .filter(Boolean);
}
/** Extracts the positive claim phrase to match from a `Do not claim` rule.
 * Rules written as negated sentences (e.g. "We do not offer a free trial" or
 * "Does not offer self-hosted on-prem deployment") strip their leading
 * negation when the remaining phrase still has >= 2 tokens or >= 5 chars, so
 * affirmative copy ("Start your free trial") is caught while negated copy
 * ("We do not offer a free trial") is still allowed via `NEGATION_PREFIX`. */
export function normalizeDoNotClaimPhrase(rule) {
    const trimmed = String(rule ?? "").trim();
    if (!trimmed)
        return "";
    const stripped = trimmed.replace(LEADING_RULE_NEGATION, "").trim();
    if (stripped && stripped !== trimmed) {
        const tokens = tokenizeRule(stripped);
        if (tokens.length >= 2 || stripped.length >= 5) {
            return stripped;
        }
    }
    return trimmed;
}
function ruleToPattern(rule) {
    const phrase = normalizeDoNotClaimPhrase(rule);
    const tokens = tokenizeRule(phrase);
    if (tokens.length === 0)
        return null;
    const body = tokens.map(escapeRegExp).join("[\\s\\-_/.,;:()]+");
    return new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, "gi");
}
/** Checks Markdown, HTML, or source text against `Do not claim` rules while
 * honoring nearby negation prefixes ("does not offer X"). Returns 1-based
 * line/column hits with trimmed excerpts. */
export function checkTextAgainstDoNotClaim(content, rules, filePath = "<input>", options) {
    const cleaned = stripMarkupPreserveLines(content, filePath, options?.html === true);
    const lines = cleaned.split(/\r?\n/u);
    const violations = [];
    for (const rule of rules) {
        const pattern = ruleToPattern(rule);
        if (!pattern)
            continue;
        lines.forEach((line, index) => {
            pattern.lastIndex = 0;
            let match;
            while ((match = pattern.exec(line)) !== null) {
                const before = line.slice(Math.max(0, match.index - 48), match.index);
                if (NEGATION_PREFIX.test(before))
                    continue;
                violations.push({
                    file: filePath,
                    line: index + 1,
                    column: match.index + 1,
                    rule,
                    excerpt: line.trim().slice(0, 140),
                });
            }
        });
    }
    return violations;
}
