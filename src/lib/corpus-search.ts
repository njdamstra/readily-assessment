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
      searchOptions: {
        fuzzy: 0.2,
        prefix: false,
      },
    })
  }
  return searchIndex
}

/** Strip regulatory boilerplate to improve TF-IDF signal */
function stripBoilerplate(query: string): string {
  return query
    .replace(/^does the p&p (state|address|describe|include|require) that\s*/i, '')
    .replace(/\b(shall|must|should|is required to|are required to)\b/gi, '')
    .replace(/\b(the|a|an|of|in|to|for|and|or|by|with|under|upon|its|their|this|that|these|those|such|any|all|each|every)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function searchCorpus(query: string, topN = 8): CorpusMatch[] {
  const index = getSearchIndex()
  const cleaned = stripBoilerplate(query)

  const results = index.search(cleaned).slice(0, topN).map((result) => ({
    docId: result.docId,
    title: result.title,
    page: result.page,
    category: result.category,
    text: result.text,
    score: result.score,
  }))

  return results
}
