import { shallowRef, computed, readonly } from 'vue'
import type { Requirement, AuditResult, AuditSummary } from '@/types/audit'

const BATCH_SIZE = 8
const MAX_CONCURRENT = 3

export function useAudit() {
  const requirements = shallowRef<Requirement[]>([])
  const results = shallowRef<AuditResult[]>([])
  const isProcessing = shallowRef(false)
  const error = shallowRef<string | null>(null)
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
      overallComplianceRate: Math.round((met / requirements.value.length) * 100),
      processedAt: new Date().toISOString(),
    }
  })

  async function runAudit(file: File) {
    isProcessing.value = true
    error.value = null
    results.value = []

    try {
      // Step 1: Extract requirements
      const formData = new FormData()
      formData.append('file', file)
      const extractRes = await fetch('/api/extract', { method: 'POST', body: formData })
      if (!extractRes.ok) throw new Error('Failed to extract requirements')
      const { requirements: reqs } = await extractRes.json()
      requirements.value = reqs

      // Step 2: Batch match with concurrency control
      const batches: Requirement[][] = []
      for (let i = 0; i < reqs.length; i += BATCH_SIZE) {
        batches.push(reqs.slice(i, i + BATCH_SIZE))
      }

      // Process batches with MAX_CONCURRENT limit
      for (let i = 0; i < batches.length; i += MAX_CONCURRENT) {
        const chunk = batches.slice(i, i + MAX_CONCURRENT)
        const promises = chunk.map((batch) =>
          fetch('/api/match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requirements: batch }),
          })
            .then((res) => res.json())
            .then((data) => {
              // Push results progressively
              results.value = [...results.value, ...data.results]
            })
            .catch((err) => {
              // Mark failed batch as needs_review, don't kill the audit
              const failedResults = batch.map((req) => ({
                requirement: req,
                status: 'needs_review' as const,
                confidence: 0,
                evidence: null,
                alternateEvidence: [],
                auditorNotes: `Automated analysis failed: ${err.message}. Manual review required.`,
              }))
              results.value = [...results.value, ...failedResults]
            }),
        )
        await Promise.all(promises)
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Unknown error'
    } finally {
      isProcessing.value = false
    }
  }

  return {
    requirements: readonly(requirements),
    results: readonly(results),
    isProcessing: readonly(isProcessing),
    error: readonly(error),
    progress,
    summary,
    runAudit,
  }
}
