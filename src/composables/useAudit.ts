import { shallowRef, computed, readonly } from 'vue'
import type { Requirement, AuditResult, AuditSummary, AuditPhase, ExtractionProgress, AuditWarning, Evidence } from '@/types/audit'

const EXTRACT_PAGES_PER_CHUNK = 4
const EXTRACT_OVERLAP = 1
const EXTRACT_MAX_CONCURRENT = 3
const MATCH_BATCH_SIZE = 4
const MATCH_MAX_CONCURRENT = 3

interface PageChunk {
  pages: string[]
  pageOffset: number
  pageNumbers: number[]
}

function buildPageChunks(pages: string[], chunkSize: number, overlap: number): PageChunk[] {
  const stride = chunkSize - overlap
  const chunks: PageChunk[] = []
  for (let i = 0; i < pages.length; i += stride) {
    const end = Math.min(i + chunkSize, pages.length)
    chunks.push({
      pages: pages.slice(i, end),
      pageOffset: i,
      pageNumbers: Array.from({ length: end - i }, (_, k) => i + k + 1),
    })
    if (end >= pages.length) break
  }
  return chunks
}

async function extractChunkWithRetry(
  chunk: PageChunk,
  totalPages: number,
  retries = 1,
): Promise<Requirement[]> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pages: chunk.pages,
          pageOffset: chunk.pageOffset,
          totalPages,
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || `Extract failed (${res.status})`)
      }
      const { requirements } = await res.json()
      return requirements
    } catch (e) {
      if (attempt < retries) continue
      throw e
    }
  }
  return []
}

function deduplicateRequirements(chunkResults: Requirement[][]): Requirement[] {
  const flat = chunkResults.flat()
  if (flat.length === 0) return []

  // Check for duplicate requirement numbers across chunks
  const numberCounts = new Map<number, number>()
  for (const req of flat) {
    numberCounts.set(req.number, (numberCounts.get(req.number) ?? 0) + 1)
  }
  const hasDuplicates = [...numberCounts.values()].some((c) => c > 1)

  if (hasDuplicates) {
    // STRUCTURED MODE: Group by number, keep longest text per number
    const byNumber = new Map<number, Requirement>()
    for (const req of flat) {
      const existing = byNumber.get(req.number)
      if (!existing || req.text.length > existing.text.length) {
        byNumber.set(req.number, req)
      }
    }
    return [...byNumber.values()].sort((a, b) => a.number - b.number)
  }

  // NARRATIVE MODE: Dedup by normalized text prefix (first 120 chars)
  const seen = new Map<string, Requirement>()
  for (const req of flat) {
    const key = req.text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120)
    const existing = seen.get(key)
    if (!existing || req.text.length > existing.text.length) {
      seen.set(key, req)
    }
  }
  return [...seen.values()].map((req, i) => ({ ...req, number: i + 1 }))
}

function formatPageRange(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b)
  if (sorted.length === 0) return ''
  const ranges: string[] = []
  let start = sorted[0]!,
    end = sorted[0]!
  for (let i = 1; i < sorted.length; i++) {
    const val = sorted[i]!
    if (val === end + 1) {
      end = val
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`)
      start = end = val
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`)
  return ranges.join(', ')
}

