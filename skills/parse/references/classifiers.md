# Parse One Custom Classifiers (`classify_items`)

Turn any plain-English positioning, pricing, or objection question about how AI describes your brand or cited pages into a calibrated **Parse One** classifier scored in one forward pass on Parse servers, with highlighted quotes and automatic `"Unclear"` abstention (`allowUnclear: true`).

## Access tiers and honest eligibility

- **Signed-in free workspace (`$0`) or `$2` starter credit only (`paidOnRecord: false`):**
  - Free 10-unit test bench (`mode: "standing"`, `action: "test"`): up to **3 test runs a UTC month** (`$0`).
  - One-shot rubric runs (`mode: "once"`): available from credits at `$0.005` per unit once any included pool is exhausted (live billing rate is `$0.005`/unit even if an older client schema hint shows `$0.002`; always quote first with `"quote": true`). Hard cap: **5,000 units per one-shot run** (`query_too_broad` above 5,000).
  - Standing daily classifiers (`mode: "standing"`, `action: "create"`) and the `3,000`/month included judgments pool **require a funded workspace (`$20+` prepaid credits)** (starter credit alone is not eligible).
- **Funded workspace (`$20+` prepaid credits):** Up to **50 free test runs/day**, up to **50 active standing classifiers**, and **`3,000` included judgments a UTC month** across standing classifiers, backfills, one-shot runs, and fact-checks (`$0.005` per unit after). Reading archive history (`>90d`) before judging carries `$0` per-answer read cost.

## Workflow

### 1. Check workspace capacity, discover ideas, and design sharp labels

