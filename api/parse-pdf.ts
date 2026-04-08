import type { VercelRequest, VercelResponse } from '@vercel/node'
import { extractText } from 'unpdf'
import { getRawBody, parseMultipartBuffer } from './lib/parse-multipart.js'

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const contentType = req.headers['content-type']
    if (!contentType?.includes('multipart/form-data')) {
      return res.status(400).json({ error: 'Expected multipart/form-data' })
    }

    const rawBody = await getRawBody(req)
    const buffer = await parseMultipartBuffer(rawBody, contentType)

    const { text, totalPages } = await extractText(new Uint8Array(buffer), { mergePages: false })

    if (text.join('').trim().length < 200) {
      return res.status(400).json({
        error: 'PDF appears to be scanned or image-based. Please upload a text-based PDF.',
      })
    }

    return res.status(200).json({ pages: text, totalPages })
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
    console.error('parse-pdf error:', err instanceof Error ? err.message : String(err))
    return res.status(500).json({ error: 'Failed to parse PDF' })
  }
}
