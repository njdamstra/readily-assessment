// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const { mockParse } = vi.hoisted(() => ({ mockParse: vi.fn() }))

// Mock corpus-search
vi.mock('../../src/lib/corpus-search', () => ({
  searchCorpus: vi.fn(),
}))

// Mock Anthropic SDK — must use function (not arrow) for `new`
vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  }

  function MockAnthropic() {
    return { messages: { parse: mockParse } }
  }
  MockAnthropic.APIError = APIError

  return { default: MockAnthropic, APIError }
})

import handler from '../match'
import { searchCorpus } from '../../src/lib/corpus-search'

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      res.statusCode = code
      return res
    },
    json(data: unknown) {
      res.body = data
      return res
    },
  }
  return res as unknown as VercelResponse & { statusCode: number; body: unknown }
}

function createMockReq(body: unknown = {}, method = 'POST') {
  return { method, body } as unknown as VercelRequest
}

const validRequirement = {
  number: 1,
  text: 'Does the P&P state that MCPs are required to provide hospice services',
  referenceSection: 'APL 25-008, page 1',
  category: 'structured',
}

describe('api/match', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects non-POST methods', async () => {
    const req = createMockReq({}, 'GET')
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(405)
  })

  it('rejects empty requirements array', async () => {
    const req = createMockReq({ requirements: [] })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(400)
    expect((res.body as { error: string }).error).toContain('1-8')
  })

  it('rejects more than 8 requirements', async () => {
    const reqs = Array.from({ length: 9 }, (_, i) => ({ ...validRequirement, number: i + 1 }))
    const req = createMockReq({ requirements: reqs })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(400)
  })

  it('rejects non-array requirements', async () => {
    const req = createMockReq({ requirements: 'not an array' })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(400)
  })

  it('returns all not_met when corpus has zero matches', async () => {
    vi.mocked(searchCorpus).mockReturnValue([])

    const req = createMockReq({ requirements: [validRequirement] })
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    const body = res.body as { results: Array<{ status: string; requirement: typeof validRequirement }> }
    expect(body.results).toHaveLength(1)
    expect(body.results[0]!.status).toBe('not_met')
    expect(body.results[0]!.requirement).toEqual(validRequirement)
    // Should NOT call Anthropic when no corpus matches
    expect(mockParse).not.toHaveBeenCalled()
  })

  it('deduplicates corpus pages keeping highest score', async () => {
    vi.mocked(searchCorpus).mockReturnValue([
      { docId: 'AA.1000', title: 'AA.1000', page: 1, category: 'AA', text: 'Page text', score: 10 },
      { docId: 'AA.1000', title: 'AA.1000', page: 1, category: 'AA', text: 'Page text', score: 15 },
      { docId: 'BB.2000', title: 'BB.2000', page: 3, category: 'BB', text: 'Other text', score: 8 },
    ])

    mockParse.mockResolvedValue({
      parsed_output: {
        results: [{
          status: 'met',
          confidence: 0.9,
          evidence: { policyId: 'AA.1000', policyTitle: 'AA.1000', pageNumber: 1, quotedExcerpt: 'quote', relevanceExplanation: 'matches' },
          alternateEvidence: [],
          auditorNotes: 'Good match.',
        }],
      },
    })

    const req = createMockReq({ requirements: [validRequirement] })
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    // Verify prompt was built with 2 unique pages (not 3)
    const callArgs = mockParse.mock.calls[0]![0] as { messages: Array<{ content: string }> }
    expect(callArgs.messages[0]!.content).toContain('count="2"')
  })

  it('returns results with requirement zipped back and totalPages=0', async () => {
    vi.mocked(searchCorpus).mockReturnValue([
      { docId: 'AA.1000', title: 'AA.1000', page: 1, category: 'AA', text: 'Policy text here', score: 12 },
    ])

    mockParse.mockResolvedValue({
      parsed_output: {
        results: [{
          status: 'met',
          confidence: 0.95,
          evidence: { policyId: 'AA.1000', policyTitle: 'AA.1000', pageNumber: 1, quotedExcerpt: 'Policy text', relevanceExplanation: 'Direct match' },
          alternateEvidence: [],
          auditorNotes: 'Strong match.',
        }],
      },
    })

    const req = createMockReq({ requirements: [validRequirement] })
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    const body = res.body as {
      results: Array<{
        requirement: typeof validRequirement
        status: string
        evidence: { totalPages: number } | null
      }>
    }
    expect(body.results[0]!.requirement).toEqual(validRequirement)
    expect(body.results[0]!.status).toBe('met')
    expect(body.results[0]!.evidence!.totalPages).toBe(0)
  })

  it('returns 502 when parsed_output is null', async () => {
    vi.mocked(searchCorpus).mockReturnValue([
      { docId: 'AA.1000', title: 'AA.1000', page: 1, category: 'AA', text: 'text', score: 5 },
    ])

    mockParse.mockResolvedValue({ parsed_output: null })

    const req = createMockReq({ requirements: [validRequirement] })
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(502)
    expect((res.body as { error: string }).error).toContain('parsed')
  })
})
