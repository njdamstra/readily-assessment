import MiniSearch from 'minisearch'
import { extractText } from 'unpdf'
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'fs'
import { join } from 'path'

const miniSearch = new MiniSearch({
  fields: ['text', 'title'],
  storeFields: ['docId', 'title', 'page', 'category', 'text'],
  idField: 'id',
  searchOptions: {
    fuzzy: 0.2,
    prefix: false,
  },
})

const documents: {
  id: number
  docId: string
  title: string
  page: number
  category: string
  text: string
}[] = []
let pageId = 0
let docCount = 0
const failedFiles: string[] = []
const corpusDir = './ENG #3/Public Policies'

for (const category of readdirSync(corpusDir)) {
  const categoryDir = join(corpusDir, category)
  if (!statSync(categoryDir).isDirectory()) continue

  for (const file of readdirSync(categoryDir).filter((f) => f.endsWith('.pdf'))) {
    try {
      const pdfBuffer = new Uint8Array(readFileSync(join(categoryDir, file)))
      const { text } = await extractText(pdfBuffer, { mergePages: false })

      // Extract policy ID and title from filename
      const docId = file.match(/^([A-Z]+\.\d+[a-z]?)/)?.[1] || file
      docCount++

      for (let pageIdx = 0; pageIdx < text.length; pageIdx++) {
        if (text[pageIdx]!.trim().length < 50) continue // Skip near-empty pages
        documents.push({
          id: pageId++,
          docId,
          title: docId,
          page: pageIdx + 1,
          category,
          text: text[pageIdx]!,
        })
      }
    } catch (err) {
      console.error(`FAILED to parse ${category}/${file}: ${(err as Error).message}`)
      failedFiles.push(`${category}/${file}`)
    }
  }
}

miniSearch.addAll(documents)
mkdirSync('./data', { recursive: true })
writeFileSync('./data/corpus-index.json', JSON.stringify(miniSearch))
console.log(`Indexed ${documents.length} pages from ${docCount} documents`)
if (failedFiles.length > 0) {
  console.error(`\nFAILED FILES (${failedFiles.length}):`)
  failedFiles.forEach((f) => console.error(`  - ${f}`))
}
