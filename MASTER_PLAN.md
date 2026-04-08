# Readily Take-Home #3 (ENG) -- MASTER PLAN

> **Candidate:** Nate Damstra | **Stack:** Vue 3 + TypeScript + Tailwind + Vercel
> **Timebox:** ~2 hours | **Deliverables:** Live URL + GitHub Repo

---

## 1. Executive Summary & Product Vision

### What We Are Building

A web application called **PolicyAudit** that automates healthcare compliance auditing. An auditor uploads a regulatory document (PDF) containing a list of requirements, and the app automatically:

1. Parses the PDF into discrete, numbered requirements.
2. Searches a pre-indexed corpus of 373 internal policy documents for evidence that each requirement is met.
3. Returns results progressively via parallel batch API calls, showing a Met/Not Met/Needs Review status with exact citations (policy name, page number, quoted excerpt).

### Why This Matters

Today, a compliance auditor at a Managed Care Plan receives a Submission Review Form with 64+ requirements. They must manually open dozens of policy PDFs, Ctrl+F through them, and copy-paste evidence into an Excel spreadsheet. A single audit can take days. This app compresses that workflow to minutes.

**The core insight:** Regulatory requirements are semi-structured (even the "hard" narrative ones follow patterns like "MCPs must...", "shall...", "is required to..."). Policy documents are also semi-structured (consistent headers, numbered sections, formal language). An LLM sitting between these two document types can map requirements to evidence with high accuracy because both sides have exploitable structure.

### What Paul Is Looking For

From the interview transcript, Paul explicitly stated:

> *"We're looking at the product and the product intuition that you're putting into this as much as the technical approach."*

> *"If I was an auditor using this product, what are things I would actually want to see and use here? What's going to actually make this usable for me?"*

> *"We get to see... your product sense and how you think about this problem as a base set of requirements and then how you can intuit beyond that of what customers would actually want to use."*

This means: **ship a functional app with thoughtful UX, not a technically perfect backend with a bare UI.** Product intuition >= technical implementation. Paul wants to see features the prompt didn't ask for that an auditor would obviously need.

**Key signals from the interview:**
- Paul values **speed of delivery AND polish** -- "getting something out quickly that's fast, but then polishing it up"
- Paul values **iteration mindset** -- "not getting latched on to what you built initially"
- Paul values **domain understanding** -- Readily's competitive advantage is semi-structured regulatory data. Show you understand this in your prompts and architecture.
- Paul **never mentioned** code quality metrics, test coverage, CI/CD. Ship working product with good UX over well-tested code with poor UX.
- The role is **hybrid PM + full-stack engineer** -- you own a module end-to-end. Demonstrate PM thinking alongside engineering.

---

## 2. Phase Breakdown (The 2-Hour Timebox)

### Pre-Work (Before the Clock Starts) -- ~15 min

| Task | Details | Status |
|------|---------|--------|
| Scaffold the project | `npm create vue@latest policyaudit -- --typescript`, add Tailwind, push to GitHub | DONE |
| Vercel setup | Import repo into Vercel, confirm auto-deploy works | DONE (vercel.json configured) |
| Install deps | `unpdf`, `@anthropic-ai/sdk`, `minisearch`, `zod`, `clsx`, `tailwind-merge` | DONE |
| Pre-process policy corpus | Run a script to extract text from all 373 policy PDFs into a MiniSearch index (`corpus-index.json`) with per-page text, policy ID, title, category, and page numbers | DONE — 3,632 pages indexed from 373 docs (15MB), 10 categories |

> **Pre-processing the corpus is NOT cheating.** The prompt says "use any AI tools." The policies are provided as static input. Pre-indexing them is what any production system would do. This is analogous to building a database before running queries against it.

---

### Phase 1: Data Pipeline + API Endpoints (50 min)

**Goal:** Upload a PDF, extract requirements, search corpus, return structured results via two clean API endpoints.

| Min | Task | Output | Status |
|-----|------|--------|--------|
| 0-10 | Build `/api/extract` Vercel endpoint | Accepts PDF via FormData, returns extracted requirements | DONE |
| 10-20 | Integrate `unpdf` for per-page text extraction | `string[]` with one entry per page, plus `totalPages` | DONE |
| 20-30 | Build requirement extraction prompt + Haiku call | Array of `Requirement` objects via `zodOutputFormat()` | DONE |
| 30-40 | Build `/api/match` Vercel endpoint | Accepts batch of requirements, returns `AuditResult[]` | DONE |
| 40-50 | Integrate MiniSearch corpus lookup + Sonnet evidence matching | Batched results with citations, confidence, auditor notes | DONE |

**Architecture: Client-Side Batch Orchestration (NOT SSE)**

Instead of a single long-running SSE connection (which risks Vercel timeouts), we split into two lightweight endpoints. The client orchestrates parallel batch calls for progressive UI updates:

