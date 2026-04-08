// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const { mockParse } = vi.hoisted(() => ({ mockParse: vi.fn() }))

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

import handler from '../extract'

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

function createMockReq(overrides: Partial<VercelRequest> = {}) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: {
      pages: ['Page 1 text here with enough content to be meaningful.'],
      pageOffset: 0,
      totalPages: 1,
    },
    ...overrides,
  } as unknown as VercelRequest
}

describe('api/extract', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects non-POST methods', async () => {
    const req = createMockReq({ method: 'GET' })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res.body).toEqual({ error: 'Method not allowed' })
  })

  it('rejects invalid request body', async () => {
    const req = createMockReq({ body: { pages: 'not-array' } })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(400)
    expect((res.body as { error: string }).error).toContain('Invalid request')
  })

  it('rejects empty pages array', async () => {
    const req = createMockReq({ body: { pages: [], pageOffset: 0, totalPages: 0 } })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(400)
  })

  it('returns requirements on successful extraction', async () => {
    mockParse.mockResolvedValue({
      parsed_output: {
        requirements: [
          { number: 1, text: 'Test requirement', referenceSection: 'APL 25-008, page 1' },
        ],
      },
    })

    const req = createMockReq()
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(200)
    const body = res.body as { requirements: Array<{ category: string }>; totalPages: number }
    expect(body.requirements).toHaveLength(1)
    expect(body.requirements[0]!.category).toBe('structured')
    expect(body.totalPages).toBe(1)
  })

  it('returns 502 when parsed_output is null', async () => {
    mockParse.mockResolvedValue({ parsed_output: null })

    const req = createMockReq()
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(502)
    expect((res.body as { error: string }).error).toContain('parseable')
  })
})
