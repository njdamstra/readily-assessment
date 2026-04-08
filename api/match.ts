import type { VercelRequest, VercelResponse } from '@vercel/node'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { searchCorpus, type CorpusMatch } from '../src/lib/corpus-search'
import { BatchResultSchema } from './schemas'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 })

const MATCHING_SYSTEM_PROMPT = `You are a healthcare compliance auditor evaluating whether regulatory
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
per requirement, in the same order they were provided.`

interface RequirementInput {
  number: number
  text: string
  referenceSection: string | null
  category?: string
}

function buildMatchPrompt(
  requirements: RequirementInput[],
  excerpts: CorpusMatch[],
): string {
  const reqsXml = requirements
    .map((r) => {
      const ref = r.referenceSection ? ` (Reference: ${r.referenceSection})` : ''
      return `<requirement number="${r.number}">${r.text}${ref}</requirement>`
    })
    .join('\n')

  const excerptLines = excerpts
    .map((e) => {
      const text = e.text.length > 3000 ? e.text.slice(0, 3000) + '...' : e.text
      return `--- ${e.docId}: ${e.title} (Page ${e.page}) ---\n"${text}"`
    })
    .join('\n\n')

  return (
    `<requirements>\n${reqsXml}\n</requirements>\n\n` +
    `<policy_excerpts count="${excerpts.length}">\n${excerptLines}\n</policy_excerpts>\n\n` +
    `Return a JSON array of ${requirements.length} result objects:\n` +
    `[\n  {\n    "status": "met" | "not_met" | "needs_review",\n` +
    `    "confidence": 0.0-1.0,\n` +
    `    "evidence": { "policyId": "...", "policyTitle": "...", "pageNumber": N, ` +
    `"quotedExcerpt": "...", "relevanceExplanation": "..." } | null,\n` +
    `    "alternateEvidence": [...],\n    "auditorNotes": "..."\n  }\n]`
  )
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { requirements } = req.body as { requirements?: RequirementInput[] }

    if (!Array.isArray(requirements) || requirements.length === 0 || requirements.length > 8) {
      return res.status(400).json({ error: 'Requirements must be an array of 1-8 items' })
    }

    // Search corpus for each requirement and collect all matches
    const allMatches: CorpusMatch[] = []
    for (const r of requirements) {
      const matches = searchCorpus(r.text, 8)
      allMatches.push(...matches)
    }

    // Deduplicate corpus pages, keeping highest score per page
    const uniquePages = new Map<string, CorpusMatch>()
    for (const match of allMatches) {
      const key = `${match.docId}-${match.page}`
      const existing = uniquePages.get(key)
      if (!existing || match.score > existing.score) {
        uniquePages.set(key, match)
      }
    }
    const corpusExcerpts = Array.from(uniquePages.values())

    // Short circuit: no corpus matches → all not_met without LLM call
    if (corpusExcerpts.length === 0) {
      const results = requirements.map((r) => ({
        requirement: r,
        status: 'not_met' as const,
        confidence: 0,
        evidence: null,
        alternateEvidence: [],
        auditorNotes: 'No matching policy documents found in the corpus.',
      }))
      return res.status(200).json({ results })
    }

    const batchPrompt = buildMatchPrompt(requirements, corpusExcerpts)

    const response = await client.messages.parse(
      {
        model: 'claude-sonnet-4-6-20250514',
        max_tokens: 8192,
        system: MATCHING_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: batchPrompt }],
        output_config: { format: zodOutputFormat(BatchResultSchema) },
      },
      { timeout: 55_000 },
    )

    const parsed = response.parsed_output
    if (!parsed) {
      return res.status(502).json({ error: 'LLM response could not be parsed' })
    }

    // Zip results with original requirements, fill totalPages, handle count mismatch
    const results = requirements.map((req, i) => {
      const llmResult = parsed.results[i]
      if (!llmResult) {
        return {
          requirement: req,
          status: 'needs_review' as const,
          confidence: 0,
          evidence: null,
          alternateEvidence: [],
          auditorNotes: 'LLM did not return a result for this requirement.',
        }
      }
      return {
        ...llmResult,
        requirement: req,
        evidence: llmResult.evidence ? { ...llmResult.evidence, totalPages: 0 } : null,
        alternateEvidence: llmResult.alternateEvidence.map((e) => ({ ...e, totalPages: 0 })),
      }
    })

    return res.status(200).json({ results })
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      const status = err.status === 429 ? 429 : 502
      return res.status(status).json({
        error:
          status === 429
            ? 'Rate limited by AI service. Please try again in a moment.'
            : 'AI service error during evidence matching',
      })
    }
    console.error('Match error:', err instanceof Error ? err.message : 'Unknown error')
    return res.status(500).json({ error: 'Internal server error during matching' })
  }
}
