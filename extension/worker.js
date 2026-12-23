import { checkModel, gmailClient, HttpError, score } from './gmail.js'
import { newScan, scanStep } from './scan.js'

const ALARM = 'spamshield-mailbox-scan'
const STATE = 'mailboxScan'
const scope = 'https://www.googleapis.com/auth/gmail.modify'
let active
let command = Promise.resolve()

const storage = chrome.storage.local
const read = async () => (await storage.get(STATE))[STATE]
const save = state => storage.set({ [STATE]: state })

async function token(interactive = false) {
  if (!chrome.runtime.getManifest().oauth2?.client_id) {
    throw new Error('Set up the Chrome Extension OAuth client in manifest.json and reload the extension.')
  }
  const result = await chrome.identity.getAuthToken({ interactive })
  if (!result.token || (result.grantedScopes && !result.grantedScopes.includes(scope))) {
    throw new Error('Gmail access is required to read messages and apply the red label.')
  }
  return result.token
}

async function connectedClient(accessToken, account) {
  const gmail = gmailClient(accessToken)
  const profile = await gmail.profile()
  if (account && profile.emailAddress !== account) throw new Error('The Gmail account changed. Connect the original account to resume.')
  return { gmail, account: profile.emailAddress }
}

async function run() {
  let state = await read()
  if (state?.status !== 'running') return
  let accessToken
  try {
    await checkModel()
    accessToken = await token()
    const { gmail } = await connectedClient(accessToken, state.account)
    if (!state.labelId) {
      state = { ...state, labelId: await gmail.ensureLabel() }
      await save(state)
    }
    while (state.status === 'running' && !active.pause) {
      state = await scanStep(state, gmail, score)
      await save(state)
    }
    if (active.pause && state.status === 'running') await save({ ...state, status: 'paused' })
    await chrome.alarms.clear(ALARM)
  } catch (error) {
    if (error instanceof HttpError && error.status === 401 && accessToken) {
      await chrome.identity.removeCachedAuthToken({ token: accessToken }).catch(() => {})
    }
    await save({ ...state, status: 'paused', error: error.message || 'The scan paused after a request failed.' })
    await chrome.alarms.clear(ALARM)
  }
}

async function schedule() {
  if (!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 })
  if (active) return
  active = { pause: false }
  active.task = run().finally(() => { active = undefined })
}

async function handle(action, confirmedAccount) {
  const state = await read()
  if (action === 'connect') {
    const { account } = await connectedClient(await token(true))
    await chrome.storage.session.set({ gmailAccount: account })
    return { account }
  }
  if (action === 'pause' && state?.status === 'running') {
    if (active) {
      active.pause = true
      await active.task
    } else {
      await save({ ...state, status: 'paused' })
      await chrome.alarms.clear(ALARM)
    }
  }
  if (action === 'start' || action === 'resume') {
    if (active || state?.status === 'running') return
    if (action === 'resume' && state?.status !== 'paused') return
    if (!confirmedAccount) throw new Error('Connect Gmail to confirm the account first.')
    await checkModel()
    const { account } = await connectedClient(await token(), confirmedAccount)
    if (action === 'resume' && state.account !== account) throw new Error('Resume requires the original Gmail account.')
    await save(action === 'resume'
      ? { ...state, status: 'running', error: '', labelId: undefined }
      : newScan(account))
    await schedule()
  }
}

function queue(action) {
  const next = command.then(action)
  command = next.catch(() => {})
  return next
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('popup.html')) return false
  queue(() => handle(message?.action, message?.account))
    .then(data => reply({ ok: true, ...data }))
    .catch(error => reply({ ok: false, error: error.message }))
  return true
})

function recover() {
  void queue(async () => { if ((await read())?.status === 'running') await schedule() })
}
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) recover() })
chrome.runtime.onStartup.addListener(recover)
chrome.runtime.onInstalled.addListener(recover)
