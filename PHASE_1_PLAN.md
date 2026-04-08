# Phase 1: Data Pipeline + API Endpoints

> **Goal:** Upload a PDF, extract requirements, search corpus, return structured results.
> **Scope:** 2 API endpoints + 1 shared Zod schema file. Everything else is already done.
> **Execution:** One-shot. No sub-phases needed.

---

## What's Already Done (Don't Touch)

| File | Status | Notes |
|------|--------|-------|
| `src/types/audit.ts` | DONE | TS interfaces: Requirement, Evidence, AuditResult, AuditSummary |
| `src/composables/useAudit.ts` | DONE | Batch orchestration (BATCH_SIZE=8, MAX_CONCURRENT=3), progressive results via shallowRef |
| `src/lib/corpus-search.ts` | DONE | `searchCorpus(query, topN=8)` with boilerplate stripping, module-scope cache |
| `data/corpus-index.json` | DONE | 15MB, 3632 pages, 373 docs, 10 categories |
| `src/types/audit.ts` | DONE | Has `category: 'structured' | 'narrative'` field on Requirement (not in master plan — keep it) |
| `src/types/audit.ts` | DONE | Evidence has `totalPages: number` field (not in master plan — keep it) |

---

## Task 1: Create Zod Schemas (`api/schemas.ts`)

New file. Defines the Zod schemas used by both endpoints for `zodOutputFormat()`.

**Why separate file:** Both endpoints import from it. Keeps endpoint files focused on request handling.

```typescript
// api/schemas.ts
import { z } from 'zod'

// --- Extract endpoint schemas ---

export const RequirementSchema = z.object({
  number: z.number(),
  text: z.string(),
  referenceSection: z.string().nullable(),
})

export const ExtractResultSchema = z.object({
  requirements: z.array(RequirementSchema),
})

// --- Match endpoint schemas ---

export const EvidenceSchema = z.object({
  policyId: z.string(),
  policyTitle: z.string(),
  pageNumber: z.number(),
  quotedExcerpt: z.string(),
  relevanceExplanation: z.string(),
})

export const AuditResultSchema = z.object({
  status: z.enum(['met', 'not_met', 'needs_review']),
  confidence: z.number().min(0).max(1),
  evidence: EvidenceSchema.nullable(),
  alternateEvidence: z.array(EvidenceSchema),
  auditorNotes: z.string(),
})

export const BatchResultSchema = z.object({
  results: z.array(AuditResultSchema),
})
```

**Notes:**
- Zod schemas intentionally DON'T include `requirement` in AuditResult — the LLM doesn't need to echo back the requirement. We re-attach it client-side in the match handler before returning.
- `category` and `totalPages` from the TS interfaces are populated server-side, not by the LLM.
- Using Zod 4 (`^4.3.6`). The SDK's `zodOutputFormat` already imports from `zod/v4` — confirmed compatible.

---

## Task 2: Build `/api/extract` endpoint

**Replace the stub in `api/extract.ts`.**

### Request
- `POST /api/extract`
- Body: `multipart/form-data` with a `file` field containing the PDF

### Response
```json
{
  "requirements": [{ "number": 1, "text": "...", "referenceSection": "..." }],
  "documentTitle": "APL 25-008",
  "totalPages": 14
}
```

### Implementation Steps

1. **Parse multipart body** — Vercel doesn't auto-parse FormData. Use the Web API approach:
   - Read `req.body` as Buffer (Vercel provides raw body when content-type is multipart)
   - OR: Set `export const config = { api: { bodyParser: false } }` and manually read the stream
   - Simplest: use `formidable` or just read the raw buffer from the request
   - **Decision:** Use the built-in `req` body parsing. Vercel with `@vercel/node` provides `req.body` as a Buffer when the Content-Type is multipart. We need to extract the file from the multipart form data.
   - **Approach:** Use `busboy` (lightweight multipart parser, 0 deps) to parse the incoming stream and extract the PDF buffer.
   - **Alternative simpler approach:** Since we control the client, we could also send the PDF as raw binary with `Content-Type: application/pdf` and avoid multipart entirely. But `useAudit.ts` already sends FormData, so stick with multipart.

