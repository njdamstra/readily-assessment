import MiniSearch from 'minisearch'
import { readFileSync } from 'fs'
import { join } from 'path'

export interface CorpusMatch {
  docId: string
  title: string
  page: number
  category: string
  text: string
  score: number
}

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
  return index.search(query).slice(0, topN).map((result) => ({
    docId: result.docId,
    title: result.title,
    page: result.page,
    category: result.category,
    text: result.text,
    score: result.score,
  }))
}
