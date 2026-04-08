import type { AuditResult } from '@/types/audit'

export function escapeCsvField(value: string | number | null | undefined): string {
  let str = value == null ? '' : String(value)
  // Prevent CSV formula injection (OWASP CWE-1236): prefix dangerous first chars
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r') || str.includes("'")) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatStatus(status: 'met' | 'not_met' | 'needs_review'): string {
  const map = { met: 'Met', not_met: 'Not Met', needs_review: 'Needs Review' } as const
  return map[status]
}

export function sanitizeFilename(name: string): string {
  let safe = name
    .replace(/[\x00-\x1f\x7f\u202e]/g, '')
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 100)
  if (!safe || /^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/i.test(safe)) {
    safe = 'audit'
  }
  return safe
}

export function serializeAuditCsv(results: readonly AuditResult[], documentTitle: string): string {
  const sorted = [...results].sort((a, b) => a.requirement.number - b.requirement.number)

  const met = sorted.filter((r) => r.status === 'met').length
  const notMet = sorted.filter((r) => r.status === 'not_met').length
  const needsReview = sorted.filter((r) => r.status === 'needs_review').length
  const total = sorted.length
  const rate = total > 0 ? Math.round((met / total) * 100) : 0
  const date = new Date().toISOString().slice(0, 10)

  const row = (fields: (string | number | null | undefined)[]) =>
    fields.map(escapeCsvField).join(',')

  const rows: string[] = [
    row(['Document', documentTitle]),
    row(['Export Date', date, 'Met', met, 'Not Met', notMet, 'Needs Review', needsReview, 'Total', total, 'Compliance Rate', `${rate}%`]),
    '',
    row([
      'Requirement #', 'Requirement Text', 'Reference Section', 'Status',
      'Confidence (%)', 'Policy ID', 'Policy Title', 'Page Number',
      'Quoted Excerpt', 'Relevance Explanation', 'Alternate Evidence Count', 'Auditor Notes',
    ]),
    ...sorted.map((r) =>
      row([
        r.requirement.number,
        r.requirement.text,
        r.requirement.referenceSection ?? '',
        formatStatus(r.status),
        Math.round(r.confidence * 100),
        r.evidence?.policyId ?? '',
        r.evidence?.policyTitle ?? '',
        r.evidence?.pageNumber ?? '',
        r.evidence?.quotedExcerpt ?? '',
        r.evidence?.relevanceExplanation ?? '',
        r.alternateEvidence.length,
        r.auditorNotes,
      ]),
    ),
  ]

  return rows.join('\r\n')
}

export function downloadCsv(csvContent: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
