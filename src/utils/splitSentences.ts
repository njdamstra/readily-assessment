const ABBREVS = [
  'Dr', 'Mr', 'Mrs', 'Ms', 'Jr', 'Sr', 'Prof',
  'Inc', 'Corp', 'Ltd', 'Co', 'Gov', 'Dept',
  'vs', 'etc', 'approx', 'est',
  'Jan', 'Feb', 'Mar', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  'No', 'Vol', 'Rev', 'Ed', 'Sec', 'Art', 'Supp',
  'e\\.g', 'i\\.e', 'a\\.k\\.a', 'U\\.S', 'U\\.K',
]

const SENTINEL = '\uE000'
const ABBR_PATTERN = new RegExp(`\\b(${ABBREVS.join('|')})\\.`, 'g')

export function splitSentences(text: string): string[] {
  if (!text?.trim()) return []

  let processed = text
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()

  // Protect abbreviation periods
  processed = processed.replace(ABBR_PATTERN, `$1${SENTINEL}`)

  // Protect decimal numbers (e.g. 3.14, Section 4.2) but not numbered lists (1. First item)
  processed = processed.replace(/(\d)\.(\d)/g, `$1${SENTINEL}$2`)

  // Split on sentence-ending punctuation followed by space + uppercase or quote/paren + uppercase
  const parts = processed.split(/(?<=[.!?])\s+(?=["'\u201C\u2018(]?[A-Z])/)

  return parts
    .map(s => s.replace(new RegExp(SENTINEL, 'g'), '.').trim())
    .filter(s => s.length > 0)
}

export function assembleQuote(sentences: string[], selected: boolean[]): string {
  const indices: number[] = []
  for (let i = 0; i < selected.length; i++) {
    if (selected[i]) indices.push(i)
  }

  if (indices.length === 0) return ''

  let prev = indices[0]!
  const parts: string[] = [sentences[prev]!]

  for (let i = 1; i < indices.length; i++) {
    const curr = indices[i]!
    if (curr !== prev + 1) {
      parts.push('[...]')
    }
    parts.push(sentences[curr]!)
    prev = curr
  }

  return parts.join(' ')
}
