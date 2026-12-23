export const FLAG_LABEL = 'SpamShield Red Flag'
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const SHIELD = 'http://127.0.0.1:8000/api/'
const FLAG_COLOR = { backgroundColor: '#cc3a21', textColor: '#ffffff' }

export class HttpError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    throw new HttpError(data?.error?.message ?? data?.detail ?? 'The request failed.', response.status)
  }
  return data
}

export function gmailClient(token) {
  const gmail = (path, method = 'GET', body) => request(GMAIL + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  return {
    profile: () => gmail('profile'),
    list: (before, cursor) => {
      const params = new URLSearchParams({
        q: 'before:' + before + ' -in:trash -in:drafts',
        includeSpamTrash: 'true',
        maxResults: '50',
      })
      if (cursor) params.set('pageToken', cursor)
      return gmail('messages?' + params)
    },
    message: id => gmail('messages/' + encodeURIComponent(id) + '?format=full&fields=id,labelIds,snippet,payload'),
    async ensureLabel() {
      const { labels } = await gmail('labels')
      const label = labels.find(item => item.name === FLAG_LABEL && item.type === 'user')
      const appearance = { color: FLAG_COLOR, labelListVisibility: 'labelShow', messageListVisibility: 'show' }
      if (label) {
        if (label.color?.backgroundColor !== FLAG_COLOR.backgroundColor ||
            label.color?.textColor !== FLAG_COLOR.textColor ||
            label.labelListVisibility !== 'labelShow' || label.messageListVisibility !== 'show') {
          await gmail('labels/' + encodeURIComponent(label.id), 'PATCH', appearance)
        }
        return label.id
      }
      const created = await gmail('labels', 'POST', { name: FLAG_LABEL, ...appearance })
      return created.id
    },
    flag: (ids, labelId) => gmail('messages/batchModify', 'POST', { ids, addLabelIds: [labelId] }),
  }
}

export async function checkModel() {
  const data = await request(SHIELD + 'health').catch(() => null)
  if (data?.status !== 'ready') throw new Error('Start the local SpamShield API on port 8000 and load the trained model.')
}

export async function score(email) {
  const prediction = await request(SHIELD + 'predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(email),
  })
  if (!['spam', 'not_spam'].includes(prediction?.label)) throw new Error('The local model returned an invalid result.')
  return prediction.label === 'spam'
}

function header(part, name) {
  return part?.headers?.find(item => item.name.toLowerCase() === name)?.value ?? ''
}

function decodeBody(part) {
  if (!part.body?.data) return ''
  const data = part.body.data.replaceAll('-', '+').replaceAll('_', '/')
  const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0))
  const charset = header(part, 'content-type').match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]
  let decoder
  try { decoder = new TextDecoder(charset || 'utf-8') } catch { decoder = new TextDecoder() }
  return decoder.decode(bytes)
}

function textParts(part) {
  if (!part || part.filename || /^\s*attachment\b/i.test(header(part, 'content-disposition'))) return []
  const type = part.mimeType?.toLowerCase() ?? ''
  if (type === 'text/plain' || type === 'text/html') {
    const text = decodeBody(part)
    return text.trim() ? [{ plain: type === 'text/plain', text }] : []
  }
  if (!type.startsWith('multipart/')) return []
  const children = (part.parts ?? []).map(textParts)
  if (type === 'multipart/alternative') {
    return children.find(parts => parts.some(item => item.plain)) ?? children.find(parts => parts.length) ?? []
  }
  return children.flat()
}

function limit(value, maxLength) {
  return Array.from(value.trim()).slice(0, maxLength).join('')
}

export function emailFromMessage(message) {
  const subject = limit(header(message.payload, 'subject'), 300)
  const text = textParts(message.payload).map(item => item.text).join('\n\n')
  const body = limit(text || message.snippet || '', 20000)
  return subject || body ? { subject, body } : null
}
