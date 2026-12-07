# Agency Portfolio Operations, Parquet SQL Exports, and Scheduled Routines

Operate Parse across many client brands (agencies with `$0` per-client fees on one shared credit pool), run local DuckDB SQL over full exported datasets, and run idempotent recurring agent routines without duplicating teammate work.

## 1. Multi-brand portfolio triage (agencies and multi-product teams)

- **Portfolio brief (1 call):**
  ```json get_brief
  { "view": "portfolio" }
  ```
  Surfaces every tracked workspace brand with open Blocker counts, Opportunities, unconfirmed `Confirm (N)` facts, `AI updated` receipts, and 30-day spend.
- **Paginated brand list & call receipt audit:**
  ```json get_account
  { "view": "brands" }
  ```
  Use `{"view": "receipt"}` to inspect recent credit spend and tool receipts mirrored on `/app/agents`.
- **Batch issue triage across brands (`manage_issues`, when listed in `tools/list`):**
  ```json manage_issues
  { "action": "list", "tier": "blocker", "status": ["open", "in_progress"] }
  ```
  Supports batch `dismiss` (up to 100 with reason), `reopen`, `note`, and read-only `preview_verify` without mutating state. If `manage_issues` is not present in an older client's `tools/list`, read open Blockers from `get_brief {"view": "portfolio"}`.
- **Cross-client metric snapshots:** Use batched `query_metrics` (`shared` + `queries[]`, up to 8 slices) to pull standing across multiple client markets in one call (omit `history` on batch calls; Parse enforces `history: "free"` automatically).
- **Client isolation (brand-bound keys):** Create a brand-bound workspace key on `/app/agents` (or pass `--brand brd_<uuid>` and `--max-charge <usd>` on `@parse-gl/cli` / `PARSE_BRAND` / `PARSE_MAX_CHARGE_USD`) so a client-specific agent can read and spend only within that one client.

## 2. Full portfolio Parquet exports and local DuckDB SQL (`export` + `parse-gl sql`)

Requires a funded workspace (`paidOnRecord: true`, `$20+` top-up).

- **Export every eligible workspace brand (never capped at 25):**
  ```json export
  { "mode": "portfolio_brands", "format": "parquet" }
  ```
- **Export any data tool (`search_answers`, `search_cited_pages`, `query_metrics`, `list_work`):**
  ```json export
  {
    "mode": "tool",
    "tool": "search_cited_pages",
    "args": {
      "pages": "third_party",
      "listsBrand": false,
      "filter": {
        "market": ["<mkt_...>"],
        "brand": ["<brd_...>"],
        "brandRule": "not_named"
      }
    },
    "format": "parquet"
  }
  ```
  Read the returned `exp_` download URL via `read_item {"ids": ["exp_..."]}` or query locally in one command with `_meta` provenance preserved:
  ```bash
  npx -y @parse-gl/cli sql "SELECT brand_name, mention_rate, open_blockers FROM data ORDER BY open_blockers DESC" --export exp_...
  ```

## 3. Idempotent scheduled routines (cron, CI, or scheduled Claude/Codex runs)

Every recurring routine (Monday standing brief, weekly outreach queue, PR site check) must obey four rules so scheduled runs never repeat work or surprise teammates:

1. **Read state first:** Call `get_brief` (or `get_brief {"view": "portfolio"}`) and `list_work` before proposing or drafting anything.
2. **Skip recorded work and dead ends:** Exclude every URL/site present in `list_work` (already `drafted`, `sent`, `published`, or `declined`) and `memory.deadEnds`. Pass `include: ["existingWork"]` on `search_cited_pages`.
3. **Draft and log, never auto-send or auto-publish:** Write drafts locally or in the digest, log them via `log_work` with `status: "drafted"` (never `"sent"`), and respect monthly budget caps (`--max-charge` / `/app/agents` caps).
4. **Stop cleanly on budget caps:** If a paid step returns a monthly-cap or key-cap refusal, report the exact receipt and stop without retrying in a loop.