2. **Extract text with unpdf:**
   ```typescript
   import { extractText } from 'unpdf'
   const pdfBuffer = new Uint8Array(fileBuffer)
   const { text, totalPages } = await extractText(pdfBuffer, { mergePages: false })
   const mergedText = text.join('\n\n--- Page Break ---\n\n')
   ```

3. **Validate extracted text** — reject scanned/image PDFs:
   ```typescript
   if (mergedText.trim().length < 200) {
     return res.status(400).json({ error: 'PDF appears to be scanned/image-based. Please upload a text-based PDF.' })
   }
   ```

4. **Call Haiku with zodOutputFormat:**
   ```typescript
   import Anthropic from '@anthropic-ai/sdk'
   import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
   import { ExtractResultSchema } from './schemas'

   const response = await client.messages.parse({
     model: 'claude-haiku-4-5-20251001',
     max_tokens: 8192,
     system: EXTRACTION_SYSTEM_PROMPT,
     messages: [{ role: 'user', content: userPrompt }],
     output_config: { format: zodOutputFormat(ExtractResultSchema) },
     timeout: 55_000,
   })
   const { requirements } = response.parsed_output
   ```

5. **Return response** with requirements + metadata.

### System Prompt (Extraction)
Use the prompt from MASTER_PLAN Section 4 — Prompt #1 (Structured Doc). Key points:
- Parse numbered requirements (e.g., "1.", "2.")
- Extract reference citations separately
- Ignore checkboxes, headers, footers
- Multi-line requirements belong to same item
- ~64 expected requirements

### Multipart Parsing Decision

**Use `busboy`** — it's the standard Node multipart parser (express/multer use it internally), ~30KB, zero deps.

```bash
npm install busboy @types/busboy
```

If we want to avoid adding a dep, alternative: disable body parsing and read the raw stream with a small helper. But busboy is cleaner for a 2-hour project.

**Actually — simpler option:** Check if Vercel's `@vercel/node` already handles multipart. If `req.body` is already a Buffer of the file content... no, it won't be — multipart encoding wraps the file in boundaries. We need a parser.

**Simplest possible approach:** Have the client send raw binary (`Content-Type: application/pdf`) instead of FormData. This avoids multipart parsing entirely. But useAudit.ts already uses FormData... we'd need to change it.

**Final decision:** Use `busboy`. It's 2 lines of real code, battle-tested, and keeps the client-side FormData pattern intact.

---

## Task 3: Build `/api/match` endpoint

**Replace the stub in `api/match.ts`.**

### Request
```json
{
  "requirements": [{ "number": 1, "text": "...", "referenceSection": "...", "category": "structured" }]
}
```
Batch of up to 8 requirements (controlled by `useAudit.ts` BATCH_SIZE).

### Response
```json
{
  "results": [{
    "requirement": { "number": 1, "text": "...", "referenceSection": "...", "category": "structured" },
    "status": "met",
    "confidence": 0.95,
    "evidence": { "policyId": "AA.1214", "policyTitle": "AA.1214", "pageNumber": 3, "totalPages": 72, "quotedExcerpt": "...", "relevanceExplanation": "..." },
    "alternateEvidence": [],
    "auditorNotes": "..."
  }]
}
```

### Implementation Steps

1. **Parse JSON body** — straightforward, Vercel auto-parses JSON.

2. **Search corpus for each requirement:**
   ```typescript
   import { searchCorpus } from '../src/lib/corpus-search'

   for (const req of requirements) {
     const matches = searchCorpus(req.text, 8) // top 8 per requirement
     // Collect all unique corpus pages across the batch
   }
   ```

3. **Deduplicate corpus pages across the batch** — union of all top matches for all 8 requirements. This gives Sonnet the full context to evaluate all requirements in one call.

4. **Build the evidence matching prompt** — format requirements in XML tags, format corpus excerpts with policy ID + page + text.

5. **Call Sonnet with zodOutputFormat:**
   ```typescript
   const response = await client.messages.parse({
     model: 'claude-sonnet-4-6-20250514',
     max_tokens: 8192,
     system: MATCHING_SYSTEM_PROMPT,
     messages: [{ role: 'user', content: batchPrompt }],
     output_config: { format: zodOutputFormat(BatchResultSchema) },
     timeout: 55_000,
   })
   ```

