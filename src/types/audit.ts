export interface Requirement {
  number: number
  text: string
  referenceSection: string | null
  category: 'structured'
}

export interface Evidence {
  policyId: string
  policyTitle: string
  pageNumber: number
  quotedExcerpt: string
  relevanceExplanation: string
}

export interface AuditResult {
  requirement: Requirement
  status: 'met' | 'not_met' | 'needs_review'
  confidence: number
  evidence: Evidence | null
  alternateEvidence: Evidence[]
  auditorNotes: string
}

export interface AuditSummary {
  documentTitle: string
  totalRequirements: number
  met: number
  notMet: number
  needsReview: number
  overallComplianceRate: number
  processedAt: string
}

export type AuditPhase = 'idle' | 'parsing' | 'extracting' | 'matching' | 'done'

export interface ExtractionProgress {
  pagesProcessed: number
  totalPages: number
}

export interface AuditWarning {
  message: string
  skippedPages: number[]
}

export interface CorpusSearchResult {
  docId: string
  title: string
  page: number
  category: string
  text: string
  score: number
}
