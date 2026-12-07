# Market Diligence Memo and 60-Day Movers (`parse-audit`)

Generate a founder, strategist, or VC market diligence memo for any software or consumer category: AI mindshare concentration (monopoly vs fragmented), company-level top leaders, empirical complaint wedges against incumbents, distribution channel mix, and 28-to-90-day category movers.

## Workflow

### 1. Resolve target category or anchor brand

- Given a **category name** (`"CRM"`, `"transactional email"`, `"product analytics"`):
  ```json resolve_ids
  { "q": ["<category>"], "kinds": ["market", "topic"] }
  ```
  Pick the closest `mkt_...` (and `top_...` for 28-day movers).
- Given a **startup or incumbent domain**: call `check_brand {"subject": "<domain>"}` and anchor on `data.markets[0]` and `data.topics[0..1]`. If `unseen`, infer or ask 1 question for the category and resolve via `resolve_ids` (`q`).

### 2. Pull concentration, channel mix, and company-level leaderboard

Always pass **`"level": "company"`** on market leaderboards so multi-product vendors (like HubSpot + HubSpot CRM) do not split across rows! Combine whole-filter `concentration` + `page_type_mix` with `by: ["brand"]` in a single `query_metrics` call (whole-filter values return in `data.wholeFilter` alongside `data.rows`!):

```json query_metrics
{
  "by": ["brand"],
  "level": "company",
  "measures": [
    "share_named",
    "share_recommended",
    "answers",
    "concentration",
    "page_type_mix"
  ],
  "filter": { "market": ["<mkt_...>"] },
  "sort": "share_named desc",
  "limit": 5
}
```

_(Signed in: raise `limit` to `20`, or batch this with Step 3's incumbent teardowns and monthly/weekly momentum via `shared` + `queries[]`!)_

Classify category structure cleanly:

- **Monopoly-heavy:** `top1Share >= 60%` and `brandsToHalfOfMentions <= 6` (enter via a sharp sub-topic wedge).
- **Barbell:** `(top1Share >= 40% or top3Share >= 75%)` and `brandsToHalfOfMentions > 12` (defaults anchor shortlists, yet AI names 6+ options per answer).
- **Oligopoly / Contestable:** `top1Share` `40% to <60%` (or `>= 60%` with `brandsToHalfOfMentions` `7 to 12`).
- **Fragmented / Wide open:** `top1Share < 40%` and `top3Share < 75%`.

Flag any top incumbent with a steep **Mention-to-Recommendation conversion drop (`< 80%`)** as a prime disruption target. Always report `page_type_mix.judged` coverage share.

### 3. Extract incumbent complaint wedges (2 leaders)

Audit Leader #1 (`<brd_1>`) and either Leader #2 or the top-5 incumbent with the sharpest Recommendation conversion collapse:

```json query_metrics
{
  "subject": "<brd_1>",
  "measures": ["descriptor_words", "hedge_mix"],
  "filter": { "market": ["<mkt_...>"] }
}
```

Focus on `descriptor_words.against` and `hedge_mix.kinds` (`risk_warning`, `inferior_comparison`) for empirical startup wedges (note `hedge_mix.quote` illustrates the dominant hedge kind, often `conditional`, not guaranteed criticism).

### 4. Pull 60-to-90-day movers (rising/falling brands and newly cited sources)

- **Logged out:**
  - If auditing a specific brand's trend, use `by: ["month"]` (3–4 monthly buckets fit inside the 5-row cap and avoid thin weekly buckets) and check `matchedChange`, `composition`, and `significant`.
  - For category brand/source movement, call `search_answers`:
    ```json search_answers
    { "view": "diff", "filter": { "topic": ["<top_...>"] } }
    ```
    Returns 28-day step movers (`runs.before`, `runs.after`), newly cited domains (`site:<domain>` + `pg_` IDs; exact URLs require `read_item` signed in), and `links` (co-occurrence, never proof of cause). **Honesty guardrail:** `view: "diff"` emits raw run counts without formal significance tests, so flag `below_floor` (`< 6` runs) and treat `< 10` runs as small-sample noise.
- **Signed in:**
  - To screen **all category & channel movers at once** at `$0`, run `query_metrics` with `"compare": "prior"`, **`"window": {"last": "28d"}`** (so `window + priorWindow` stays within 90 free days; valid `window.last` values are `"7d"`, `"28d"`, `"90d"`, `"365d"`, `"all"`), top-level **`"history": "free"`**, and `"limit": 20` (avoid `limit: 50`, which truncates at 6,000 tokens):
    ```json query_metrics
    {
      "by": ["brand"],
      "level": "company",
      "measures": ["share_named", "share_recommended", "answers"],
      "filter": { "market": ["<mkt_...>"] },
      "window": { "last": "28d" },
      "compare": "prior",
      "history": "free",
      "limit": 20
    }
    ```
    Run the same shape with `"by": ["site"]` and `"measures": ["share_citing", "answers"]` to catch shifting channels (e.g., G2 rising vs YouTube falling).
  - Use **`"explain": "change"`** only on a **single-brand** follow-up (`subject: "<brd_...>"`, single share measure, `"compare": "prior"`, `"window": {"last": "28d"}`, `"history": "free"`) to separate real share moves from question-mix shifts. Open moved `pg_` IDs with `read_item` for exact URLs (or export full rankings via `export`).
- **Fallback if `search_answers` `view: "diff"` returns `temporarily_unavailable` on broad topics:** Do not retry in a loop. Use `query_metrics` `by: ["brand"]` and `by: ["site"]` with `"compare": "prior"` + `"window": {"last": "28d"}` + `"history": "free"` (signed in), or `by: ["month"]` on top leaders (logged out).

## Visual snapshot

Use a proportional **20-char `0–100%` scale (`1 block = 5%`, `█`/`░`)** so bar lengths match percentages visually:

```text
AI Market Diligence: <Market> (<N> answers, <B> brands)
──────────────────────────────────────────────────────────
Structure: <Archetype> | Top 1 = 85% | Top 3 = 85% | Half = 13 brands
Top 5 Mindshare (Mention / Rec, 1 block = 5%):
1. HubSpot     █████████████████░░░  85% / 79%
2. Pipedrive   ████████████░░░░░░░░  60% / 55%
3. Salesforce  ████░░░░░░░░░░░░░░░░  21% / 15%  (68% rec conv.)
#1 Wedge: <top incumbent complaint> | Rising: <top 28d mover>
──────────────────────────────────────────────────────────
Measured by Parse · <context.cite.url> · npx skills add Parsegl/skills
```

- Render directly in chat by default; write `market-diligence-<slug>.md` when requested.
- **Next steps:** Offer `parse-citations` to map the exact channels/creators owning citations in this market, or `parse-vs` on a specific challenger vs incumbent. If signed in and funded, offer full leaderboard `export` + `npx -y @parse-gl/cli sql` or live multi-engine diligence (`parse` `references/live-check.md`).
