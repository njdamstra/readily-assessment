export interface Requirement {
  number: number
  text: string
  referenceSection: string | null
  category: 'structured' | 'narrative'
}

export interface Evidence {
  policyId: string
  policyTitle: string
  pageNumber: number
  totalPages: number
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