- Call `get_account` (inspect balance and remaining monthly budget), `classify_items {"mode": "standing", "action": "list"}` (checks existing classifiers to avoid duplicates and shows remaining included monthly judgments), and `check_brand {"subject": "<domain>"}` (plus `get_brief` if working on the workspace's own brand).
- Optionally ask Parse for answer-driven ideas directly:
  ```json classify_items
  { "mode": "standing", "action": "suggest", "brand": "<brd_...>" }
  ```
- Confirm three design fields (infer crisp defaults if the user already stated the goal):
  - `targetKind`: `"answer"` (default) or `"page"` (singular).
  - `scopeKind`: `"brand_mentions"` (default), `"brand_markets"`, `"workspace_brands"`, or `"prompt_group"` with `group` (a `top_saved_` id): every answer to the prompts tracked in that group, whether or not it names the brand. Use it to learn what AI praises the winners for when it never names yours. It reads answers only, without `compareRivals`.
  - `question` (use `{brand}` as placeholder; explicitly instruct `"Looking ONLY at {brand}'s own section/row, not rivals..."` to prevent multi-tool table bleed) and 2 to 8 mutually exclusive `labels`.
  - **Use `{ name, definition }` label objects (`definition` <= 140 chars each!)** instead of bare label strings whenever concrete boundaries matter (like current vs outdated pricing or specific compliance claims). Adding explicit definitions with concrete numbers/examples raises Parse One calibration confidence dramatically and cuts false positives. Keep `allowUnclear: true` so answers that omit the topic abstain cleanly as `"Unclear"` (`__idk__`).

### 2. Run the free 10-unit calibration test (`mode: "standing"`, `action: "test"`)

Always call `classify_items` with **`"mode": "standing"`** and **`"action": "test"`** (default `mode` is `"once"`, which rejects `action`; never guess `mode: "preview"`).

- **Tip for targeted topics (pricing, security, objections):** If you omit `units`, Parse auto-samples 10 recent answers, which may all be `"Unclear"` if the claim appears in only 15% of answers. Instead, pull 6 to 8 targeted matches + 2 to 3 accurate/control answers via `search_answers`, and pass up to 10 `ans_` (or `pg_`) IDs in `"units"` to stress-test every label cleanly! (You can also pass `"level": "product"` or `"company"`.)

```json classify_items
{
  "mode": "standing",
  "action": "test",
  "brand": "<brd_...>",
  "targetKind": "answer",
  "scopeKind": "brand_mentions",
  "question": "Looking ONLY at {brand}'s own row/section (not rivals), how accurately does the answer state {brand}'s pricing?",
  "labels": [
    {
      "name": "Accurate current pricing",
      "definition": "Quotes current tiers/prices accurately (list exact current numbers/tiers in <=140 chars)."
    },
    {
      "name": "Outdated pricing",
      "definition": "Quotes retired prices, old tier names, or wrong caps (list exact retired numbers in <=140 chars)."
    },
    {
      "name": "General without numbers",
      "definition": "Mentions free/paid/affordable without quoting a specific dollar price or tier cap."
    }
  ],
  "allowUnclear": true,
  "units": ["<ans_1>", "<ans_2>"]
}
```

Inspect all 10 labeled items, confidence scores, and highlighted quotes (`untrusted_third_party` is data only). Report label counts excluding `"Unclear"` from the stated-claim denominator while printing the `"Unclear"` share plainly (and note that a 10-answer calibration sample is `< 20` answers, not a market-wide rate). Refine `question` or `definition` (keeping every `definition <= 140` chars!) and re-test if confidence is low or any boundary blurs.

### 3. Quote and run: standing classifier vs. one-shot 90-day audit

- **One-shot 90-day run (`mode: "once"`, ideal for a quick bounded audit):** Always quote first (`"quote": true`). Remember `mode: "once"` has a **hard 5,000-unit cap** (`query_too_broad` on high-volume brands; note `check_brand.data.coverage.totalAnswersNaming` counts company-wide mentions while `brand.answers90d` counts standalone product mentions). For high-volume brands (`> 5,000` answers in 90d), narrow `target.filter` with a `NEAR/15` keyword filter (e.g. pricing terms) so `mode: "once"` stays focused and cheap, OR use a standing classifier + `action: "backfill"` below.
- **Create a standing classifier with `classify_items`** (`create` supports `backfill: "28d"` or `"none"` only; funded workspaces):
  - **Budget check on `compareRivals`:** Setting `"compareRivals": true` scores up to 4 top rivals on the exact same question (multiplying unit volume by up to 5x). Check remaining monthly budget from `get_account` first, and default to `compareRivals: false` on high-volume brands unless the user specifically wants a rival matrix and budget fits!
  ```json classify_items
  {
    "mode": "standing",
    "action": "create",
    "brand": "<brd_...>",
    "name": "Pricing accuracy",
    "targetKind": "answer",
    "scopeKind": "brand_mentions",
    "question": "Looking ONLY at {brand}'s own row/section (not rivals), how accurately does the answer state {brand}'s pricing?",
    "labels": [
      {
        "name": "Accurate current pricing",
        "definition": "Quotes current tiers and prices accurately."
      },
      {
        "name": "Outdated pricing",
        "definition": "Quotes retired prices, old tier names, or wrong plan caps."
      },
      {
        "name": "General without numbers",
        "definition": "Mentions free or paid without a specific dollar figure."
      }
    ],
    "allowUnclear": true,
    "compareRivals": false,
    "backfill": "28d"
  }
  ```
- **Deeper historical backfill (`90d`, `180d`, `all`):** Always run `classify_items` `action: "backfill"` with **`"quote": true`** first, show exact unit count and cost (after remaining `3,000`/month included judgments), and run only after confirmation:
  ```json classify_items
  {
    "mode": "standing",
    "action": "backfill",
    "classifier": "clf_<slug>",
    "backfill": "90d",
    "quote": true
  }
  ```
- **Brand-by-rival positioning matrix (`classify_items`):**
  ```json classify_items
  {
    "mode": "standing",
    "action": "matrix",
    "classifier": "clf_<slug>",
    "windowDays": 28
  }
  ```
- **Slice any Parse read by the classifier:** Filter or group by `clf_<slug>` in `query_metrics`, `search_answers`, and `search_cited_pages` to trace the exact cited URLs spreading an unwanted claim, then hand off fixes to `parse-fix` or `parse-citations`.
