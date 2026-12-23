import assert from 'node:assert/strict'
import { test } from 'node:test'

import { emailFromMessage, gmailClient, HttpError } from '../extension/gmail.js'
import { newScan, scanStep } from '../extension/scan.js'

const body = (text, mimeType = 'text/plain') => ({
  mimeType, body: { data: Buffer.from(text).toString('base64url') },
})

test('Gmail MIME alternative uses plain text and excludes attachments', () => {
  const message = {
    payload: {
      mimeType: 'multipart/mixed',
      headers: [{ name: 'Subject', value: 'Résumé' }],
      parts: [
        { mimeType: 'multipart/alternative', parts: [body('<p>HTML</p>', 'text/html'), body('Plain ✓')] },
        { ...body('Private attachment'), filename: 'notes.txt' },
      ],
    },
  }
  assert.deepEqual(emailFromMessage(message), { subject: 'Résumé', body: 'Plain ✓' })
  assert.deepEqual(emailFromMessage({ snippet: 'Snippet' }), { subject: '', body: 'Snippet' })
  assert.equal(emailFromMessage({}), null)
})

test('Unicode and body lengths fit the local API', () => {
  const email = emailFromMessage({
    payload: { ...body('x'.repeat(20100)), headers: [{ name: 'subject', value: '💌'.repeat(310) }] },
  })
  assert.equal([...email.subject].length, 300)
  assert.equal(email.body.length, 20000)
})

test('mailbox scan paginates, skips missing and draft mail, and flags only spam', async () => {
  const mutations = []
  const cursors = []
  const account = 'tester@example.com'
  const gmail = {
    async list(before, cursor) {
      assert.equal(before, 1235)
      cursors.push(cursor)
      return cursor
        ? { messages: [{ id: 'draft' }, { id: 'gone' }] }
        : { messages: [{ id: 'spam' }, { id: 'ham' }], nextPageToken: 'next-page' }
    },
    async message(id) {
      if (id === 'gone') throw new HttpError('Gone', 404)
      if (id === 'draft') return { labelIds: ['DRAFT'], payload: body('Draft') }
      return { payload: body(id) }
    },
    async flag(ids, labelId) { mutations.push({ ids, labelId }) },
  }

  let state = { ...newScan(account, 1234000), labelId: 'Label_1' }
  while (state.status === 'running') state = await scanStep(state, gmail, email => email.body === 'spam')
  assert.deepEqual(cursors, [null, 'next-page'])
  assert.deepEqual(mutations, [{ ids: ['spam'], labelId: 'Label_1' }])
  assert.deepEqual([state.scanned, state.flagged, state.skipped], [2, 1, 2])
})

test('failed Gmail label write leaves the cursor available for retry', async () => {
  const state = { ...newScan('tester@example.com'), pending: ['spam'], labelId: 'Label_1', hasListed: true }
  const gmail = {
    message: async () => ({ payload: body('Spam') }),
    flag: async () => { throw new HttpError('Rate limit', 429) },
  }
  await assert.rejects(scanStep(state, gmail, () => true), { status: 429 })
  assert.deepEqual(state.pending, ['spam'])
  assert.equal(state.scanned, 0)
})

test('Gmail writes the red label without changing system labels', async context => {
  const writes = []
  context.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/'))
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    if (options.method === 'GET') return Response.json({ labels: [] })
    writes.push({ path: new URL(url).pathname, data: JSON.parse(options.body) })
    return url.endsWith('/labels') ? Response.json({ id: 'Label_1' }) : new Response(null, { status: 204 })
  })
  const gmail = gmailClient('test-token')
  await gmail.flag(['message-id'], await gmail.ensureLabel())
  assert.deepEqual(writes, [
    {
      path: '/gmail/v1/users/me/labels',
      data: {
        name: 'SpamShield Red Flag',
        color: { backgroundColor: '#cc3a21', textColor: '#ffffff' },
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      },
    },
    {
      path: '/gmail/v1/users/me/messages/batchModify',
      data: { ids: ['message-id'], addLabelIds: ['Label_1'] },
    },
  ])
})
