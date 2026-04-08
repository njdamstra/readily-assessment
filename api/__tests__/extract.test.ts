// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'

const { mockParse } = vi.hoisted(() => ({ mockParse: vi.fn() }))

// Mock unpdf
vi.mock('unpdf', () => ({
  extractText: vi.fn(),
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

// Mock busboy
vi.mock('busboy', () => ({
  default: vi.fn(),
}))

import handler, { config } from '../extract'
import { extractText } from 'unpdf'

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
    headers: { 'content-type': 'multipart/form-data; boundary=----test' },
    pipe: vi.fn(),
    ...overrides,
  } as unknown as VercelRequest
}

function mockBusboyForFile(fileData: Buffer) {
  return async () => {
    const { default: Busboy } = await import('busboy')
    vi.mocked(Busboy).mockImplementation((() => {
      const obj = {
        on(event: string, cb: Function) {
          if (event === 'file') {
            const stream = {
              on(evt: string, streamCb: Function) {
                if (evt === 'data') streamCb(fileData)
                if (evt === 'end') streamCb()
                return stream
              },
              resume() {},
            }
            setTimeout(() => cb('file', stream, { mimeType: 'application/pdf' }), 0)
          }
          return obj
        },
      }
      return obj
    }) as unknown as typeof Busboy)
  }
}

describe('api/extract', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('exports bodyParser: false config', () => {
    expect(config).toEqual({ api: { bodyParser: false } })
  })

  it('rejects non-POST methods', async () => {
    const req = createMockReq({ method: 'GET' })
    const res = createMockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(405)
    expect(res.body).toEqual({ error: 'Method not allowed' })
  })

  it('rejects scanned PDFs with short text', async () => {
    const setup = mockBusboyForFile(Buffer.from('tiny'))
    await setup()

    vi.mocked(extractText).mockResolvedValue({
      text: ['short'],
      totalPages: 1,
    } as never)

    const req = createMockReq()
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(400)
    expect((res.body as { error: string }).error).toContain('scanned')
  })

  it('returns requirements on successful extraction', async () => {
    const setup = mockBusboyForFile(Buffer.from('x'.repeat(300)))
    await setup()

    vi.mocked(extractText).mockResolvedValue({
      text: ['x'.repeat(300)],
      totalPages: 14,
    } as never)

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
    expect(body.totalPages).toBe(14)
  })

  it('returns 502 when parsed_output is null', async () => {
    const setup = mockBusboyForFile(Buffer.from('x'.repeat(300)))
    await setup()

    vi.mocked(extractText).mockResolvedValue({
      text: ['x'.repeat(300)],
      totalPages: 5,
    } as never)

    mockParse.mockResolvedValue({ parsed_output: null })

    const req = createMockReq()
    const res = createMockRes()
    await handler(req, res)

    expect(res.statusCode).toBe(502)
    expect((res.body as { error: string }).error).toContain('parseable')
  })
})
