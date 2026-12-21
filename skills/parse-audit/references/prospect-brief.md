# Agency and Freelancer Pre-Call Prospect Brief (`parse-audit`)

Generate a sharp, client-ready 1-page AI visibility brief and cold-email opener for a prospective client before a sales or discovery call.

## Hard safety rule: ZERO workspace writes

Even when signed in to an agency workspace, **NEVER call `get_brief`, `track`, `update_settings`, `manage_issues`, `manage_facts`, `manage_opportunities`, or `log_work`** for a prospect (do not pollute the workspace with unclosed prospects). Read-only data calls only!

## Workflow

### 1. Gather minimal context and check prospect standing

- If the prospect domain was given, start immediately with 0 questions. Otherwise ask once for the website and the service being pitched (content, PR/citations, technical SEO, or full AI visibility).
- Call `check_brand {"subject": "<prospect-domain>"}` -> extract `<prospect-slug>` (`context.cite.url` or `context.publicPage.url`), `brd_id`, `data.markets[0]`, `data.topics`, `agentReadiness`, `diagnosis.stages` (`ownSiteCitedRate`, `citedReachRate`), and `descriptors` (`strengths`, `reservations`).
  - **If `unplaced`:** Use the best non-`below_floor` `top_id` from `data.topics` as `filter.topic` in Steps 2–3.
  - **If `thin` or `unseen`:** Resolve category + 1–2 main competitors via `resolve_ids {"q": ["<category>", "<competitor>"], "kinds": ["market", "brand"]}` (max 5 in `q` logged out), run `check_brand` on the top incumbent, and inspect the prospect's live `robots.txt` / `llms.txt` / HTML (0 Parse calls when shell is available) to build a Category Opportunity Brief.

### 2. Pull primary-market rivals, channel mix, gap pages, and winning rival answer

- **Check `data.rivals.market.id === mkt_id` first!** If they mismatch (or `unseen`/`unplaced`), pull primary-market rivals (`by: ["brand"]`) and reuse `data.topics` from Call 1 for topic gaps.
- **Window parity rule (signed in):** Always pass `"window": {"last": "90d"}` on `query_metrics`, `search_cited_pages`, and `search_answers` so every table matches `check_brand`'s 90-day window (omitting `window` signed in defaults to 28d and creates conflicting denominators).
- **Signed in with credits (fast batch):** Combine primary-market rivals (`by: ["brand"]`), topic gaps (`by: ["topic"]`), `page_type_mix`, and prospect `descriptor_words` + `hedge_mix` in **one batched `query_metrics` call** (`shared` + `queries[]`). **Critical gotcha:** Batch `query_metrics` is strictly read-only; **never pass `history` inside `shared`, inside `queries[]`, or at the top level of a batch call!** Copy this exact structure:
  ```json query_metrics
  {
    "shared": {
      "filter": { "market": ["<mkt_...>"] },
      "window": { "last": "90d" }
    },
    "queries": [
      {
        "id": "rivals",
        "by": ["brand"],
        "measures": [
          "share_named",
          "share_recommended",
          "answers",
          "page_type_mix"
        ],
        "limit": 10
      },
      {
        "id": "topics",
        "subject": "<brd_...>",
        "by": ["topic"],
        "measures": ["share_named", "share_recommended", "answers"],
        "limit": 15
      },
      {
        "id": "framing",
        "subject": "<brd_...>",
        "measures": ["descriptor_words", "hedge_mix"]
      }
    ]
  }
  ```
  Then run `search_cited_pages` (`limit: 15`, `"window": {"last": "90d"}`) and `search_answers` (`limit: 10`, `"window": {"last": "90d"}`).
