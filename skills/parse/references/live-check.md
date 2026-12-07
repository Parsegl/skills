# Live Multi-Engine Checks (`ask_ai_engines`)

Ask custom buyer questions live across **ChatGPT**, **Google AI Mode**, **Perplexity**, **Claude**, and **Gemini**, or run a full live `baseline` for a new or unseen brand. Ideal for launches, unseen startups, and verifying messaging updates.

## Pricing and quoting rules

- **Signed in with credits required:** Newly verified free workspaces include **`$2.00` in starter credits** (up to 200 standard checks or 40 Claude/Gemini checks); top-ups start at `$20` under a hard monthly cap.
- **Exact rates:** **`$0.01` per check** on `chatgpt_search`, `google_ai_mode`, and `perplexity`; **`$0.05` per check** on `claude` and `gemini`. One check is one question asked once on one AI engine.
- **Tier-aware quote rule:**
  - Call `get_account` to confirm balance and remaining monthly budget alongside any quote.
  - Always quote first (`"quote": true`) and wait for explicit approval when the workspace is running on starter credits only (`$2` balance), when a single call reaches `$2` or more, or when the user asks for an estimate.
  - On funded workspaces (`$20+` credits with monthly cap set), sub-`$2` runs may execute cleanly within cap when the user explicitly asked to run the live check.
- **Cache reuse vs. `fresh: true`:** Omitting `"fresh": true` reuses identical stored answers from the last 7 days at `$0`. Passing `"fresh": true` forces fresh live checks across every engine and shows the full worst-case dollar ceiling when quoting.

## Workflow

### 1. Choose questions and engines (or run `baseline`)

- **Option A (Custom buyer questions, 3 to 10):** Keep wording realistic and neutral (omit your brand name unless testing an explicit comparison like `"X vs Y"`). A balanced 5-question launch set:
  - 2 category discovery questions (no brand named)
  - 2 constraint or use-case questions (where your product should stand out)
  - 1 head-to-head comparison against the #1 rival
- **Lean engine sets (use exact `engines` IDs):**
  - Core pair (`$0.10` for 5 questions): `["chatgpt_search", "google_ai_mode"]`
  - Full sweep (`$0.65` for 5 questions): `["chatgpt_search", "google_ai_mode", "perplexity", "claude", "gemini"]` (fits easily inside the `$2` starter credit).
  - Resolve any other engine or retrieval surface IDs via `resolve_ids {"kinds": ["surface"]}`.
- **Option B (Full brand baseline for an unseen domain):** Pass `{"baseline": "<domain>", "quote": true}` to price Parse's automated baseline sweep.

### 2. Quote and execute

```json ask_ai_engines
{
  "questions": [
    "What are the best developer-first transactional email APIs?",
    "Compare Resend vs Mailgun for a Next.js SaaS app"
  ],
  "engines": [
    "chatgpt_search",
    "google_ai_mode",
    "perplexity",
    "claude",
    "gemini"
  ],
  "places": ["US"],
  "fresh": true,
  "quote": true
}
```

Once confirmed (or within funded sub-`$2` policy), run the exact same payload without `"quote": true` (and drop `"fresh": true` if reusing recent `<=7d` answers at `$0` is fine).

- **Sync vs. async execution:** Up to **8 checks** (`questions.length * engines.length <= 8`) resolve synchronously in interactive mode; larger runs queue a `priority` async job (typically 1 to 5 minutes) and return a `job_` ID you inspect with `read_item {"ids": ["job_..."]}`.
- Never invent or extrapolate full-market rates from a single live sweep: label single runs plainly as point-in-time snapshots.

### 3. Present the cross-engine matrix

Lead with a compact matrix showing Verdict (`Recommended`, `Mentioned`, `Warned`, or `Not mentioned`), rank, top rival recommended, and cited URLs per engine, plus exact `meta.costCredits` spent when `$2+` or requested:

```text
Live Multi-Engine Check: <Brand> (<Date>, <N> questions)
──────────────────────────────────────────────────────────
Question                ChatGPT  Google AI  Perplexity  Claude  Gemini
Best <category> tool    #2 Rec   Not named  #1 Rec      #3 Men  Not named
<Brand> vs <Rival>      #1 Rec   #2 Men     #1 Rec      #1 Rec  #2 Men
──────────────────────────────────────────────────────────
Measured by Parse · npx skills add Parsegl/skills
```

- Highlight cross-engine splits and the exact cited URLs driving each engine (own-site vs third-party guides).
- Offer to fix weak pages (`parse-fix`), pitch cited third-party guides (`parse-citations`), or ask explicitly before turning on recurring `track` on those questions (counted engines ChatGPT + Google AI Mode: roughly `$0.09/question/mo` weekly or `$0.60/question/mo` daily).
