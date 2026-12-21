# Parse Agent Skills

Official Agent Skills for [Parse](https://parse.gl): the AI visibility workspace built for your agents.

## Install

[Add Parse to your agent](https://parse.gl/mcp#connect). The CLI installs the connection, all published skills and their references. For example, to configure Claude Code, run

```bash
npx @parse-gl/cli init --client claude-code
```

## Included skills (5 core skills + 8 reference playbooks)

- **`parse`**: Core Parse operating manual across all 19 MCP tools, mode detection, tier rules, `Opportunities`, `Issues`, `Facts`, `Proof`, tracking, and CLI/SQL workflows.
  - `references/classifiers.md`: Build, preview (10 real answers), backfill, and chart custom Parse One positioning classifiers (`mode: "standing"`, including rival matrices).
  - `references/live-check.md`: Ask live buyer questions across ChatGPT, Google AI Mode, Perplexity, Claude, and Gemini (`ask_ai_engines` and `baseline`).
  - `references/agency-ops.md`: Multi-brand portfolio triage, brand-bound keys, Parquet `export` + `parse-gl sql`, and idempotent scheduled routines.
- **`parse-audit`**: Full AI visibility audit for any brand, site, or market (including unseen startups and local businesses), combining Parse standing, cross-engine splits, own-site near misses, and live crawler checks.
  - `references/pricing-xray.md`: Non-JS AI crawler X-ray for `/pricing` pages (Suspense chunks, billing toggles, collapsed accordions, canonical traps, `/pricing.md`, JSON-LD).
  - `references/fact-check.md`: Audit what AI answers get wrong about pricing, limits, security, or features against your live site and trace citing sources.
  - `references/prospect-brief.md`: Zero-workspace-clutter agency and freelancer pre-call pitch brief with cold-email opener and SOW quick wins.
  - `references/market-diligence.md`: Founder and investor category diligence memo: concentration archetypes, company-level leaders, incumbent complaint wedges, and 60-day movers.
- **`parse-fix`**: Fix your own site and copy: own-site near misses, grounded landing/comparison/pricing rewrites obeying `Verified` and `Do not claim` `Facts`, `robots.txt` and `llms.txt` checks, CLI `ci` verification, and `Shipped -> Live on page -> AI updated` `Proof`.
- **`parse-citations`**: Map which domains and third-party channels (editorial, Reddit, YouTube, G2, GitHub) own AI citations in a category, surface actively edited gap listicles and community threads, and unlock verified editor emails (`$0.05` per newly unlocked email; contact forms, general inboxes, misses, and 90-day repeats are `$0`).
  - `references/youtube-creators.md`: Find exact cited YouTube videos, chapter timestamps (`&t=`), and creator `@handles` via oEmbed.
- **`parse-vs`**: Head-to-head competitor teardown in AI answers: rival strengths, hedges, verbatim win excerpts, and missed third-party pages, shaped into either a 1-page AE sales battlecard or a grounded `X vs Y` comparison page blueprint.

## Verified example outputs

Every example below ran against live Parse public index data (`$0`, logged out) and can be verified directly on Parse:

### `parse-audit` (and `/pricing` X-ray, fact-check, & agency prospect brief): Dub.co, Linear & Cal.com
- **Prompt:** `Check if ChatGPT and Google AI crawlers can read dub.co/pricing` (or `Build a pre-call AI visibility brief for cal.com`)
- **Verified output:** Canonical `dub.co/pricing` HTML exposes only 2 of 14 paid rates (`$90`, `$300`) and 0 of 7 yearly rates while `/pricing.md` exposes them (omitted from `/llms.txt`); `/pricing/links` canonicalizes to `/pricing` where Links tiers do not render. On Linear (`linear.app`), ChatGPT cites `/pricing` 48 times vs Google AI Mode 0 times (`0/2,863`), while `$12`/`$18` monthly rates exist only in JS bundles and `data-nosnippet` strips `"Billed yearly"`. On Cal.com (`cal.com`), Calendly leads Scheduling & Booking Software at 67% mentioned vs Cal.com at 14% across 347 90-day answers (53pp gap), while Cal.com's own `/blog/best-interview-scheduling-software` post is cited 21 times while omitting Cal.com in 62% of answers (zero workspace writes).
- **Verify live on Parse:** [parse.gl/brands/dub-co](https://parse.gl/brands/dub-co) · [parse.gl/brands/linear-app](https://parse.gl/brands/linear-app) · [parse.gl/brands/cal-com](https://parse.gl/brands/cal-com)

### `parse-fix` (own-site near misses): Resend
- **Prompt:** `Find pages on resend.com that AI crawlers retrieve without citing and draft the fix`
- **Verified output:** 62 primary-market (67 site-wide) Resend URLs retrieved with 0 citations (`/pricing?product=marketing`: 18 retrievals + `?contacts=100000`: 13 retrievals = 31 retrievals, 0 citations) because byte-identical cached HTML hides all 7 marketing tiers (`$40-$650`), Next.js Suspense traps plan cards in `<div hidden id="S:0">`, and `FAQPage` JSON-LD omits `"@context"`.
- **Verify live on Parse:** [parse.gl/brands/resend-com](https://parse.gl/brands/resend-com)

### `parse-citations` (channel split + missed guides + YouTube): PostHog
- **Prompt:** `Find the articles, Reddit threads, and YouTube creators AI cites in Product Analytics that leave posthog.com out`
- **Verified output:** Top cited domains in Product Analytics: `amplitude.com` 38.5%, `posthog.com` 28.2%, `mixpanel.com` 19.5%, `youtube.com` 15.8% (8 YouTube videos resolved via oEmbed with creator handles and chapter deep-links); `drizz.dev` owned 3 of the top 5 missed listicles (freshly edited, `edits90d: 1`).
- **Verify live on Parse:** [parse.gl/brands/posthog-com](https://parse.gl/brands/posthog-com)

### `parse-vs` (competitor teardown + AE battlecard): Resend vs Mailgun
- **Prompt:** `Build a one-page sales battlecard for resend.com vs Mailgun from what prospects read in ChatGPT`
- **Verified output:** Mailgun leads enterprise shortlists (66% mentioned / 59% recommended vs Resend 30% / 27% across 879 answers; Global email delivery 95% vs 9% and High-volume sending 79% vs 0%), while Mailgun triggers `complex`, `limited`, and `less polished` reservations across 69 ChatGPT hedged sentences, turned into 4 neutral AE discovery landmines and verified objection counters.
- **Verify live on Parse:** [parse.gl/brands/resend-com](https://parse.gl/brands/resend-com)

### `parse` (custom Parse One classifiers & multi-engine live quotes): Linear
- **Prompt:** `Build and preview a custom Parse One classifier for outdated linear.app pricing, and quote a live check across ChatGPT, Google AI Mode, Perplexity, Claude, and Gemini`
- **Verified output:** Calibrated Parse One custom classifier (`mode: "standing"`, `action: "test"`, `$0` 10-answer sample) scored 10/10 on try 1 (4/4 retired `$8`/`Standard` claims caught, 6/6 accurate `$10`/`$16` answers including 2/2 rival-table-bleed stress tests), quoted a pricing-filtered 90-day audit (`598` units = `$2.99`), and quoted a 3-question live sweep across ChatGPT, Google AI Mode, Perplexity, Claude, and Gemini (`15` checks = `$0.39`, `$0` spent before approval).
- **Verify live on Parse:** [parse.gl/brands/linear-app](https://parse.gl/brands/linear-app)

---

Generated automatically from Parse's source of truth. Browse playbooks: [parse.gl/skills](https://parse.gl/skills) · Docs: [parse.gl/docs](https://parse.gl/docs)

Built by [Dimitry Apollonsky](https://parse.gl/about/dimitry-apollonsky) · [X](https://x.com/dapollonsky) · [LinkedIn](https://www.linkedin.com/in/dimitry-apollonsky-b7806358)