```
Client (Vue 3 SPA)                    Vercel Serverless
     |                                      |
     |--- POST /api/extract ------------->  |
     |    (PDF as FormData)                 |-- unpdf.extractText(pdf)
     |                                      |-- Haiku: extract 64 requirements
     |<-- JSON: { requirements: [...64] }   |  (~5s)
     |                                      |
     |   Client groups reqs into batches    |
     |   of 8, fires 3 concurrent calls:    |
     |                                      |
     |--- POST /api/match (batch 1) -----> |
     |--- POST /api/match (batch 2) -----> |-- MiniSearch: top-5 corpus pages
     |--- POST /api/match (batch 3) -----> |-- Sonnet: evaluate 8 reqs each
     |                                      |
     |<-- JSON: { results: [...8] }  x3     |  (~8-10s each)
     |                                      |
     |   Vue updates UI progressively       |
     |   as each batch response arrives     |
     |                                      |
     |--- POST /api/match (batches 4-8) -> |  (next 3 concurrent)
     |<-- JSON: { results: [...8] }         |
     |                                      |
     |   All 64 results received.           |
     |   Summary bar shows final counts.    |
```

**Why this is better than SSE:**
- Each call is <15s -- works on Vercel **Hobby** plan (no Pro needed)
- No SSE complexity (TransformStream, ReadableStream, event parsing)
- Progressive UI updates come for free as Promise.all batches resolve
- Individual error handling per batch (1 failed batch doesn't kill the audit)
- Client can retry failed batches independently

---

### Phase 2: UI/UX (50 min)

**Goal:** A clean, professional interface that demonstrates product intuition.

| Min | Task | Output | Status |
|-----|------|--------|--------|
| 50-60 | Build the Upload screen (drag-and-drop + file picker) | Landing page with clear CTA | STUB (placeholder text only) |
| 60-75 | Build the Results Dashboard (summary bar + requirement cards) | Shows Met/Not Met/Needs Review counts updating in real-time | STUB (placeholder text only) |
| 75-85 | Build RequirementCard with expandable evidence | Shows citation with policy ID, page, verbatim quote | NOT STARTED (components/ empty) |
| 85-100 | Loading states, progress indicator, error handling | Professional feel during the ~25s processing time | NOT STARTED |

### Phase 3: Polish (20 min)

| Min | Task | Output | Status |
|-----|------|--------|--------|
| 100-108 | Card entrance animations with `<TransitionGroup>` | Cards slide/fade in as batch results arrive | NOT STARTED |
| 108-114 | Filter by status (All / Met / Not Met / Needs Review) | Dropdown or tab filter on the results list | NOT STARTED |
| 114-120 | Final responsive check, deploy | Clean deployment to Vercel | NOT STARTED |

**Key principle:** Get end-to-end working by minute 50. Spend minutes 50-120 on UI and polish. A working pipeline with ugly UI is worse than a polished UI with a simple pipeline.

---

## 3. Architecture & Key Data Flow

### System Architecture

```
                         VERCEL
+----------+        +-------------------------------------------+
|          |  POST  |  /api/extract (Node Runtime, ≤15s)        |
|  Vue 3   | -----> |                                           |
|  SPA     |  PDF   |  1. unpdf.extractText(pdfBuffer)          |
|          |        |  2. Haiku: Extract requirements            |
|  Tailwind| <----- |  3. Return Requirement[]                   |
|  + TS    |  JSON  |                                           |
|          |        +-------------------------------------------+
|          |        +-------------------------------------------+
|          |  POST  |  /api/match (Node Runtime, ≤15s)          |
|          | -----> |                                           |
|          | batch  |  1. MiniSearch: find top-5 corpus pages    |
|          |  of 8  |     per requirement                       |
|          |  reqs  |  2. Sonnet: evaluate batch w/ evidence     |
|          |        |  3. Return AuditResult[]                   |
|          | <----- |                                           |
+----------+  JSON  +-------------------------------------------+
                         |
                         | reads at startup (cached in module scope)
                         v
                    +-------------------+
                    | /data/            |
                    | corpus-index.json |
                    | (MiniSearch index |
                    |  of all 373 PDFs) |
                    +-------------------+
```

### File Structure

```
policyaudit/
  public/
    (static assets only)
  data/
    corpus-index.json              # DONE — 15MB MiniSearch index, 3632 pages, 373 docs, 10 categories
  src/
    App.vue                        # DONE — Root: conditional rendering (v-if) between Upload and Results (no router)
    assets/
      main.css                     # DONE — OKLCH color tokens + @theme block
    utils/
      cn.ts                        # DONE — clsx + tailwind-merge class merger
    views/
      UploadView.vue               # STUB — placeholder text only
      ResultsView.vue              # STUB — placeholder text only
    components/
      RequirementCard.vue          # NOT STARTED — empty dir
    composables/
      useAudit.ts                  # DONE — batch orchestration logic (Phase 2: added requirements reset)
    types/
      audit.ts                     # DONE — TypeScript interfaces
    lib/
      corpus-search.ts             # DONE — MiniSearch wrapper with boilerplate stripping, topN=8
    # router/ — REMOVED (Phase 2: replaced with conditional rendering in App.vue)
  api/
    extract.ts                     # DONE — PDF upload → unpdf → Haiku extraction → Requirement[]
    match.ts                       # DONE — corpus search → Sonnet matching → AuditResult[]
    schemas.ts                     # DONE — Zod schemas for zodOutputFormat (shared by both endpoints)
  scripts/
    preprocess-corpus.ts           # DONE — One-time: 373 PDFs → MiniSearch index
  vercel.json                      # DONE — maxDuration 60, includeFiles data/**
  package.json                     # DONE — all deps installed (incl. busboy)
```

**4 Vue files, 2 API endpoints, 1 composable, 1 types file, 1 lib file, 1 utility.** Plus color tokens and preprocessing script.

### Data Flow Walkthrough

**Step 1: User uploads "Example Input Doc - Easy.pdf"**

The Vue frontend sends the PDF as `FormData` to `POST /api/extract`.

**Step 2: Server parses PDF text**

Using `unpdf` with per-page extraction:
```typescript
import { extractText } from 'unpdf'

const { text, totalPages } = await extractText(pdfBuffer, { mergePages: false })
// text is string[] — text[0] = page 1, text[1] = page 2, etc.
// totalPages = 14 (for the Easy doc)
```

**Step 3: Haiku extracts requirements (1 fast LLM call, ~2-3s)**

The merged text is sent to Claude Haiku with the requirement extraction prompt. Returns an array of 64 `Requirement` objects. Uses `zodOutputFormat()` for guaranteed schema compliance.

**Step 4: Client receives 64 requirements, begins batch orchestration**

The `useAudit` composable groups requirements into batches of 8 and fires 3 concurrent `POST /api/match` calls. As each batch resolves, results are pushed into a `shallowRef<AuditResult[]>` and the UI re-renders progressively.

**Step 5: For each batch, server finds evidence (1 Sonnet call per batch, ~8-10s)**

For each requirement in the batch:
- **MiniSearch query:** Search the pre-built index for the requirement text. Get top-5 corpus pages ranked by TF-IDF relevance.
- **Combine context:** Union of all relevant corpus pages for all 8 requirements in the batch (deduped).
- **Sonnet call:** Send all 8 requirements + combined corpus context to Sonnet. Returns 8 `AuditResult` objects with status, confidence, evidence citations, and auditor notes.

**Step 6: Vue updates UI as batches complete**

```
Batch 1 returns (reqs 1-8)   → 8 cards appear, summary: 8/64
Batch 2 returns (reqs 9-16)  → 8 more cards, summary: 16/64
Batch 3 returns (reqs 17-24) → 8 more cards, summary: 24/64
... (next 3 concurrent batches fire)
Batch 8 returns (reqs 57-64) → final cards, summary: 64/64
```

**Total wall time: ~20-25 seconds.** Each individual API call is <15s. No Vercel timeout risk.

---

## 4. The Prompts & Data Structures

### TypeScript Interfaces

```typescript
// types/audit.ts

interface Requirement {
  number: number
  text: string
  referenceSection: string | null   // e.g., "APL 25-008, page 1"
}

interface Evidence {
  policyId: string                  // e.g., "AA.1214"
  policyTitle: string               // e.g., "Hospice Services"
  pageNumber: number
  quotedExcerpt: string             // Exact verbatim quote from policy
  relevanceExplanation: string      // Why this evidence satisfies the requirement
}

interface AuditResult {
  requirement: Requirement
  status: 'met' | 'not_met' | 'needs_review'
  confidence: number                // 0.0 - 1.0
  evidence: Evidence | null         // null if not_met
  alternateEvidence: Evidence[]     // Other partial matches
  auditorNotes: string              // LLM's reasoning summary
}

interface AuditSummary {
  documentTitle: string
  totalRequirements: number
  met: number
  notMet: number
  needsReview: number
  overallComplianceRate: number     // percentage
  processedAt: string               // ISO timestamp
}

// Client-side orchestration types
interface ExtractResponse {
  requirements: Requirement[]
  documentTitle: string
  totalPages: number
}

interface MatchRequest {
  requirements: Requirement[]
}

interface MatchResponse {
  results: AuditResult[]
}

interface BatchProgress {
  completed: number
  total: number
  results: AuditResult[]
}
```

### Prompt #1: Requirement Extraction (Easy -- Structured Doc)

**Model:** Claude Haiku (fast, cheap, ~2-3s, ~$0.003)
**Structured Output:** `zodOutputFormat()` with Zod schema

```
SYSTEM:
You are a healthcare compliance document parser specializing in DHCS
submission review forms.

Your task: extract every numbered audit requirement from the document.

Rules:
- Each requirement starts with a number followed by a period (e.g., "1.", "2.")
- A requirement is the full question text, starting after the number and ending
  before the "(Reference: ...)" citation
- Extract the reference citation separately (e.g., "APL 25-008, page 1" or
  "APL 25-008, pages 3-4")
- IGNORE all checkbox markup ([ ] Yes, [ ] No), "Citation:" labels, blank
  fields, headers, footers, and page numbers
- Multi-line requirements: if the text continues across lines without a new
  number prefix, it is part of the same requirement
- This document contains approximately 64 numbered requirements. If you
  extract significantly fewer, re-examine the text for missed items.

Output ONLY a JSON array, no other text.

USER:
Parse the following regulatory document text into individual requirements.

<document>
{mergedPdfText}
</document>

Return a JSON array of requirements with this exact schema:
[
  {
    "number": 1,
    "text": "Does the P&P state that under existing Contract requirements and state law, MCPs are required to provide hospice services upon Member election...",
    "referenceSection": "APL 25-008, page 1"
  }
]
```

### Prompt #1B: Requirement Extraction (Hard -- Narrative Doc)

**Model:** Claude Sonnet (needs judgment for obligation vs description, ~5-8s per chunk)
**Strategy:** Chunk the 145-page doc by section. Send each section separately with a `startNumber` parameter.

```
SYSTEM:
You are a healthcare compliance analyst extracting regulatory requirements
from a CalAIM policy guide.

A "requirement" is any statement imposing an obligation on a Managed Care
Plan (MCP). Look for:
- "MCPs must...", "MCPs shall...", "MCPs are required to..."
- "must ensure...", "are responsible for...", "is required to..."
- Specific deadlines, thresholds, or reporting obligations

DO NOT extract:
- Background/context statements ("ECM is a program that...")
- Goals or aspirations ("DHCS envisions...")
- Definitions (unless they contain embedded obligations)

Granularity: split compound obligations into separate requirements.
"MCPs must do X and Y" becomes two requirements if X and Y are independently
auditable.

Deduplication: if the same obligation appears in multiple places, extract it
once using the most specific and detailed version.

Begin numbering at {startNumber}.

Output ONLY a JSON array, no other text.

USER:
Extract all compliance requirements from this section of the regulatory
policy guide.

<document_section title="{sectionTitle}" pages="{startPage}-{endPage}">
{sectionText}
</document_section>

Return a JSON array with this schema:
[
  {
    "number": 1,
    "text": "MCPs are responsible for administering both ECM and Community Supports in close collaboration with their network of community-based Providers.",
    "referenceSection": "Section I: Introduction, Page 3"
  }
]
```

### Prompt #2: Evidence Matching (Batched -- 8 requirements per call)

**Model:** Claude Sonnet (core value prop, needs semantic understanding, ~8-10s)
**Structured Output:** `zodOutputFormat()` with Zod schema wrapping an array
**Batching:** 8 requirements per call, topic-grouped when possible

```
SYSTEM:
You are a healthcare compliance auditor evaluating whether regulatory
requirements are satisfied by policy documents.

EVALUATION RULES:
1. "met" -- A policy excerpt DIRECTLY and SPECIFICALLY addresses the
   requirement. All key obligations in the requirement must be covered.
2. "not_met" -- No excerpt addresses the requirement, or excerpts only
   mention the general topic without addressing the specific obligation.
3. "needs_review" -- An excerpt addresses SOME but not ALL parts of the
   requirement, OR the language is close but uses different terminology that
   an auditor should verify.

COMPOUND REQUIREMENTS: If a requirement contains multiple obligations
(e.g., "must do X and Y"), ALL must be satisfied for "met". If only some
are satisfied, use "needs_review" and explain which parts are/aren't covered.

EVIDENCE RULES:
- Quotes must be VERBATIM from the policy excerpt -- do not paraphrase.
- Select the single most relevant quote as primary evidence.
- List other partially relevant excerpts in alternateEvidence.
- If multiple policies together satisfy the requirement, include all.

CONFIDENCE CALIBRATION:
- 0.95-1.0: Near-verbatim match between requirement and policy language
- 0.80-0.94: Clear match but different wording or minor gaps
- 0.60-0.79: Partial match, some interpretation needed
- Below 0.60: Weak or tangential match only

Evaluate each requirement independently. Return a JSON array with one result
per requirement, in the same order they were provided.

USER:
<requirements>
<requirement number="1">{text1} (Reference: {ref1})</requirement>
<requirement number="2">{text2} (Reference: {ref2})</requirement>
...
<requirement number="8">{text8} (Reference: {ref8})</requirement>
</requirements>

<policy_excerpts count="{excerptCount}">
--- {policyId}: {policyTitle} (Page {pageNum}) ---
"{pageText}"

--- {policyId2}: {policyTitle2} (Page {pageNum2}) ---
"{pageText2}"
...
</policy_excerpts>

Return a JSON array of {batchSize} result objects:
[
  {
    "status": "met",
    "confidence": 0.97,
    "evidence": {
      "policyId": "AA.1214",
      "policyTitle": "Hospice Services",
      "pageNumber": 3,
      "quotedExcerpt": "CalOptima Health shall provide hospice services...",
      "relevanceExplanation": "This excerpt directly addresses the requirement..."
    },
    "alternateEvidence": [],
    "auditorNotes": "Strong match found in policy AA.1214..."
  }
]
```

### Structured Output Implementation

Use the Anthropic SDK's native `zodOutputFormat()` for guaranteed JSON schema compliance:

```typescript
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat, parseOutput } from '@anthropic-ai/sdk/helpers'
import { z } from 'zod'

const AuditResultSchema = z.object({
  status: z.enum(['met', 'not_met', 'needs_review']),
  confidence: z.number().min(0).max(1),
  evidence: z.object({
    policyId: z.string(),
    policyTitle: z.string(),
    pageNumber: z.number(),
    quotedExcerpt: z.string(),
    relevanceExplanation: z.string(),
  }).nullable(),
  alternateEvidence: z.array(z.object({
    policyId: z.string(),
    policyTitle: z.string(),
    pageNumber: z.number(),
    quotedExcerpt: z.string(),
    relevanceExplanation: z.string(),
  })),
  auditorNotes: z.string(),
})

const BatchResultSchema = z.object({
  results: z.array(AuditResultSchema),
})

const client = new Anthropic()

const response = await client.messages.parse({
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 8192,
  system: EVIDENCE_MATCHING_SYSTEM_PROMPT,
  messages: [{ role: 'user', content: batchPrompt }],
  output_config: { format: zodOutputFormat(BatchResultSchema) },
  timeout: 55_000, // Stay under Vercel's 60s limit
})

const { results } = response.parsed_output // Typed & validated, no JSON.parse needed
```

### Model Selection & Cost

| Call Type | Model | Why | Cost per call | Calls per audit |
|-----------|-------|-----|---------------|-----------------|
| Requirement extraction | **Haiku** | Structured doc, clear patterns, fast | ~$0.003 | 1 |
| Evidence matching | **Sonnet** | Semantic understanding, confidence calibration | ~$0.09 | 8 (batched) |
| JSON repair retries | **Haiku** | Just fixing syntax | ~$0.001 | 0-2 |

**Total cost per audit: ~$0.72.** Do NOT use Opus -- marginal quality gain, 5x cost, 3-4x latency.

---

## 5. Corpus Strategy

### Pre-Processing All 373 PDFs

The full corpus (373 PDFs, 64MB, ~6,500 pages) is pre-processed into a single MiniSearch index. This happens **once** before deployment.

**MiniSearch** (7KB library, zero deps, TF-IDF built-in) handles:
- Full-text search with TF-IDF scoring
- Field boosting (title matches > body matches)
- Fuzzy search for typo tolerance
- Prefix search for partial terms
- Filter by category (GG, MA, HH, etc.)

**Pre-processing script:**

```typescript
// scripts/preprocess-corpus.ts
import MiniSearch from 'minisearch'
import { extractText } from 'unpdf'
import { readFileSync, writeFileSync, readdirSync } from 'fs'
import { join } from 'path'

const miniSearch = new MiniSearch({
  fields: ['text', 'title'],
  storeFields: ['docId', 'title', 'page', 'category', 'text'],
  idField: 'id',
  searchOptions: {
    boost: { title: 2 },  // Title matches rank higher
    fuzzy: 0.2,
    prefix: true,
  },
})

const documents: any[] = []
let id = 0
const corpusDir = './ENG #3/Public Policies'

for (const category of readdirSync(corpusDir)) {
  const categoryDir = join(corpusDir, category)
  for (const file of readdirSync(categoryDir).filter(f => f.endsWith('.pdf'))) {
    const pdfBuffer = readFileSync(join(categoryDir, file))
    const { text, totalPages } = await extractText(pdfBuffer, { mergePages: false })
    
    // Extract policy ID and title from filename
    const docId = file.match(/^([A-Z]+\.\d+[a-z]?)/)?.[1] || file
    
    for (let pageIdx = 0; pageIdx < text.length; pageIdx++) {
      if (text[pageIdx].trim().length < 50) continue // Skip near-empty pages
      documents.push({
        id: id++,
        docId,
        title: docId, // Will be enriched from PDF header if time permits
        page: pageIdx + 1,
        category,
        text: text[pageIdx],
      })
    }
  }
}

miniSearch.addAll(documents)
writeFileSync('./data/corpus-index.json', JSON.stringify(miniSearch))
console.log(`Indexed ${documents.length} pages from ${id} documents`)
```

**Estimated index size:** 17-30 MB for text, plus MiniSearch overhead (~1.5-3x) = **25-90 MB total.** Fits within Vercel's Node.js function memory (2GB) with room to spare. Loaded once on cold start, cached in module scope for warm invocations.

### Corpus Loading at Runtime

```typescript
// lib/corpus-search.ts
import MiniSearch from 'minisearch'
import { readFileSync } from 'fs'
import { join } from 'path'

// Module-scope cache -- persists across warm Vercel invocations
let searchIndex: MiniSearch | null = null

function getSearchIndex(): MiniSearch {
  if (!searchIndex) {
    const indexPath = join(process.cwd(), 'data', 'corpus-index.json')
    const json = readFileSync(indexPath, 'utf-8')
    searchIndex = MiniSearch.loadJSON(json, {
      fields: ['text', 'title'],
      storeFields: ['docId', 'title', 'page', 'category', 'text'],
      idField: 'id',
    })
  }
  return searchIndex
}

export function searchCorpus(query: string, topN = 5): CorpusMatch[] {
  const index = getSearchIndex()
  return index.search(query, { limit: topN })
    .map(result => ({
      docId: result.docId,
      title: result.title,
      page: result.page,
      category: result.category,
      text: result.text,
      score: result.score,
    }))
}
```

### Vercel Deployment Considerations

| Concern | Value | Implication |
|---------|-------|-------------|
| Function bundle size limit | 250 MB uncompressed | Index must be < ~200 MB (after deps). If too large, move to `/public` and fetch at runtime. |
| Function memory | 2 GB (Hobby), 4 GB (Pro) | Even a 90 MB index fits easily in memory |
| Static file upload limit | 100 MB (Hobby), 1 GB (Pro) | If index goes in `/public`, may need Pro for large indexes |
| Cold start with large index | ~500ms-2s | Acceptable. Warm starts are instant (module-scope cache). |
| `includeFiles` in vercel.json | Explicitly bundles files | Use if the index isn't auto-detected by Node File Trace |

```json
// vercel.json
{
  "functions": {
    "api/*.ts": {
      "maxDuration": 60,
      "includeFiles": "data/**"
    }
  }
}
```

---

## 6. Client-Side Batch Orchestration

### The `useAudit` Composable

This is the core client-side logic that replaces SSE:

```typescript
// composables/useAudit.ts
import { shallowRef, computed, readonly, triggerRef } from 'vue'
import type { Requirement, AuditResult, AuditSummary } from '@/types/audit'

const BATCH_SIZE = 8
const MAX_CONCURRENT = 3

export function useAudit() {
  const requirements = shallowRef<Requirement[]>([])
  const results = shallowRef<AuditResult[]>([])
  const isProcessing = shallowRef(false)
  const error = shallowRef<string | null>(null)
  const progress = computed(() => ({
    completed: results.value.length,
    total: requirements.value.length,
  }))

  const summary = computed<AuditSummary | null>(() => {
    if (results.value.length === 0) return null
    const met = results.value.filter(r => r.status === 'met').length
    const notMet = results.value.filter(r => r.status === 'not_met').length
    const needsReview = results.value.filter(r => r.status === 'needs_review').length
    return {
      documentTitle: '',
      totalRequirements: requirements.value.length,
      met,
      notMet,
      needsReview,
      overallComplianceRate: Math.round((met / requirements.value.length) * 100),
      processedAt: new Date().toISOString(),
    }
  })

  async function runAudit(file: File) {
    isProcessing.value = true
    error.value = null
    results.value = []

    try {
      // Step 1: Extract requirements
      const formData = new FormData()
      formData.append('file', file)
      const extractRes = await fetch('/api/extract', { method: 'POST', body: formData })
      if (!extractRes.ok) throw new Error('Failed to extract requirements')
      const { requirements: reqs } = await extractRes.json()
      requirements.value = reqs

      // Step 2: Batch match with concurrency control
      const batches: Requirement[][] = []
      for (let i = 0; i < reqs.length; i += BATCH_SIZE) {
        batches.push(reqs.slice(i, i + BATCH_SIZE))
      }

      // Process batches with MAX_CONCURRENT limit
      for (let i = 0; i < batches.length; i += MAX_CONCURRENT) {
        const chunk = batches.slice(i, i + MAX_CONCURRENT)
        const promises = chunk.map(batch =>
          fetch('/api/match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requirements: batch }),
          })
            .then(res => res.json())
            .then(data => {
              // Push results progressively
              results.value = [...results.value, ...data.results]
            })
            .catch(err => {
              // Mark failed batch as needs_review, don't kill the audit
              const failedResults = batch.map(req => ({
                requirement: req,
                status: 'needs_review' as const,
                confidence: 0,
                evidence: null,
                alternateEvidence: [],
                auditorNotes: `Automated analysis failed: ${err.message}. Manual review required.`,
              }))
              results.value = [...results.value, ...failedResults]
            })
        )
        await Promise.all(promises)
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Unknown error'
    } finally {
      isProcessing.value = false
    }
  }

  return {
    requirements: readonly(requirements),
    results: readonly(results),
    isProcessing: readonly(isProcessing),
    error: readonly(error),
    progress,
    summary,
    runAudit,
  }
}
```

**Key patterns:**
- `shallowRef` for performance (avoids deep reactivity on 64+ complex objects)
- Full array replacement (`results.value = [...results.value, ...newItems]`) triggers reactivity
- `readonly()` wrappers on exposed refs prevent external mutation
- Failed batches degrade to `needs_review` instead of crashing -- auditor never loses successful results
- `MAX_CONCURRENT = 3` prevents rate limiting while keeping parallelism

---

## 7. UI/UX Design

### Layout Blueprint

```
+------------------------------------------------------------------+
|  PolicyAudit by Readily                          [Upload New Doc] |
+------------------------------------------------------------------+
|                                                                    |
|  AUDIT SUMMARY                                                     |
|  +----------+  +----------+  +----------+  +------------------+   |
|  | 34 MET   |  | 8 NOT MET|  | 3 REVIEW |  | 64 TOTAL         |  |
|  | (green)  |  | (red)    |  | (amber)  |  | Requirements     |  |
|  +----------+  +----------+  +----------+  +------------------+   |
|                                                                    |
|  Progress: [========================>     ] 38/64 analyzed        |
|                                                                    |
|  REQUIREMENTS                          [All | Met | Not Met | ?] |
|  +--------------------------------------------------------------+ |
|  | #1  MET  95%                                                  | |
|  | Does the P&P state that under existing Contract requirements  | |
|  | and state law, MCPs are required to provide hospice services  | |
|  | upon Member election...                                       | |
|  |                                                               | |
|  | v EVIDENCE                                                    | |
|  | +----------------------------------------------------------+  | |
|  | | Policy: AA.1214 - Hospice Services                        |  | |
|  | | Page: 3                                                   |  | |
|  | | "CalOptima Health shall provide hospice services to       |  | |
|  | |  Members who elect such services. Hospice coverage shall  |  | |
|  | |  be provided in benefit periods consisting of two 90-day  |  | |
|  | |  periods..."                                              |  | |
|  | +----------------------------------------------------------+  | |
|  +--------------------------------------------------------------+ |
|  +--------------------------------------------------------------+ |
|  | #2  NOT MET  87%                                              | |
|  | Does the P&P state that Members who qualify for and elect to  | |
|  | receive hospice care services remain enrolled in an MCP...    | |
|  +--------------------------------------------------------------+ |
+------------------------------------------------------------------+
```

### Feature Tiers (Prioritized by Impact on Paul)

#### Tier 1: Must Ship (Core Value -- the minimum viable demo)

| Feature | Why It Matters | Implementation |
|---------|---------------|----------------|
| **Summary Dashboard** | Auditors need a high-level compliance snapshot | 4 stat cards (Met, Not Met, Review, Total) with color coding, inline in `ResultsView.vue` |
| **Requirement List with Status** | The core output -- a scannable checklist | `RequirementCard.vue`: collapsible cards with green/red/amber status badges |
| **Exact Citations** | Auditors must cite specific policy + page + quote | Evidence block inside each card with policy ID, page number, verbatim quote |
| **Progressive Loading** | Processing 64 requirements takes ~25s; users need feedback | Progress bar + cards appearing as batch results arrive via `<TransitionGroup>` |

#### Tier 2: Should Ship (What Paul called "intuiting beyond base requirements")

| Feature | Why It Matters | Implementation |
|---------|---------------|----------------|
| **Confidence Scores** | Auditors need to prioritize their review time | Color-coded percentage inline on each card (green >90%, amber 70-90%, red <70%) |
| **Filter by Status** | Auditors want to focus on failures first | Tab bar or dropdown: All / Met / Not Met / Needs Review |
| **Auditor Notes** | The LLM's reasoning helps auditors understand matches | Expandable "AI Analysis" section in each card |
| **Document Context Header** | Show what was uploaded and processing stats | "APL 25-008: Hospice Services | 64 requirements | Processed Apr 7, 2026" |

#### Tier 3: If Time Allows (Wow Factor)

| Feature | Why It Matters | Implementation |
|---------|---------------|----------------|
| **Sort by Confidence** | Surface the weakest matches that need human attention | Sort toggle: by requirement number vs by confidence (ascending) |
| **Card Animations** | Professional feel, shows polish | `<TransitionGroup>` with Tailwind `opacity-0 translate-y-4` → `opacity-100 translate-y-0` |
| ~~**Dark Mode**~~ | ~~Shows attention to design craft~~ | **DESCOPED — light mode only** |

#### Tier 4: Document but Don't Build (Interview Talking Points)

| Feature | Why It Matters |
|---------|---------------|
| **Manual Override** | Auditors MUST be able to override AI decisions for their final report |
| **Export to CSV/PDF** | Auditors need to submit results in their existing reporting workflows |
| **"Hard" Doc Mode** | Process narrative documents, not just structured forms |
| **Audit History** | Save past audits for trend tracking |
| **Diff View** | When a policy is updated, highlight what changed |
| **Collaborative Review** | Multiple auditors review the same audit |
| **Regulatory Update Alerts** | When a new APL is published, flag affected policies |
| **Auto-Remediation Suggestions** | For "not met" requirements, suggest policy language to add |

### Vue Component Patterns

**Use `shallowRef` for the results array:**
```typescript
const results = shallowRef<AuditResult[]>([])
// Triggers reactivity on full replacement:
results.value = [...results.value, ...newBatch]
```

**Use `<TransitionGroup>` for card animations (no custom CSS):**
```vue
<TransitionGroup
  enter-active-class="transition duration-400 ease-out"
  enter-from-class="opacity-0 translate-y-4"
  enter-to-class="opacity-100 translate-y-0"
  tag="div"
  class="space-y-4"
>
  <RequirementCard
    v-for="result in filteredResults"
    :key="result.requirement.number"
    :result="result"
  />
</TransitionGroup>
```

---

## 8. Error Handling Strategy

### Per-Batch Error Recovery

One failed LLM call should never kill the entire audit. Strategy:

```typescript
// In useAudit.ts, per-batch error handling:
.catch(err => {
  // Mark failed requirements as needs_review, not as errors
  const failedResults = batch.map(req => ({
    requirement: req,
    status: 'needs_review' as const,
    confidence: 0,
    evidence: null,
    alternateEvidence: [],
    auditorNotes: `Automated analysis failed: ${err.message}. Manual review required.`,
  }))
  results.value = [...results.value, ...failedResults]
})
```

### LLM Error Handling

```typescript
// In api/match.ts
const client = new Anthropic({ maxRetries: 2 }) // Built-in retry for 429, 529

try {
  const response = await client.messages.parse({
    // ...
    timeout: 55_000, // Stay under Vercel's 60s limit
  })
  return response.parsed_output
} catch (e) {
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401) throw new Error('Invalid API key')
    if (e.status === 429) throw new Error('Rate limited -- try again')
    if (e.status === 529) throw new Error('API overloaded -- try again')
  }
  throw e
}
```

### PDF Parsing Fallback

```typescript
// In api/extract.ts
const { text, totalPages } = await extractText(pdfBuffer, { mergePages: false })
const mergedText = text.join('\n\n--- Page Break ---\n\n')

if (mergedText.trim().length < 200) {
  // Likely a scanned PDF with no text layer
  return Response.json({
    error: 'This PDF appears to be scanned/image-based. Please upload a text-based PDF.',
  }, { status: 400 })
}
```

---

## 9. MVP vs. Production Architecture

| Concern | MVP (Ship in 2 hours) | Production (Week 2+) |
|---------|----------------------|---------------------|
| **Policy Corpus** | Pre-built MiniSearch index bundled with deployment | User uploads policies; stored in S3/R2; indexed in vector DB |
| **Search** | MiniSearch TF-IDF (keyword + fuzzy matching) | Embedding-based semantic search (RAG with vector DB) |
| **LLM Calls** | Batched 8/call, 3 concurrent via client orchestration | Server-side queue with rate limiting and retries |
| **Progressive Updates** | Client-side batch orchestration (parallel fetch) | WebSocket or Vercel AI SDK with resumable streams |
| **State** | Ephemeral (results only live in browser session) | Persisted audits in PostgreSQL with revision history |
| **Auth** | None | SSO / organization-based access control |
| **Hard Doc Support** | Mentioned in README, not implemented | Chunked extraction with deduplication across sections |
| **Error Recovery** | Degrade to needs_review per batch | Retry queue with dead-letter for manual review |

### The Upgrade Path (What to Tell Paul)

> "The MVP pre-loads the policy corpus as a MiniSearch TF-IDF index. To upgrade to production, you swap MiniSearch for a vector database (Pinecone/Weaviate) with embedding-based semantic search. The LLM prompts, the API contract, and the UI remain identical -- only the search layer changes. The client-side batch orchestration could be replaced with WebSockets for a smoother streaming experience, but the current approach already gives progressive updates and handles errors gracefully."

This shows you understand the seam lines between prototype and product.

---

## 10. Risk Mitigation

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| Corpus index too large for Vercel bundle | Medium | If >200MB, move to `/public` and fetch at runtime on cold start. Or split by category and lazy-load. |
| LLM latency makes processing slow | Medium | Batching (8 reqs/call) + concurrency (3 simultaneous) keeps total to ~25s. Can reduce batch size if quality suffers. |
| Haiku output limit (8K tokens) for extraction | Low | 64 requirements fits in ~5K tokens. No issue. |
| `unpdf` fails on scanned/image PDFs | Low | The provided PDFs are text-based. Add detection + user-friendly error. |
| MiniSearch returns irrelevant results | Medium | TF-IDF + field boosting on title is usually good enough. Add a healthcare synonym map (20-30 terms) if time permits. |
| Running over 2 hours | High | Strict phase discipline. Get pipeline working by minute 50. Everything after is UI polish. |
| Rate limiting on Anthropic API | Low | SDK has built-in retry. MAX_CONCURRENT=3 is conservative. |

---

## 11. What to Say in the Follow-Up Interview

Paul mentioned the next step is a system design interview based on what you built. Be ready to discuss:

1. **"How would you scale the corpus search?"** -- Describe the transition from MiniSearch TF-IDF to a RAG pipeline with embeddings (e.g., OpenAI `text-embedding-3-small` into Pinecone/Weaviate). Mention chunking strategies for long policy docs (sliding window with overlap). Note that MiniSearch handles the MVP case well because healthcare compliance language is highly specific -- keyword overlap between requirements and policies is naturally high.

2. **"How would you handle the Hard example at scale?"** -- Discuss a two-pass approach: first pass chunks the 145-page narrative by section, sends each to Sonnet with the obligation extraction prompt, deduplicates across sections. Second pass matches those against the corpus. The key challenge is distinguishing obligations ("MCPs must...") from descriptions ("ECM is...").

3. **"What about accuracy? How do you handle hallucination?"** -- Cite the verbatim-quote-only rule in the prompts. Mention the `needs_review` status as a safety valve. Discuss the confidence calibration scale (0.95+ verbatim, 0.80-0.94 clear match, etc.). The manual override feature exists because AI should assist auditors, not replace them.

4. **"How does this connect to Readily's existing platform?"** -- Reference Paul's description of modules. This audit tool would be one module within Readily's platform. It connects to their policy management module (where policies are stored) and their reporting module (where audit results are compiled). The client-side orchestration pattern could be replaced with a server-side job queue that persists audit state across sessions.

5. **"What would you build next?"** -- Manual override (auditors must be able to correct AI decisions), export to CSV/PDF (auditors submit results in existing workflows), audit history with trend analysis, and regulatory update monitoring (watch for new APLs, auto-flag affected policies). These are Tiers 3-4 from the feature roadmap.

6. **"Why client-side orchestration instead of SSE?"** -- Explain the tradeoff: SSE from a single Vercel function risks timeout (64 sequential LLM calls at 3-4s each = 4 minutes). Client-side orchestration splits the work into independent <15s API calls, gives progressive updates, handles errors per-batch, and works on the Hobby plan. The upgrade to WebSockets or SSE would be appropriate when you move to a persistent server (not serverless).

---

## 12. Quick-Reference Cheat Sheet

### Commands to Run

```bash
# Scaffold
npm create vue@latest policyaudit -- --typescript
cd policyaudit
npm install -D tailwindcss @tailwindcss/vite
npm install unpdf @anthropic-ai/sdk minisearch zod

# Vercel setup
npm i -g vercel
vercel link
vercel dev  # local dev with serverless functions

# Pre-process corpus (run once, before the clock)
npx tsx scripts/preprocess-corpus.ts

# Deploy
git push  # auto-deploys via Vercel GitHub integration
```

### Environment Variables (Vercel Dashboard)

```
ANTHROPIC_API_KEY=sk-ant-...
```

### Key Vercel Config

```json
// vercel.json
{
  "functions": {
    "api/*.ts": {
      "maxDuration": 60,
      "includeFiles": "data/**"
    }
  }
}
```

### Ranked: What Will Impress Paul Most

1. **A working app an auditor could actually use** -- summary dashboard, scannable list, exact citations
2. **Features the prompt didn't ask for** -- filter by status, confidence scores, auditor notes
3. **Understanding the auditor's workflow** -- evidence format matching what they'd paste into reports
4. **Semi-structured data insight in prompts** -- leveraging "Does the P&P state..." patterns
5. **Clean module architecture** -- explained in README, not over-engineered in code
6. **Progressive loading** -- cards appearing as batches complete
7. **Clear articulation of tradeoffs** -- MVP vs production, what you'd build next
