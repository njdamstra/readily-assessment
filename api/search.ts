import type { VercelRequest, VercelResponse } from '@vercel/node'
import { searchCorpus } from './lib/corpus-search.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { query, topN } = req.body ?? {}

    if (typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'query must be a non-empty string' })
    }

    const limit = typeof topN === 'number' && topN > 0 && topN <= 20 ? topN : 10
    const results = searchCorpus(query, limit)

    return res.status(200).json({ results })
  } catch (err) {
    console.error('Search error:', err instanceof Error ? err.message : String(err))
    return res.status(500).json({ error: 'Internal server error during search' })
  }
}