export function useAudit() {
  const requirements = shallowRef<Requirement[]>([])
  const results = shallowRef<AuditResult[]>([])
  const error = shallowRef<string | null>(null)
  const phase = shallowRef<AuditPhase>('idle')
  const extractionProgress = shallowRef<ExtractionProgress>({ pagesProcessed: 0, totalPages: 0 })
  const warnings = shallowRef<AuditWarning[]>([])
  const retryingRequirements = shallowRef<Set<number>>(new Set())

  const isProcessing = computed(
    () => phase.value !== 'idle' && phase.value !== 'done',
  )

  const progress = computed(() => ({
    completed: results.value.length,
    total: requirements.value.length,
  }))

  const summary = computed<AuditSummary | null>(() => {
    if (results.value.length === 0) return null
    const met = results.value.filter((r) => r.status === 'met').length
    const notMet = results.value.filter((r) => r.status === 'not_met').length
    const needsReview = results.value.filter((r) => r.status === 'needs_review').length
    return {
      documentTitle: '',
      totalRequirements: requirements.value.length,
      met,
      notMet,
      needsReview,
      overallComplianceRate:
        requirements.value.length > 0
          ? Math.round((met / requirements.value.length) * 100)
          : 0,
      processedAt: new Date().toISOString(),
    }
  })

  async function runAudit(file: File) {
    phase.value = 'parsing'
    error.value = null
    requirements.value = []
    results.value = []
    warnings.value = []
    extractionProgress.value = { pagesProcessed: 0, totalPages: 0 }

    try {
      // === Phase 1: Parse PDF ===
      const formData = new FormData()
      formData.append('file', file)
      const parseRes = await fetch('/api/parse-pdf', { method: 'POST', body: formData })
      if (!parseRes.ok) {
        const body = await parseRes.json().catch(() => null)
        throw new Error(body?.error || 'Failed to parse PDF')
      }
      const { pages, totalPages } = (await parseRes.json()) as {
        pages: string[]
        totalPages: number
      }

      // === Phase 2: Batch Extract ===
      phase.value = 'extracting'
      extractionProgress.value = { pagesProcessed: 0, totalPages }

      const pageChunks = buildPageChunks(pages, EXTRACT_PAGES_PER_CHUNK, EXTRACT_OVERLAP)
      const allChunkReqs: Requirement[][] = []
      const skippedPages: number[] = []

      for (let i = 0; i < pageChunks.length; i += EXTRACT_MAX_CONCURRENT) {
        const concurrent = pageChunks.slice(i, i + EXTRACT_MAX_CONCURRENT)
        const chunkReqs: Requirement[][] = []
        const promises = concurrent.map((chunk) =>
          extractChunkWithRetry(chunk, totalPages)
            .then((reqs) => {
              chunkReqs.push(reqs)
            })
            .catch(() => {
              skippedPages.push(...chunk.pageNumbers)
            }),
        )
        await Promise.all(promises)
        allChunkReqs.push(...chunkReqs)

        // Update progress after each concurrent wave
        const pagesProcessed = Math.min(
          (i + concurrent.length) * (EXTRACT_PAGES_PER_CHUNK - EXTRACT_OVERLAP) + EXTRACT_OVERLAP,
          totalPages,
        )
        extractionProgress.value = { pagesProcessed, totalPages }
      }

      requirements.value = deduplicateRequirements(allChunkReqs)

      if (skippedPages.length > 0) {
        warnings.value = [
          {
            message: `Pages ${formatPageRange(skippedPages)} could not be processed. Some requirements may be missing.`,
            skippedPages,
          },
        ]
      }

      if (requirements.value.length === 0) {
        throw new Error('No requirements could be extracted from this document.')
      }

      // === Phase 3: Batch Match ===
      phase.value = 'matching'

      const batches: Requirement[][] = []
      for (let i = 0; i < requirements.value.length; i += MATCH_BATCH_SIZE) {
        batches.push(requirements.value.slice(i, i + MATCH_BATCH_SIZE))
      }

      for (let i = 0; i < batches.length; i += MATCH_MAX_CONCURRENT) {
        const chunk = batches.slice(i, i + MATCH_MAX_CONCURRENT)
        const chunkResults: AuditResult[] = []
        const promises = chunk.map((batch) =>
          fetch('/api/match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requirements: batch }),
          })
            .then((res) => res.json())
            .then((data) => {
              chunkResults.push(...data.results)
            })
            .catch((err) => {
              const failedResults: AuditResult[] = batch.map((req) => ({
                requirement: req,
                status: 'needs_review' as const,
                confidence: 0,
                evidence: null,
                alternateEvidence: [],
                auditorNotes: `Automated analysis failed: ${err.message}. Manual review required.`,
              }))
              chunkResults.push(...failedResults)
            }),
        )
        await Promise.all(promises)
        results.value = [...results.value, ...chunkResults]
      }

      phase.value = 'done'
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Unknown error'
      phase.value = 'idle'
    }
  }

  async function retryRequirement(reqNumber: number) {
    if (retryingRequirements.value.has(reqNumber)) return
    if (phase.value !== 'done') return

    const target = results.value.find((r) => r.requirement.number === reqNumber)
    if (!target) return

    retryingRequirements.value = new Set([...retryingRequirements.value, reqNumber])

    try {
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requirements: [target.requirement] }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || `Retry failed (${res.status})`)
      }

      const data = await res.json()
      if (!data.results?.[0]) {
        throw new Error('Empty response from match API')
      }
      const newResult: AuditResult = { ...data.results[0], requirement: target.requirement }

      results.value = results.value.map((r) =>
        r.requirement.number === reqNumber ? newResult : r,
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unknown error'
      results.value = results.value.map((r) =>
        r.requirement.number === reqNumber
          ? { ...r, auditorNotes: `Retry failed: ${msg}. ${r.auditorNotes}` }
          : r,
      )
    } finally {
      const next = new Set(retryingRequirements.value)
      next.delete(reqNumber)
      retryingRequirements.value = next
    }
  }

  function updateStatus(reqNumber: number, newStatus: AuditResult['status']) {
    results.value = results.value.map((r) =>
      r.requirement.number === reqNumber ? { ...r, status: newStatus } : r,
    )
  }

  function updateEvidence(reqNumber: number, evidence: Evidence) {
    results.value = results.value.map((r) => {
      if (r.requirement.number !== reqNumber) return r
      const prevAlternates = r.evidence
        ? [r.evidence, ...r.alternateEvidence]
        : [...r.alternateEvidence]
      const deduped = prevAlternates.filter(
        (alt) => !(alt.policyId === evidence.policyId && alt.pageNumber === evidence.pageNumber),
      )
      return { ...r, evidence, alternateEvidence: deduped }
    })
  }

  function addRequirement(text: string, referenceSection: string | null) {
    if (phase.value !== 'done') return

    const maxNumber = requirements.value.reduce((max, r) => Math.max(max, r.number), 0)
    const newNumber = maxNumber + 1

    const newReq: Requirement = {
      number: newNumber,
      text,
      referenceSection,
      category: 'structured',
    }

    const placeholderResult: AuditResult = {
      requirement: newReq,
      status: 'needs_review',
      confidence: 0,
      evidence: null,
      alternateEvidence: [],
      auditorNotes: 'Manually added — use retry to match against policy corpus.',
    }

    requirements.value = [...requirements.value, newReq]
    results.value = [...results.value, placeholderResult]
  }

  function editRequirement(reqNumber: number, text: string, referenceSection: string | null) {
    if (phase.value !== 'done') return
    if (retryingRequirements.value.has(reqNumber)) return

    const updatedReq = { text, referenceSection }

    requirements.value = requirements.value.map((r) =>
      r.number === reqNumber ? { ...r, ...updatedReq } : r,
    )

    results.value = results.value.map((r) => {
      if (r.requirement.number !== reqNumber) return r
      return {
        ...r,
        requirement: { ...r.requirement, ...updatedReq },
        auditorNotes: r.auditorNotes
          ? `Requirement edited — consider re-analyzing. ${r.auditorNotes}`
          : 'Requirement edited — consider re-analyzing.',
      }
    })
  }

  function deleteRequirement(reqNumber: number) {
    if (phase.value !== 'done') return
    if (retryingRequirements.value.has(reqNumber)) return

    requirements.value = requirements.value.filter((r) => r.number !== reqNumber)
    results.value = results.value.filter((r) => r.requirement.number !== reqNumber)
  }

  function updateExplanation(reqNumber: number, explanation: string) {
    results.value = results.value.map((r) => {
      if (r.requirement.number !== reqNumber || !r.evidence) return r
      return {
        ...r,
        evidence: { ...r.evidence, relevanceExplanation: explanation },
      }
    })
  }

  return {
    requirements: readonly(requirements),
    results: readonly(results),
    isProcessing: readonly(isProcessing),
    error: readonly(error),
    phase: readonly(phase),
    extractionProgress: readonly(extractionProgress),
    warnings: readonly(warnings),
    retryingRequirements: readonly(retryingRequirements),
    progress,
    summary,
    runAudit,
    retryRequirement,
    updateStatus,
    updateEvidence,
    addRequirement,
    editRequirement,
    deleteRequirement,
    updateExplanation,
  }
}