6. **Re-attach requirement objects** to each result (LLM returns results in order, we zip them back):
   ```typescript
   const results = response.parsed_output.results.map((result, i) => ({
     ...result,
     requirement: requirements[i],
     evidence: result.evidence ? { ...result.evidence, totalPages: 0 } : null,
   }))
   ```

7. **Return response.**

### System Prompt (Matching)
Use MASTER_PLAN Section 4 — Prompt #2. Key points:
- met/not_met/needs_review evaluation rules
- Compound requirements need ALL parts satisfied
- Verbatim quotes only
- Confidence calibration scale (0.95-1.0 near-verbatim, 0.80-0.94 clear match, etc.)
- Return results in same order as input requirements

### Import Path for corpus-search

The match endpoint at `api/match.ts` needs to import from `src/lib/corpus-search.ts`. In Vercel serverless, this should work with relative imports:
```typescript
import { searchCorpus } from '../src/lib/corpus-search'
```

Verify this resolves correctly in `vercel dev`. If not, may need to adjust tsconfig paths or use a direct relative path.

---

## Task 4: Install busboy + Smoke Test

1. `npm install busboy && npm install -D @types/busboy`
2. `npx vercel dev`
3. Test extract: `curl -X POST -F "file=@./path/to/test.pdf" http://localhost:3000/api/extract`
4. Test match: `curl -X POST -H "Content-Type: application/json" -d '{"requirements":[{"number":1,"text":"Does the P&P state that MCPs are required to provide hospice services","referenceSection":"APL 25-008, page 1","category":"structured"}]}' http://localhost:3000/api/match`

---

## Key Decisions & Gotchas

### SDK API Signature (CORRECTED from Master Plan)
The master plan shows `output_format: zodOutputFormat(Schema)`. The actual SDK v0.85 uses:
```typescript
output_config: { format: zodOutputFormat(Schema) }
```
And the method is `client.messages.parse()`, which returns `response.parsed_output`.

### Model IDs
- **Haiku:** `claude-haiku-4-5-20251001`
- **Sonnet:** `claude-sonnet-4-6-20250514`

Verify these are current. The SDK example shows `claude-sonnet-4-5-20250929` — may need to check. Use the latest available model IDs.

### Zod 4 Compatibility
Confirmed: SDK v0.85 imports `zod/v4` internally. Our Zod `^4.3.6` is compatible. `z.toJSONSchema()` is used internally by `zodOutputFormat`.

### Types Mismatch: `category` field
`audit.ts` has `category: 'structured' | 'narrative'` on Requirement but the extraction Zod schema doesn't include it (LLM doesn't determine this). Server-side, we default to `'structured'` when returning from extract. This field is for future "Hard doc" mode.

### Types Mismatch: `totalPages` on Evidence
`audit.ts` has `totalPages: number` on Evidence. The LLM doesn't know totalPages. We set it to `0` or look it up from corpus metadata. Minor — UI can omit display if 0.

### Error Handling
- Per the master plan: `maxRetries: 2` on the Anthropic client for 429/529
- Timeout: `55_000` (under Vercel 60s limit)
- Scanned PDF detection: check text length < 200 chars

### File Size Limit
Vercel Hobby plan: 4.5MB request body limit. Most regulatory PDFs are under this. If we hit it, we'll see a 413 error before our code runs — no code-level handling needed.

---

## Execution Order

```
1. npm install busboy @types/busboy
2. Create api/schemas.ts (Zod schemas)
3. Implement api/extract.ts (PDF → requirements)
4. Implement api/match.ts (requirements → audit results)
5. Smoke test with vercel dev + curl
```

All 4 code tasks can be written sequentially in one pass. No dependencies between extract and match (they share only schemas.ts).

---

## Success Criteria

- [ ] `POST /api/extract` with a PDF returns `{ requirements: [...], documentTitle, totalPages }`
- [ ] `POST /api/match` with 1-8 requirements returns `{ results: [...] }` with status/confidence/evidence
- [ ] Error handling: scanned PDFs get 400, API errors get appropriate status codes
- [ ] Full pipeline: upload Easy test doc → get 64 requirements → batch match → get 64 audit results
