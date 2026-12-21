# AI Fact-Check (`parse-audit`)

Audit whether AI answers repeat outdated pricing, missing features, false limits, or wrong security/compliance claims about a brand, compare verbatim AI answers against live website truth, and trace the exact cited third-party URLs feeding the error.

## Workflow

### 1. Choose focus and resolve brand

- If the user named a focus (pricing, free tier, limits, `SOC 2`, `HIPAA`, `SSO`, open source, enterprise, old product name), run immediately. If only a domain was given, default to **Pricing & limits** (or ask 1 quick question if interactive).
- Call `check_brand {"subject": "<domain>"}` (if signed in and working on the workspace's own brand, also call `get_brief`; if `manage_facts` is listed in `tools/list`, call `manage_facts {"action": "list", "brand": "<brd_...>"}` to compare against `Verified` and `Do not claim` `Facts`).
- **If `thin` or `unseen`:** Inspect the live claim page (`/pricing`, `/security`, `/features`, homepage) directly (0 Parse calls when shell is available) for plain-HTML clarity, plus resolve 1 category incumbent to show common AI hedges in that market.

### 2. Pull AI hedges, negative descriptors, and verbatim claim excerpts

- **Hedges & negative descriptors (`query_metrics`):**
  ```json query_metrics
  {
    "subject": "<brd_...>",
    "measures": ["hedge_mix", "descriptor_words"],
    "filter": { "market": ["<mkt_...>"] }
  }
  ```
  `hedge_mix` returns rhetorical hedge styles (`fallback`, `conditional`, `inferior_comparison`, `risk_warning`, `weak_praise`) + a sample quote; topical reservations come from `check_brand.data.descriptors.reservations` and `descriptor_words.against`. Never report Parse's whole-index denominator as answers about the brand; pair with `check_brand.data.coverage.totalAnswersNaming`.
- **Observed excerpts (`search_answers`):**
  - Signed in: also check `search_answers {"rows": "mentions", "claimSide": "against", "filter": {"brand": ["<brd_...>"]}, "limit": 15}` for sentence-level claims against the brand!
  - Logged out (or keyword-targeted signed in): use proximity syntax (`NEAR/15`) so hits describe **this brand**, not an adjacent rival:
    - Pricing: `<BrandName> NEAR/15 (pric* OR cost* OR free OR tier OR paid OR expensive)`
    - Limits/features: `<BrandName> NEAR/15 (limit* OR lack* OR complex* OR miss* OR drawback* OR slow)`
    - Security/compliance: `<BrandName> NEAR/15 ("SOC 2" OR HIPAA OR GDPR OR SSO OR security OR enterprise)`
    - Custom claim: `<BrandName> NEAR/15 (<keywords with OR>)`
    ```json search_answers
    {
      "filter": {
        "brand": ["<brd_...>"],
        "text": "<BrandName> NEAR/15 (pric* OR cost* OR free OR tier OR paid OR expensive)"
      },
      "limit": 5
    }
    ```
  - **FTS punctuation & tokenization trap (prices & tier names):** Full-text search strips `$` and punctuation, so bare tokens like `"$8"`, `"$14"`, or `"Standard"` match citation brackets (`[[8]]`), dates (`2023-12-14`), and generic prose (`"gold standard"`). When checking specific outdated prices or retired tier names, anchor phrases with units or qualifiers (e.g., `"8/user" OR "8 per" OR "per user" OR "user/month" OR "Standard plan" OR "Plus plan"`), and **never** report raw FTS hit counts as error rates without inspecting the returned excerpts!
  - If `NEAR/15` returns `0` rows, broaden once to the OR keyword group with `filter.brand`. Verify each snippet actually refers to `<BrandName>` (watch for cross-brand table bleed). Open truncated `ans_` rows with `read_item {"ids": ["ans_..."]}` in batches of **2 to 4 IDs per call** (verbose AI answers hit the 6,000-token compact cap around 4 to 5 items and silently clip later IDs; compact public excerpts work logged out, and signed-in workspaces get up to 25 public full texts/day free or 500/day on funded workspaces, with own texts unlimited).
  - **Engine divergence check (ChatGPT vs Google AI Mode):** If the user asks whether ChatGPT and Google AI Mode cite different sources or diverge on accuracy, run per-engine `search_cited_pages` (`filter.engine: ["chatgpt_search"]` vs `["google_ai_mode"]`) and `query_metrics` `by: ["site"]` + `page_type_mix`. **Denominator guardrail:** Passing `subject` alongside `filter.brand` WITHOUT `filter.market` scopes to the brand's active markets pooled, whereas omitting `subject` spans all answers naming the brand; keep one consistent scope when comparing engines!

### 3. Trace citing third-party URLs and verify live site truth

- **Third-party sources shaping the claim (`search_cited_pages`):**
  ```json search_cited_pages
  {
    "filter": { "brand": ["<brd_...>"], "text": "<same NEAR/15 query>" },
    "pages": "third_party",
    "limit": 5
  }
  ```
  Passing `pages: "third_party"` keeps vendor/rival homepages from filling the 5 logged-out slots. Signed in, raise `limit` to `20` and add `include: ["existingWork", "sampleQuestions"]`.
- **Cross-check against live source of truth:** Inspect the local repo file or fetch live `/pricing`, `/security`, `/features`, homepage, `/pricing.md`, and JSON-LD (shell `curl` = 0 Parse calls; signed-in web chat without shell = `fetch_live_pages` at `$0.01`/page; on `403`/`429`, report honestly and ask the user for the current truth). Check specifically for billing qualifiers wrapped in `data-nosnippet="true"`, monthly/annual prices hidden in client JS bundles, and card-vs-matrix contradictions.
- Classify every excerpt cleanly: **Accurate**, **Outdated** (contradicts live site), **Hedged** (drops qualifiers like annual billing), **Unstated on site** (hidden behind JS toggle or missing), or **Truncated / Bleed**.

## Visual verdict strip and next moves

```text
AI Fact-Check: <Brand> (<Focus>, <K> of <total> matching answers)
──────────────────────────────────────────────────────────
Verdicts:  [OK] 2 Accurate | [!] 2 Hedged | [X] 1 Unstated on site
Hedge Mix: fallback 45% ███████░ | conditional 38% ██████░░
Top Gap:   <1-line root cause>
──────────────────────────────────────────────────────────
Measured by Parse · <context.cite.url>
```

- **Own-site cause:** Hand off to `parse-fix` (or `references/pricing-xray.md` if `/pricing` HTML is hiding details).
- **Stale third-party review:** Hand off to `parse-citations` to draft a correction pitch (and unlock editor contact when signed in).
- **Signed-in follow-ups:** Propose verified `Facts` or `Do not claim` rules via `manage_facts {"action": "propose", ...}` (when `manage_facts` is listed in `tools/list`; otherwise save via `update_settings`) and preview a **Parse One** classifier free on 10 real answers (`classify_items` **`mode: "standing"`, `action: "test"`**; see `parse` `references/classifiers.md`; 3 free tests/month on free workspaces, 50/day + `3,000` included judgments/month on funded workspaces).