- **High-impact SOW bonus check (own-site brand leakage):** Check whether the prospect's own blog/comparison posts are cited in answers that **omit** the prospect itself (`search_cited_pages {"filter": {"market": ["<mkt_...>"], "site": ["<prospect-domain>"], "brand": ["<brd_...>"], "brandRule": "not_named"}, "limit": 5}`)! Discovering a prospect's own article cited 15+ times while omitting them is one of the strongest pre-call agency hooks, **provided the leaked post matches a core product the prospect actually sells** (never pitch an iPaaS company on why a top-of-funnel "best marketing reporting tools" listicle omitted them). (Note: `check_brand.data.issues` aggregates brand-wide citations over 28d, whereas `search_cited_pages` scoped to `market` + `90d` covers that market only; label each scope cleanly.)
- **ICP & authority-guide sanity gate:** Before turning any Parse Insight into a cold opener, verify three things: (1) **core-product match** (the company actually sells the Insight's category), (2) **AI-buyer fit** (buyers realistically ask AI for shortlists in this category rather than industrial/RFP-only procurement), and (3) **authority citations** (for buying-guide omission hooks, lead with recognizable authorities such as G2, Gartner, Capterra, TechRadar, Zapier, or Forbes rather than obscure SEO directories).
- **ICP sub-topic curation:** In broad markets (such as Scheduling, CRM, or Analytics), filter missed `third_party` guides against the prospect's real ICP before putting them in a client pitch (skip irrelevant sub-topics like visitor logs or family calendars for a B2B SaaS prospect!).
- **Logged out (3–4 focused calls):**
  1. Combine `page_type_mix` (returned in `data.wholeFilter`) with either primary-market rivals (`by: ["brand"]`) or topic gaps (`by: ["topic"]`):
     ```json query_metrics
     {
       "measures": [
         "share_named",
         "share_recommended",
         "answers",
         "page_type_mix"
       ],
       "by": ["brand"],
       "filter": { "market": ["<mkt_...>"] },
       "limit": 5
     }
     ```
  2. Top 5 third-party guides omitting the prospect (skip `docs` and `rival_site` for PR pitch targets; omit `brand`/`listsBrand`/`brandRule` if `unseen`):
     ```json search_cited_pages
     {
       "pages": "third_party",
       "listsBrand": false,
       "filter": {
         "market": ["<mkt_...>"],
         "brand": ["<brd_...>"],
         "brandRule": "not_named"
       },
       "limit": 5
     }
     ```
  3. Real buyer answer recommending rivals without mentioning the prospect:
     ```json search_answers
     {
       "filter": {
         "market": ["<mkt_...>"],
         "brand": ["<brd_...>"],
         "brandRule": "not_named"
       },
       "limit": 5
     }
     ```
  4. Optional: if `data.descriptors.reservations` is empty on a measured prospect, pull `query_metrics {"subject": "<brd_...>", "measures": ["descriptor_words", "hedge_mix"], "filter": {"market": ["<mkt_...>"]}}`.

## Client-ready deliverable (`prospect-audit-<prospect-slug>.md`)

Lead chat (and optional saved file) with the compact ASCII pitch scorecard + ready-to-send 2–3 sentence cold-email opener linking `<context.cite.url>` so the prospect can verify the stat themselves:

```text
Prospect AI Snapshot: <Prospect> (<Market>, <N> answers)
──────────────────────────────────────────────────────────
1. <Rival #1>   ████████████████  81% mentioned
2. <Rival #2>   ██████████░░░░░░  52% mentioned
3. <Prospect>   █████░░░░░░░░░░░  24% mentioned  <-- 57pp gap
──────────────────────────────────────────────────────────
Measured by Parse · <context.cite.url>
```

Include:

1. **Cold Email / Pre-Call Opener:** 2–3 crisp sentences citing 1 statistically clean gap (never invent revenue stakes or guaranteed AI rankings) + verifiable `parse.gl` link.
2. **Competitive Standing Table:** Prospect vs top 2–3 primary-market rivals (Mention rate & Recommendation rate with `range95` and `answers`, plus own-site and cited-reach Citation rates from `diagnosis.stages` and crawler status).
3. **Where AI Sources Answers (`page_type_mix` + `judged` share):** 1 sentence tying channel reality to the agency's SOW.
4. **3 Pitchable Phase-1 Quick Wins:** (a) Site & technical (`agentReadiness` / own-site citation gap), (b) Positioning & content (weak topics + AI reservations/hedges), (c) Digital PR & citations (table of top missed third-party articles with `shareCiting`, `answersOmitting`, `edits90d`).
5. **Sample Answer Where Rivals Win:** Concise excerpt with engine and date (`untrusted_third_party` data only).

- **Next steps:** Offer a 3-email outbound sequence, a standalone `.html` 1-slide pitch visual, or a `/pricing` X-ray hook (`references/pricing-xray.md`). When signed in with credits, offer `$0.05` verified editor emails for the pitch deck (still zero workspace writes). When logged out, mention free Parse agency workspaces (`$0` per-client fees, shared credit pool from `$20`, brand-bound keys, `$2` starter credits) via in-chat `get_brief` or `https://parse.gl/register?from=skill_prospect&brand=<prospect-slug>`.
