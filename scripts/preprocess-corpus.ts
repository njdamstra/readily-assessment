import MiniSearch from 'minisearch'
import { extractText } from 'unpdf'
import { readFileSync, writeFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const miniSearch = new MiniSearch({
  fields: ['text', 'title'],
  storeFields: ['docId', 'title', 'page', 'category', 'text'],
  idField: 'id',
  searchOptions: {
    boost: { title: 2 },
    fuzzy: 0.2,
    prefix: true,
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
let id = 0
const corpusDir = './ENG #3/Public Policies'

for (const category of readdirSync(corpusDir)) {
  const categoryDir = join(corpusDir, category)
  if (!statSync(categoryDir).isDirectory()) continue

  for (const file of readdirSync(categoryDir).filter((f) => f.endsWith('.pdf'))) {
    const pdfBuffer = readFileSync(join(categoryDir, file))
    const { text } = await extractText(pdfBuffer, { mergePages: false })

    // Extract policy ID and title from filename
    const docId = file.match(/^([A-Z]+\.\d+[a-z]?)/)?.[1] || file

    for (let pageIdx = 0; pageIdx < text.length; pageIdx++) {
      if (text[pageIdx]!.trim().length < 50) continue // Skip near-empty pages
      documents.push({
        id: id++,
        docId,
        title: docId,
        page: pageIdx + 1,
        category,
        text: text[pageIdx]!,
      })
    }
  }
}

miniSearch.addAll(documents)
writeFileSync('./data/corpus-index.json', JSON.stringify(miniSearch))
console.log(`Indexed ${documents.length} pages from ${id} documents`)
