export type Email = { subject: string; body: string }
export type Keyword = { term: string; weight: number }
export type Prediction = {
  subject: string
  label: 'spam' | 'not_spam'
  spam_probability: number
  keywords: Keyword[]
}
export type Scan = Prediction & { id: string; timestamp: string; source: 'Scanner' | 'Batch' }
export type Model = {
  name: string
  validation_f1: number
  accuracy: number
  precision: number
  recall: number
  f1: number
  confusion_matrix: [[number, number], [number, number]]
}
export type Metrics = {
  dataset: string
  dataset_url: string
  total: number
  train_size: number
  validation_size: number
  test_size: number
  best_model: string
  models: Model[]
}

export const samples: (Email & { name: string })[] = [
  {
    name: 'Prize promotion',
    subject: 'Congratulations! Claim your cash prize now',
    body: 'You have been selected as the winner of our exclusive cash sweepstakes! Claim your free prize today. This special offer expires tonight. Click here to register: https://example.com/claim',
  },
  {
    name: 'Team update',
    subject: 'Notes from this morning’s project sync',
    body: 'Hi Maya, thanks for the update this morning. I will review the draft this afternoon and bring my notes to our planning meeting on Thursday. Let me know if there is anything else you want me to cover. Thanks, Alex',
  },
  {
    name: 'Unsolicited offer',
    subject: 'Limited time offer: earn money from home',
    body: 'Make money fast with this exclusive limited time offer. No experience required. Act now and get a free bonus! To unsubscribe click here: https://example.com/offers',
  },
]

const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(apiBase + '/api/' + path, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new Error('Could not reach the SpamShield API. Check your connection and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail) && detail.length
        ? String(detail[0].msg).replace(/^Value error, /, '')
        : 'The request could not be completed. Try again.'
    throw new Error(message)
  }
  if (data === null) throw new Error('The API returned an unreadable response.')
  return data as T
}

export const percent = (value: number, digits = 1) => (value * 100).toFixed(digits) + '%'
export const formatDate = (value: string) => new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(new Date(value))

export function readHistory(): Scan[] {
  try {
    const value = JSON.parse(localStorage.getItem('spamshield.history') ?? '[]')
    return Array.isArray(value) ? value.filter((item: Scan | null) => item &&
      typeof item.subject === 'string' && typeof item.id === 'string' &&
      (item.label === 'spam' || item.label === 'not_spam') &&
      Number.isFinite(item.spam_probability) && Array.isArray(item.keywords) &&
      Number.isFinite(Date.parse(item.timestamp)) &&
      (item.source === 'Scanner' || item.source === 'Batch')) : []
  } catch {
    return []
  }
}

function download(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob(['\ufeff', contents], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadResults(rows: Prediction[], filename: string) {
  const escape = (value: string) => {
    const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const header = 'subject,classification,spam_probability,influential_keywords'
  const data = rows.map(row => [
    row.subject, row.label === 'spam' ? 'Spam' : 'Not spam',
    row.spam_probability.toFixed(6), row.keywords.map(keyword => keyword.term).join('; '),
  ].map(escape).join(','))
  download(filename, [header, ...data].join('\r\n'))
}

export function downloadSample() {
  const rows = samples.map(({ subject, body }) =>
    [subject, body].map(value => '"' + value.replaceAll('"', '""') + '"').join(','))
  download('spamshield-sample.csv', ['subject,body', ...rows].join('\r\n'))
}
