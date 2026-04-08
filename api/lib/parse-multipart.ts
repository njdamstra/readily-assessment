import type { VercelRequest } from '@vercel/node'
import Busboy from 'busboy'

export const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

export async function getRawBody(req: VercelRequest): Promise<Buffer> {
  // If Vercel's bodyParser already captured the body
  if (req.body) {
    if (Buffer.isBuffer(req.body)) {
      return req.body
    }
    if (typeof req.body === 'string') {
      return Buffer.from(req.body, 'binary')
    }
  }

  // Fallback: read from stream
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

export function parseMultipartBuffer(rawBody: Buffer, contentType: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let settled = false
    const busboy = Busboy({
      headers: { 'content-type': contentType },
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    })
    const chunks: Buffer[] = []
    let fileFound = false

    busboy.on('file', (fieldname, stream, info) => {
      if (fieldname !== 'file') {
        stream.resume()
        return
      }
      if (info.mimeType !== 'application/pdf') {
        stream.resume()
        if (!settled) { settled = true; reject(new Error('Only PDF files are accepted')) }
        return
      }
      fileFound = true
      stream.on('data', (chunk: Buffer) => chunks.push(chunk))
      stream.on('limit', () => {
        if (!settled) { settled = true; reject(new Error('File too large')) }
      })
      stream.on('end', () => {
        if (!settled) { settled = true; resolve(Buffer.concat(chunks)) }
      })
      stream.on('error', (err) => {
        if (!settled) { settled = true; reject(err) }
      })
    })

    busboy.on('error', (err: Error) => {
      if (!settled) { settled = true; reject(err) }
    })
    busboy.on('finish', () => {
      if (!settled && !fileFound) { settled = true; reject(new Error('No file field in upload')) }
    })

    busboy.end(rawBody)
  })
}
