// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  RequirementSchema,
  ExtractResultSchema,
  EvidenceSchema,
  AuditResultSchema,
  BatchResultSchema,
} from '../schemas'

describe('RequirementSchema', () => {
  it('accepts valid requirement', () => {
    const result = RequirementSchema.safeParse({
      number: 1,
      text: 'Does the P&P state that MCPs are required to provide hospice services',
      referenceSection: 'APL 25-008, page 1',
    })
    expect(result.success).toBe(true)
  })

  it('accepts null referenceSection', () => {
    const result = RequirementSchema.safeParse({
      number: 5,
      text: 'Some requirement without a reference',
      referenceSection: null,
    })
    expect(result.success).toBe(true)
  })

  it('rejects missing text', () => {
    const result = RequirementSchema.safeParse({
      number: 1,
      referenceSection: null,
    })
    expect(result.success).toBe(false)
  })

  it('rejects string number', () => {
    const result = RequirementSchema.safeParse({
      number: '1',
      text: 'Some text',
      referenceSection: null,
    })
    expect(result.success).toBe(false)
  })
})

describe('ExtractResultSchema', () => {
  it('accepts valid extraction result', () => {
    const result = ExtractResultSchema.safeParse({
      requirements: [
        { number: 1, text: 'First requirement', referenceSection: 'APL 25-008, page 1' },
        { number: 2, text: 'Second requirement', referenceSection: null },
      ],
    })
    expect(result.success).toBe(true)
  })

  it('accepts empty requirements array', () => {
    const result = ExtractResultSchema.safeParse({ requirements: [] })
    expect(result.success).toBe(true)
  })

  it('rejects missing requirements key', () => {
    const result = ExtractResultSchema.safeParse({ items: [] })
    expect(result.success).toBe(false)
  })
})

describe('EvidenceSchema', () => {
  it('accepts valid evidence', () => {
    const result = EvidenceSchema.safeParse({
      policyId: 'AA.1214',
      policyTitle: 'Hospice Services',
      pageNumber: 3,
      quotedExcerpt: 'CalOptima Health shall provide hospice services...',
      relevanceExplanation: 'This excerpt directly addresses the requirement.',
    })
    expect(result.success).toBe(true)
  })

  it('rejects missing quotedExcerpt', () => {
    const result = EvidenceSchema.safeParse({
      policyId: 'AA.1214',
      policyTitle: 'Hospice Services',
      pageNumber: 3,
      relevanceExplanation: 'Some explanation',
    })
    expect(result.success).toBe(false)
  })
})

describe('AuditResultSchema', () => {
  it('accepts met result with evidence', () => {
    const result = AuditResultSchema.safeParse({
      status: 'met',
      confidence: 0.95,
      evidence: {
        policyId: 'AA.1214',
        policyTitle: 'Hospice Services',
        pageNumber: 3,
        quotedExcerpt: 'Some quote',
        relevanceExplanation: 'Some explanation',
      },
      alternateEvidence: [],
      auditorNotes: 'Strong match found.',
    })
    expect(result.success).toBe(true)
  })

  it('accepts not_met result with null evidence', () => {
    const result = AuditResultSchema.safeParse({
      status: 'not_met',
      confidence: 0.1,
      evidence: null,
      alternateEvidence: [],
      auditorNotes: 'No matching policy found.',
    })
    expect(result.success).toBe(true)
  })

  it('accepts needs_review with alternate evidence', () => {
    const result = AuditResultSchema.safeParse({
      status: 'needs_review',
      confidence: 0.65,
      evidence: null,
      alternateEvidence: [
        {
          policyId: 'BB.2050',
          policyTitle: 'Some Policy',
          pageNumber: 5,
          quotedExcerpt: 'Partial match quote',
          relevanceExplanation: 'Partially relevant',
        },
      ],
      auditorNotes: 'Partial match only.',
    })
    expect(result.success).toBe(true)
  })

  it('rejects invalid status', () => {
    const result = AuditResultSchema.safeParse({
      status: 'passed',
      confidence: 0.9,
      evidence: null,
      alternateEvidence: [],
      auditorNotes: '',
    })
    expect(result.success).toBe(false)
  })

  it('rejects confidence > 1', () => {
    const result = AuditResultSchema.safeParse({
      status: 'met',
      confidence: 1.5,
      evidence: null,
      alternateEvidence: [],
      auditorNotes: '',
    })
    expect(result.success).toBe(false)
  })

  it('rejects confidence < 0', () => {
    const result = AuditResultSchema.safeParse({
      status: 'met',
      confidence: -0.1,
      evidence: null,
      alternateEvidence: [],
      auditorNotes: '',
    })
    expect(result.success).toBe(false)
  })
})

describe('BatchResultSchema', () => {
  it('accepts batch of multiple results', () => {
    const result = BatchResultSchema.safeParse({
      results: [
        {
          status: 'met',
          confidence: 0.95,
          evidence: {
            policyId: 'AA.1214',
            policyTitle: 'Hospice',
            pageNumber: 3,
            quotedExcerpt: 'Quote 1',
            relevanceExplanation: 'Explanation 1',
          },
          alternateEvidence: [],
          auditorNotes: 'Good match.',
        },
        {
          status: 'not_met',
          confidence: 0.0,
          evidence: null,
          alternateEvidence: [],
          auditorNotes: 'No match.',
        },
      ],
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.results).toHaveLength(2)
    }
  })

  it('accepts empty results', () => {
    const result = BatchResultSchema.safeParse({ results: [] })
    expect(result.success).toBe(true)
  })
})
