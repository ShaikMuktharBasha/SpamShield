const elements = Object.fromEntries(
  ['status', 'account', 'scanned', 'flagged', 'skipped', 'error', 'setup', 'connect', 'start', 'pause', 'resume']
    .map(id => [id, document.getElementById(id)]),
)
const configured = Boolean(chrome.runtime.getManifest().oauth2?.client_id)
let state
let account = ''
let busy = false
let message = ''

function render() {
  const status = state?.status
  const sameAccount = state?.account === account
  elements.status.textContent = {
    running: 'Scanning mailbox', paused: 'Scan paused', complete: 'Scan complete',
  }[status] ?? (account ? 'Ready to scan' : 'Ready to connect')
  elements.account.textContent = account || state?.account || ''
  for (const counter of ['scanned', 'flagged', 'skipped']) {
    elements[counter].textContent = (state?.[counter] ?? 0).toLocaleString()
  }
  const error = message || state?.error
  elements.error.textContent = error || ''
  elements.error.hidden = !error
  elements.setup.hidden = configured
  elements.connect.hidden = status === 'running'
  elements.connect.textContent = account ? 'Reconnect Gmail' : 'Connect Gmail'
  elements.start.hidden = !account || status === 'running'
  elements.pause.hidden = status !== 'running'
  elements.resume.hidden = status !== 'paused' || !sameAccount
  elements.start.textContent = status === 'complete' ? 'Scan again' : status === 'paused' && sameAccount ? 'Start over' : 'Scan mailbox'
  for (const action of ['connect', 'start', 'pause', 'resume']) elements[action].disabled = busy || !configured
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.mailboxScan) {
    state = changes.mailboxScan.newValue
    render()
  }
  if (area === 'session' && changes.gmailAccount) {
    account = changes.gmailAccount.newValue ?? ''
    render()
  }
})

async function send(action) {
  busy = true
  message = ''
  render()
  try {
    const response = await chrome.runtime.sendMessage({ action, account })
    if (!response?.ok) throw new Error(response?.error || 'The extension could not complete this action.')
    if (response.account) account = response.account
  } catch (error) {
    message = error.message
  } finally {
    busy = false
    render()
  }
}

for (const action of ['connect', 'start', 'pause', 'resume']) {
  elements[action].addEventListener('click', () => void send(action))
}
const [local, session] = await Promise.all([
  chrome.storage.local.get('mailboxScan'),
  chrome.storage.session.get('gmailAccount'),
])
state = local.mailboxScan
account = session.gmailAccount ?? ''
render()
