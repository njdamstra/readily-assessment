import { z } from 'zod'

// --- Extract endpoint schemas ---

export const RequirementSchema = z.object({
  number: z.number(),
  text: z.string(),
  referenceSection: z.string().nullable(),
})

export const ExtractResultSchema = z.object({
  requirements: z.array(RequirementSchema),
})

// --- Match endpoint schemas ---

export const EvidenceSchema = z.object({
  policyId: z.string(),
  policyTitle: z.string(),
  pageNumber: z.number(),
  quotedExcerpt: z.string(),
  relevanceExplanation: z.string(),
})

export const AuditResultSchema = z.object({
  status: z.enum(['met', 'not_met', 'needs_review']),
  confidence: z.number().min(0).max(1),
  evidence: EvidenceSchema.nullable(),
  alternateEvidence: z.array(EvidenceSchema),
  auditorNotes: z.string(),
})

export const BatchResultSchema = z.object({
  results: z.array(AuditResultSchema),
})
