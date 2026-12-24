import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BLOCKING_ENGINE_CRAWLERS,
  checkTextAgainstDoNotClaim,
  robotsRootBlocks,
} from "./ci-rules.generated.mjs";
import {
  hasPointerSync,
  inputSync,
  LOCAL_RULES_FILE,
  output,
  readLocalRulesSync,
} from "./context.mjs";

export const AI_SEARCH_CRAWLERS = [
  ...new Set([
    ...BLOCKING_ENGINE_CRAWLERS,
    "OAI-SearchBot",
    "ChatGPT-User",
    "Googlebot",
    "PerplexityBot",
    "Claude-SearchBot",
  ]),
];

const globs = JSON.parse(
  readFileSync(
    new URL("./marketing-globs.generated.json", import.meta.url),
    "utf8",
  ),
);
// All declared patterns are either a whole directory (/**) or a basename with optional *.
const patterns = globs.map((glob) => {
  const body = glob.slice(3);
  if (body.endsWith("/**"))
    return new RegExp("(?:^|/)" + body.slice(0, -3) + "/");
  return new RegExp(
    "(?:^|/)" + body.replaceAll(".", "\\.").replaceAll("*", "[^/]*") + "$",
    "i",
  );
});

function claimOnce(id, bucket) {
  try {
    writeFileSync(join(tmpdir(), "parse-hook-" + id + "-" + bucket), "", {
      flag: "wx",
      mode: 0o600,
    });
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
}

function readOptionalSync(fullPath) {
  try {
    return readFileSync(fullPath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  }
}

export function postEdit(event) {
  const cwd = resolve(event.cwd ?? process.cwd());
  const file = event.tool_input?.file_path;
  const id = event.session_id;
  if (
    typeof file !== "string" ||
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(id)
  )
    return;
  const fullPath = resolve(cwd, file);
  const relPath = relative(cwd, fullPath).split(sep).join("/");
  if (isAbsolute(relPath) || relPath === ".." || relPath.startsWith("../"))
    return;

  const isRobots = /(^|\/)robots\.txt$/i.test(relPath);
  const isLlms = /(^|\/)llms(-full)?\.txt$/i.test(relPath);
  const isMarketing = patterns.some((pattern) => pattern.test(relPath));
  if ((!isRobots && !isLlms && !isMarketing) || !hasPointerSync(cwd)) return;

  if (isRobots) {
    const robotsText = readOptionalSync(fullPath);
    if (robotsText !== null) {
      const blocked = robotsRootBlocks(robotsText, AI_SEARCH_CRAWLERS);
      if (blocked.length > 0) {
        const summary = blocked
          .map((entry) => `${entry.agent} (line ${entry.line})`)
          .join(", ");
        return output(
          "PostToolUse",
          `Parse blocker: ${relPath} blocks AI search crawler(s) on /: ${summary}. Allow ${AI_SEARCH_CRAWLERS.join(", ")} so AI engines can cite your pages.`,
        );
      }
    }
    if (!claimOnce(id, "crawler")) return;
    return output(
      "PostToolUse",
      `Parse check: ${relPath} allows AI search crawlers (${AI_SEARCH_CRAWLERS.join(", ")}). Run parse-gl ci --robots ${relPath} or fetch_live_pages after deploy.`,
    );
  }

  if (isLlms) {
    const llmsText = readOptionalSync(fullPath);
    if (llmsText !== null && llmsText.trim().length === 0) {
      return output(
        "PostToolUse",
        `Parse blocker: ${relPath} is empty. Add a site summary and Markdown links so AI agents can discover your pages.`,
      );
    }
    if (!claimOnce(id, "crawler")) return;
    const detail =
      llmsText !== null
        ? `${relPath} is non-empty (${llmsText.trim().length} chars)`
        : relPath;
    return output(
      "PostToolUse",
      `Parse check: ${detail}. Run parse-gl ci --llms ${relPath} before deploy.`,
    );
  }

  const rules = readLocalRulesSync(cwd);
  if (rules !== null && rules.length > 0) {
    const fileText = readOptionalSync(fullPath);
    if (fileText !== null) {
      const violations = checkTextAgainstDoNotClaim(fileText, rules, relPath);
      if (violations.length === 0) return;
      const first = violations[0];
      const more =
        violations.length > 1 ? ` (+${violations.length - 1} more)` : "";
      return output(
        "PostToolUse",
        `Parse blocker: ${relPath}:${first.line} says "${first.rule}", which ${LOCAL_RULES_FILE} keeps out${more}. Fix before shipping.`,
      );
    }
    return;
  }

  if (!claimOnce(id, "marketing")) return;
  const unchecked =
    rules === null
      ? `there is no rules file, so this edit was not checked for phrases to keep out. List them as a JSON array in ${LOCAL_RULES_FILE}.`
      : `${LOCAL_RULES_FILE} holds no rules, so this edit was not checked for phrases to keep out.`;
  return output(
    "PostToolUse",
    `Parse reminder: ${unchecked} Record published URLs with manage_opportunities (action: "mark_shipped") to track Shipped -> Live on page -> AI updated.`,
  );
}

const isEntrypoint =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint && process.env.PARSE_NO_HOOKS !== "1") {
  try {
    const message = postEdit(inputSync());
    if (message) console.log(message);
  } catch {
    /* An editor hook never interrupts an edit. */
  }
}
