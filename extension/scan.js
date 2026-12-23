import { emailFromMessage, HttpError } from './gmail.js'

const GROUP_SIZE = 8

export function newScan(account, now = Date.now()) {
  return {
    account,
    status: 'running',
    before: Math.floor(now / 1000) + 1,
    pending: [],
    nextPage: null,
    hasListed: false,
    scanned: 0,
    flagged: 0,
    skipped: 0,
    error: '',
  }
}

export async function scanStep(state, gmail, classify) {
  if (!state.pending.length) {
    if (state.hasListed && !state.nextPage) return { ...state, status: 'complete' }
    const page = await gmail.list(state.before, state.nextPage)
    return {
      ...state,
      hasListed: true,
      nextPage: page.nextPageToken ?? null,
      pending: (page.messages ?? []).map(message => message.id),
    }
  }

  const results = await Promise.all(state.pending.slice(0, GROUP_SIZE).map(async id => {
    let message
    try {
      message = await gmail.message(id)
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return null
      throw error
    }
    if (message.labelIds?.some(label => label === 'TRASH' || label === 'DRAFT')) return null
    const email = emailFromMessage(message)
    return email ? { id, flagged: await classify(email) } : null
  }))

  const flagged = results.filter(result => result?.flagged)
  if (flagged.length) await gmail.flag(flagged.map(result => result.id), state.labelId)
  return {
    ...state,
    pending: state.pending.slice(results.length),
    scanned: state.scanned + results.filter(Boolean).length,
    flagged: state.flagged + flagged.length,
    skipped: state.skipped + results.filter(result => !result).length,
  }
}
