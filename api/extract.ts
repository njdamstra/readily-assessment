import type { VercelRequest, VercelResponse } from '@vercel/node'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { ExtractResultSchema } from './schemas.js'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 3 })

const EXTRACTION_SYSTEM_PROMPT = `You are a healthcare compliance document parser.

Your task: extract every audit requirement from this document section.

STRUCTURED DOCUMENTS (numbered checklists):
- Each requirement starts with a number followed by a period (e.g., "1.", "2.")
- A requirement is the full question text, starting after the number and ending
  before the "(Reference: ...)" citation
- Extract the reference citation separately (e.g., "APL 25-008, page 1" or
  "APL 25-008, pages 3-4")
- Preserve the ORIGINAL document numbering
- IGNORE all checkbox markup ([ ] Yes, [ ] No), "Citation:" labels, blank
  fields, headers, footers, and page numbers

NARRATIVE DOCUMENTS (policy guides):
- A requirement is any statement imposing an obligation on a Managed Care Plan
  (look for "must", "shall", "is required to", "are responsible for")
- DO NOT extract background descriptions, goals, or definitions without obligations
- Assign sequential numbers starting at 1

BOUNDARY HANDLING:
- If text at the very start is clearly a continuation from a previous page,
  include the requirement only if its number or obligation keyword is visible here
- Multi-line requirements: if the text continues across lines without a new
  number prefix, it is part of the same requirement
- If you extract significantly fewer requirements than expected, re-examine
  the text for missed items

Output ONLY a JSON array, no other text.`

function buildChunkExtractionPrompt(
  mergedText: string,
  startPage: number,
  endPage: number,
  totalPages: number,
): string {
  return `Parse pages ${startPage}-${endPage} of this ${totalPages}-page regulatory document into individual requirements.

<document_section pages="${startPage}-${endPage}" total_pages="${totalPages}">
${mergedText}
</document_section>

Return a JSON array of requirements with this exact schema:
[
  {
    "number": 1,
    "text": "Does the P&P state that under existing Contract requirements and state law, MCPs are required to provide hospice services upon Member election...",
    "referenceSection": "APL 25-008, page 1"
  }
]`
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { pages, pageOffset, totalPages } = req.body as {
      pages?: string[]
      pageOffset?: number
      totalPages?: number
    }

    if (
      !Array.isArray(pages) ||
      pages.length === 0 ||
      typeof pageOffset !== 'number' ||
      typeof totalPages !== 'number'
    ) {
      return res.status(400).json({
        error: 'Invalid request: expected { pages: string[], pageOffset: number, totalPages: number }',
      })
    }

    // Build page-annotated text with page numbers
    const mergedText = pages
      .map((pageText, i) => `--- Page ${pageOffset + i + 1} ---\n${pageText}`)
      .join('\n\n')

    const startPage = pageOffset + 1
    const endPage = pageOffset + pages.length

    console.log(`Extract: pages ${startPage}-${endPage} of ${totalPages}, ${mergedText.length} chars`)

    const response = await client.messages.parse(
      {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 8192,
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildChunkExtractionPrompt(mergedText, startPage, endPage, totalPages) }],
        output_config: { format: zodOutputFormat(ExtractResultSchema) },
      },
      { timeout: 55_000 },
    )

    const parsed = response.parsed_output
    if (!parsed) {
      console.error('No parsed output from LLM')
      return res.status(502).json({ error: 'LLM returned no parseable output' })
    }

    console.log(`Extracted ${parsed.requirements.length} requirements from pages ${startPage}-${endPage}`)

    const requirements = parsed.requirements.map((r) => ({
      ...r,
      category: 'structured' as const,
    }))

    return res.status(200).json({ requirements, totalPages })
  } catch (err) {
    console.error('Extract error:', err instanceof Error ? err.message : String(err))

    if (err instanceof Anthropic.APIError) {
      const status = err.status === 429 ? 429 : 502
      return res.status(status).json({
        error:
          status === 429
            ? 'Rate limited by AI service. Please try again in a moment.'
            : `AI service error: ${err.message}`,
      })
    }
    return res.status(500).json({ error: 'Internal server error during extraction' })
  }
}
