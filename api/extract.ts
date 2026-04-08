import type { VercelRequest, VercelResponse } from '@vercel/node'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { extractText } from 'unpdf'
import Busboy from 'busboy'
import { ExtractResultSchema } from './schemas'

export const config = { api: { bodyParser: false } }

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2 })

const EXTRACTION_SYSTEM_PROMPT = `You are a healthcare compliance document parser specializing in DHCS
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
- If you extract significantly fewer requirements than expected, re-examine
  the text for missed items.

Output ONLY a JSON array, no other text.`

function buildExtractionPrompt(mergedPdfText: string): string {
  return `Parse the following regulatory document text into individual requirements.

<document>
${mergedPdfText}
</document>

Return a JSON array of requirements with this exact schema:
[
  {
    "number": 1,
    "text": "Does the P&P state that under existing Contract requirements and state law, MCPs are required to provide hospice services upon Member election...",
    "referenceSection": "APL 25-008, page 1"
  }
]`
}

const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB
const MAX_TEXT_LENGTH = 200_000 // ~50K tokens

function parseMultipartFile(req: VercelRequest): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let settled = false
    const busboy = Busboy({
      headers: req.headers,
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    })
    const chunks: Buffer[] = []
    let fileFound = false

    busboy.on('file', (fieldname, stream, info) => {
      if (fieldname !== 'file') {
        stream.resume()
        return
      }
      if (info.mimeType !== 'application/pdf') {
        stream.resume()
        if (!settled) { settled = true; reject(new Error('Only PDF files are accepted')) }
        return
      }
      fileFound = true
      stream.on('data', (chunk: Buffer) => chunks.push(chunk))
      stream.on('limit', () => {
        if (!settled) { settled = true; reject(new Error('File too large')) }
      })
      stream.on('end', () => {
        if (!settled) { settled = true; resolve(Buffer.concat(chunks)) }
      })
      stream.on('error', (err) => {
        if (!settled) { settled = true; reject(err) }
      })
    })

    busboy.on('error', (err) => {
      if (!settled) { settled = true; reject(err) }
    })
    busboy.on('finish', () => {
      if (!settled && !fileFound) { settled = true; reject(new Error('No file field in upload')) }
    })

    req.pipe(busboy)
  })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const buffer = await parseMultipartFile(req)

    const { text, totalPages } = await extractText(new Uint8Array(buffer), { mergePages: false })
    const mergedText = text.join('\n\n--- Page Break ---\n\n')

    if (mergedText.trim().length < 200) {
      return res.status(400).json({
        error: 'PDF appears to be scanned or image-based. Please upload a text-based PDF.',
      })
    }

    if (mergedText.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({
        error: 'PDF is too large to process. Maximum ~100 pages supported.',
      })
    }

    const response = await client.messages.parse(
      {
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 8192,
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildExtractionPrompt(mergedText) }],
        output_config: { format: zodOutputFormat(ExtractResultSchema) },
      },
      { timeout: 55_000 },
    )

    const parsed = response.parsed_output
    if (!parsed) {
      return res.status(502).json({ error: 'LLM returned no parseable output' })
    }

    const requirements = parsed.requirements.map((r) => ({
      ...r,
      category: 'structured' as const,
    }))

    return res.status(200).json({ requirements, totalPages })
  } catch (err) {
    if (err instanceof Error && err.message === 'No file field in upload') {
      return res.status(400).json({ error: 'No PDF file provided' })
    }
    if (err instanceof Error && err.message === 'Only PDF files are accepted') {
      return res.status(400).json({ error: 'Only PDF files are accepted' })
    }
    if (err instanceof Error && err.message === 'File too large') {
      return res.status(413).json({ error: 'PDF exceeds 10MB size limit' })
    }
    if (err instanceof Anthropic.APIError) {
      const status = err.status === 429 ? 429 : 502
      return res.status(status).json({
        error:
          status === 429
            ? 'Rate limited by AI service. Please try again in a moment.'
            : 'AI service error during requirement extraction',
      })
    }
    console.error('Extract error:', err instanceof Error ? err.message : 'Unknown error')
    return res.status(500).json({ error: 'Internal server error during extraction' })
  }
}
