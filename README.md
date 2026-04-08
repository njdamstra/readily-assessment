# PolicyAudit

Upload a regulatory PDF, extract every compliance requirement, and match each one against a pre-indexed corpus of 373 healthcare policy documents. Each requirement is classified as **Met**, **Not Met**, or **Needs Review** with verbatim policy citations, confidence scores, and auditor notes.

## How It Works

The audit runs as a three-phase pipeline, orchestrated entirely from the browser:

```
                         ┌──────────────┐
          PDF upload ──> │  /api/parse  │ ── pages[] ──┐
                         └──────────────┘              │
                                                       v
                         ┌───────────────┐    ┌─────────────────┐
                    ┌──> │ /api/extract  │    │  Client chunks  │
                    │    │  (chunk 1-4)  │    │  pages into 4pp │
     3 concurrent   │    └───────────────┘    │  overlapping    │
     requests ──────┤    ┌───────────────┐    │  windows, fires │
                    │──> │ /api/extract  │    │  3 at a time    │
                    │    │  (chunk 5-8)  │    └─────────────────┘
                    └──> │ /api/extract  │
                         │  (chunk 9-12) │
                         └───────┬───────┘
                                 │ Requirement[]
                                 v
                         ┌───────────────┐    ┌─────────────────┐
                    ┌──> │  /api/match   │    │  Client batches │
     3 concurrent   │    │  (reqs 1-4)   │    │  4 reqs/batch,  │
     requests ──────┤──> │  /api/match   │    │  3 concurrent   │
                    │    │  (reqs 5-8)   │    └─────────────────┘
                    └──> │  /api/match   │
                         │  (reqs 9-12)  │
                         └───────┬───────┘
                                 │ AuditResult[]
                                 v
                        Results appear progressively
                        as each batch resolves
```

**Why client-side orchestration instead of SSE/streaming?** Each API call completes in under 15 seconds (within Vercel Hobby limits). Running 3 batches concurrently gives progressive updates without server-side state or long-lived connections. If a batch fails, it degrades to "Needs Review" rather than killing the whole audit.

## Technical Decisions

### Extraction: Chunked with Overlap

PDF pages are grouped into 4-page chunks with 1-page overlap. The overlap catches requirements that span page boundaries. Deduplication runs in two modes after extraction:

- **Structured documents** (numbered checklists): groups by requirement number, keeps the longest text
- **Narrative documents** (policy guides): deduplicates by normalized 120-char text prefix

The LLM prompt handles both formats, instructing Haiku to look for numbered items in structured docs and obligation keywords (`must`, `shall`, `required to`) in narrative docs.

### Corpus Search: MiniSearch with Boilerplate Stripping

373 policy PDFs are pre-indexed into a MiniSearch full-text index (`data/corpus-index.json`), built offline by `scripts/preprocess-corpus.ts`. The index loads once on cold start and stays cached in module scope across warm Vercel function invocations.

Before searching, a `stripBoilerplate()` function removes regulatory filler ("Does the P&P state that...", stop words, modal verbs) to improve TF-IDF signal. Fuzzy matching (0.2 tolerance) handles terminology variations across policies.

### Matching: Structured LLM Output with Zod

The match endpoint feeds top-8 corpus pages per requirement into Sonnet with `zodOutputFormat()` for type-safe structured output. The system prompt includes explicit confidence calibration (0.95+ for verbatim, 0.60-0.79 for partial match) and requires verbatim quotes, not paraphrases -- critical for audit defensibility.

A short-circuit skips the LLM call entirely when MiniSearch returns zero results, returning `not_met` immediately.

### Error Recovery

Errors are contained at the batch level. A failed extraction chunk logs which pages were skipped and surfaces a warning. A failed match batch produces `needs_review` results with the error message as auditor notes. The audit never crashes partway through.

Individual requirements can be retried from the UI after the audit completes.

### Manual Override

The AI-generated audit is a starting point, not a final answer. After results load:

- **Status** can be changed via inline dropdown (Met / Not Met / Needs Review)
- **Requirements** can be edited, added, or deleted
- **Evidence** can be manually searched and attached via a corpus search modal with sentence-level quote selection
- **Explanations** can be edited inline on each evidence card
- **CSV export** includes all modifications, with formula injection protection (OWASP CWE-1236) and BOM prefix for Excel UTF-8

### Design Tokens

Colors use OKLCH color space for perceptual uniformity -- the difference between "Met green" and "Not Met red" is consistent regardless of display calibration. Semantic tokens (`success-*`, `warning-*`, `error-*`, `primary-*`) map directly to audit statuses, defined as CSS custom properties in `main.css` and consumed through Tailwind's `@theme` directive.

## Stack

| Layer | Tool | Why |
|-------|------|-----|
| Frontend | Vue 3 Composition API | `shallowRef` for performance-conscious reactivity on large result arrays; `readonly()` on all composable exports |
| Styling | Tailwind CSS v4 | Utility-first with OKLCH design tokens via `@theme` |
| PDF Parsing | unpdf | Per-page text extraction, no external service dependency |
| Search | MiniSearch | Client-side full-text search with TF-IDF scoring, fuzzy matching, runs in-process on Vercel |
| LLM | Anthropic SDK | Haiku for extraction (fast, cheap), Sonnet for matching (better reasoning); `zodOutputFormat()` for structured output |
| Validation | Zod | Shared schemas between LLM output parsing and API contracts |
| Hosting | Vercel Functions | Stateless serverless, 60s timeout, module-scope caching for warm starts |

## Running Locally

```bash
npm install
npx vercel dev          # serves both frontend and API routes
```

Requires `ANTHROPIC_API_KEY` set in environment (or Vercel dashboard for deployed environments).

## What I'd Do With More Time

- **Persistent audit history** -- database-backed storage so audits survive page refresh
- **Streaming extraction** -- SSE for real-time page-by-page progress instead of batch polling
- **Confidence calibration** -- compare AI scores against human-reviewed audits to tune thresholds
- **Parallel evidence display** -- show alternate evidence inline instead of collapsed behind a toggle
- **Scanned PDF support** -- OCR pipeline for image-based documents (currently rejected with a clear error message)
