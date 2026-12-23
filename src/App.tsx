import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BrainCircuit, ChartNoAxesColumnIncreasing,
  Check, CircleAlert, Clock3, FileSpreadsheet, FlaskConical, History, LayoutDashboard, Mail,
  Moon, ScanLine, Search, ShieldAlert, ShieldCheck, Sun, UploadCloud, X,
} from 'lucide-react'
import { api, downloadResults, downloadSample, percent, readHistory, samples, type Email, type Metrics, type Prediction, type Scan } from './data'
import { ActivityChart, Brand, ComparisonChart, ConfusionMatrix, Empty, ErrorState, ModelIcon, PageTitle, Radar, ResultTable, ScanResult, Skeleton, Status } from './ui'

const pages = [
  { key: 'overview', name: 'Overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'scanner', name: 'Email Scanner', label: 'Scanner', icon: ScanLine },
  { key: 'batch', name: 'Batch Analysis', label: 'Batch', icon: FileSpreadsheet },
  { key: 'history', name: 'History', label: 'History', icon: History },
  { key: 'models', name: 'Model Insights', label: 'Models', icon: ChartNoAxesColumnIncreasing },
] as const
type Page = typeof pages[number]['key'] | 'welcome'
type Notify = (message: string, error?: boolean) => void
type Save = (results: Prediction[], source: Scan['source']) => boolean

function currentPage(): Page {
  const hash = window.location.hash.slice(1)
  return hash === 'welcome' ? 'welcome' : pages.find(page => page.key === hash)?.key ?? 'overview'
}

function readPreference(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

export function App() {
  const [page, setPage] = useState(currentPage)
  const [light, setLight] = useState(() => readPreference('spamshield.theme') === 'light')
  const [history, setHistory] = useState(readHistory)
  const historyRef = useRef(history)
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null)
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [metricsError, setMetricsError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const onHash = () => { setPage(currentPage()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    api<Metrics>('metrics', { signal: controller.signal }).then(setMetrics).catch((error: Error) => {
      if (!controller.signal.aborted) setMetricsError(error.message)
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    try {
      localStorage.setItem('spamshield.theme', light ? 'light' : 'dark')
    } catch { /* Session preferences still apply. */ }
  }, [light])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 4300)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const notify: Notify = (message, error = false) => setToast({ message, error })
  const save: Save = (results, source) => {
    const timestamp = new Date().toISOString()
    const batchId = globalThis.crypto?.randomUUID?.() ?? timestamp + '-' + Math.random().toString(36).slice(2)
    const scans = results.map((result, index): Scan => ({ ...result, source, timestamp, id: batchId + '-' + index }))
    const updated = [...scans, ...historyRef.current].slice(0, 1000)
    historyRef.current = updated
    setHistory(updated)
    try {
      localStorage.setItem('spamshield.history', JSON.stringify(updated))
      return true
    } catch {
      return false
    }
  }

  const retry = () => { setMetrics(null); setMetricsError(''); setAttempt(value => value + 1) }
  const themeButton = <button className="icon-button" title={light ? 'Switch to dark mode' : 'Switch to light mode'}
    aria-label={light ? 'Switch to dark mode' : 'Switch to light mode'} onClick={() => setLight(!light)}>
    {light ? <Moon size={17}/> : <Sun size={17}/>}</button>

  if (page === 'welcome') return <Landing themeButton={themeButton}/>

  return <div className="workspace">
      <header className="topbar"><div className="topbar-inner">
        <a href="#welcome" className="brand-link" aria-label="SpamShield product home"><Brand/></a>
        <div className="topbar-right"><Status state={metrics ? 'ready' : metricsError ? 'offline' : 'loading'}/>
          <span className="topbar-divider"/>{themeButton}</div>
      </div></header>
      <main className="main-content" id="main">
        {page === 'overview' && <Overview history={history} metrics={metrics} error={metricsError} retry={retry}/>}
        {page === 'scanner' && <Scanner save={save} notify={notify}/>}
        {page === 'batch' && <Batch save={save} notify={notify}/>}
        {page === 'history' && <HistoryPage history={history}/>}
        {page === 'models' && <Models metrics={metrics} error={metricsError} retry={retry}/>}
      </main>
      <footer className="workspace-footer">Trained on the Apache SpamAssassin corpus</footer>
      <nav className="dock" aria-label="Workspace">{pages.map(({ key, name, label, icon: Icon }) =>
        <a key={key} href={'#' + key} aria-label={name} aria-current={page === key ? 'page' : undefined}>
          <Icon size={19} aria-hidden="true"/><span>{label}</span>
        </a>
      )}</nav>
    {toast && <div className={'toast ' + (toast.error ? 'toast-error' : '')} role={toast.error ? 'alert' : 'status'}>
      {toast.error ? <CircleAlert size={18}/> : <Check size={18}/>}<span>{toast.message}</span>
      <button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={16}/></button>
    </div>}
  </div>
}

function Landing({ themeButton }: { themeButton: React.ReactNode }) {
  return <div className="landing"><header className="landing-nav"><a href="#welcome"><Brand/></a>
    <div className="flex items-center gap-3">{themeButton}<a className="button secondary" href="#overview">Open dashboard <ArrowUpRight size={16}/></a></div>
  </header><main className="landing-main">
    <section className="landing-hero">
      <div><span className="hero-kicker"><ShieldCheck size={15}/> EMAIL SECURITY</span><h1>Know what’s in<br/>your inbox.</h1>
        <p>Identify spam, see which words influenced the verdict, and analyze hundreds of emails at once.</p>
        <div className="flex flex-wrap gap-3"><a className="button primary" href="#scanner">Scan an email <ArrowRight size={17}/></a>
          <a className="button secondary" href="#models">Explore the models</a></div>
      </div><Radar/>
    </section>
    <section className="landing-features" aria-label="SpamShield features">
      {[
        { icon: ScanLine, title: 'Inspect an email', text: 'Get a spam score and see the terms that pushed it higher.', link: 'scanner' },
        { icon: FileSpreadsheet, title: 'Analyze a CSV', text: 'Classify up to 500 emails at once and export the results.', link: 'batch' },
        { icon: BrainCircuit, title: 'Compare classifiers', text: 'Explore held-out metrics and both models’ confusion matrices.', link: 'models' },
      ].map(({ icon: Icon, title, text, link }) => <a className="panel landing-feature" key={link} href={'#' + link}>
        <span className="stat-icon"><Icon size={19}/></span><ArrowUpRight size={16} className="feature-arrow"/><h2>{title}</h2><p>{text}</p>
      </a>)}
    </section></main><footer className="landing-footer"><a href="#overview"><ArrowLeft size={15}/> Back to dashboard</a></footer></div>
}

function Overview({ history, metrics, error, retry }: { history: Scan[]; metrics: Metrics | null; error: string; retry: () => void }) {
  const spam = history.filter(row => row.label === 'spam').length
  const best = metrics?.models.find(model => model.name === metrics.best_model)
  const stats = [
    { label: 'Emails scanned', value: history.length.toLocaleString(), note: 'Saved in this browser', icon: Mail, tone: 'blue' },
    { label: 'Spam detected', value: spam.toLocaleString(), note: history.length ? percent(spam / history.length) + ' of saved scans' : 'Across saved scans', icon: ShieldAlert, tone: 'rose' },
    { label: 'Not spam', value: (history.length - spam).toLocaleString(), note: 'Classified as legitimate', icon: ShieldCheck, tone: 'mint' },
    { label: 'Model accuracy', value: best ? percent(best.accuracy) : '—', note: 'On held-out test data', icon: Activity, tone: 'violet' },
  ]
  return <>
    <PageTitle title="Overview" description="Monitor your email scans and classifier performance."
      action={<a className="button primary" href="#scanner"><ScanLine size={16}/> New scan</a>}/>
    <section className="overview-hero">
      <div className="hero-copy"><span className="hero-kicker"><ShieldCheck size={14}/> EMAIL THREAT DETECTION</span>
        <h2>Know before you click.</h2><p>Scan an email to see its spam probability and the keywords behind the verdict.</p>
        <div className="hero-actions"><a className="button primary" href="#scanner"><ScanLine size={16}/> Scan an email <ArrowRight size={15}/></a>
          <a className="button secondary" href="#batch"><FileSpreadsheet size={16}/> Analyze a CSV</a></div>
      </div><Radar/>
    </section>
    <section className="stats-grid" aria-label="Scan statistics">{stats.map(({ label, value, note, icon: Icon, tone }) =>
      <div className="panel stat-card" key={label}><span className={'stat-icon ' + tone}><Icon size={17}/></span>
        <span className="stat-label">{label}</span><strong>{value}</strong><p>{note}</p></div>)}</section>
    <div className="overview-grid">
      <section className="panel chart-panel">
        <div className="panel-heading"><div><h2>Scan activity</h2><p>Daily results across your saved scans</p></div>
          <span className="subtle-label"><Clock3 size={13}/> Last 7 days</span></div>
        <ActivityChart history={history}/>
      </section>
      <section className="panel model-panel">
        <div className="panel-heading"><div><h2>Active model</h2><p>Held-out test performance</p></div><ModelIcon/></div>
        {best && metrics ? <><div className="model-name">{best.name}</div>
          <div className="mini-metrics">{[
            ['Accuracy', best.accuracy], ['Precision', best.precision], ['Recall', best.recall], ['F1 score', best.f1],
          ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{percent(Number(value))}</strong></div>)}</div>
          <a href="#models" className="text-link">View model insights <ArrowRight size={15}/></a></> : error
          ? <ErrorState message={error} retry={retry}/> : <Skeleton label="Loading model performance"/>}
      </section>
    </div>
    <section className="panel recent-panel"><div className="panel-heading"><div><h2>Recent scans</h2><p>Your latest email classifications</p></div>
      <a className="button secondary small" href="#history">View history <ArrowRight size={14}/></a></div>
      {history.length ? <ResultTable rows={history.slice(0, 5)} showDate/> :
        <Empty title="No scans yet" description="Scan an email or upload a CSV to start your history."/>}
    </section>
  </>
}

function Scanner({ save, notify }: { save: Save; notify: Notify }) {
  const [email, setEmail] = useState<Email>({ subject: '', body: '' })
  const [result, setResult] = useState<{ prediction: Prediction; email: Email } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!email.subject.trim() && !email.body.trim()) {
      setError('Enter a subject or email body.')
      return
    }
    setBusy(true); setError(''); setResult(null)
    try {
      const prediction = await api<Prediction>('predict', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(email),
      })
      setResult({ prediction, email })
      const persisted = save([prediction], 'Scanner')
      notify(persisted ? 'Email scan completed.' : 'Scan completed. History could not be saved to this browser.', !persisted)
    } catch (failure) {
      setError((failure as Error).message)
      notify('Email scan failed.', true)
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageTitle title="Email Scanner" description="Classify a single email and see what influenced its spam score."/>
    <div className="split-grid">
      <form className="panel form-panel" onSubmit={submit}>
        <div className="panel-heading"><div><h2>Email content</h2><p>Enter a subject, a message body, or both.</p></div><span className="stat-icon"><Mail size={17}/></span></div>
        <div className="sample-select"><label htmlFor="sample"><FlaskConical size={15}/> Try a sample</label>
          <select id="sample" value="" disabled={busy} onChange={event => {
            const sample = samples.find(item => item.name === event.target.value)
            if (sample) { setEmail({ subject: sample.subject, body: sample.body }); setError(''); setResult(null) }
          }}><option value="" disabled>Choose an email</option>{samples.map(sample => <option key={sample.name}>{sample.name}</option>)}</select></div>
        <label htmlFor="subject">Subject</label>
        <input id="subject" value={email.subject} maxLength={300} placeholder="Email subject" disabled={busy}
          onChange={event => setEmail({ ...email, subject: event.target.value })}/>
        <label htmlFor="body">Message body</label>
        <textarea id="body" value={email.body} maxLength={20000} placeholder="Paste the email message here…" disabled={busy}
          onChange={event => setEmail({ ...email, body: event.target.value })}/>
        <div className="field-count">{email.body.length.toLocaleString()} / 20,000</div>
        {!busy && error && <ErrorState message={error}/>}
        <div className="form-actions"><button className="button primary" disabled={busy}><ScanLine size={17}/>{busy ? 'Scanning…' : 'Scan email'}</button>
          <button type="button" className="button secondary" disabled={busy} onClick={() => {
            setEmail({ subject: '', body: '' }); setResult(null); setError('')
          }}>Clear</button></div>
      </form>
      <section className="panel result-panel" aria-busy={busy}>
        <div className="panel-heading"><div><h2>Analysis result</h2><p>Classification and keyword evidence</p></div></div>
        {busy ? <Skeleton label="Scanning email"/> : result ? <ScanResult result={result.prediction} email={result.email}/> :
          <Empty title="Ready to scan" description="Your verdict and highlighted keywords will appear here." icon={<ShieldCheck size={22}/>}/>}
      </section>
    </div>
  </>
}

function Batch({ save, notify }: { save: Save; notify: Notify }) {
  const [file, setFile] = useState<File | null>(null)
  const [results, setResults] = useState<Prediction[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)

  function choose(item?: File) {
    if (!item || busy) return
    setResults(null)
    setError('')
    if (!/\.csv$/i.test(item.name) || !item.size || item.size > 2 * 1024 * 1024) {
      setFile(null)
      setError('Choose a nonempty .csv file of 2 MiB or smaller.')
      return
    }
    setFile(item)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!file || busy) return
    setBusy(true); setError(''); setResults(null)
    try {
      const data = await api<{ results: Prediction[] }>('batch', {
        method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: file,
      })
      setResults(data.results)
      const persisted = save(data.results, 'Batch')
      notify(persisted ? data.results.length + ' emails analyzed.' : 'Batch completed. History could not be saved to this browser.', !persisted)
    } catch (failure) {
      setError((failure as Error).message)
      notify('Batch analysis failed.', true)
    } finally {
      setBusy(false)
    }
  }

  const spam = results?.filter(row => row.label === 'spam').length ?? 0
  return <>
    <PageTitle title="Batch Analysis" description="Upload a CSV to classify multiple emails in one run."
      action={<button className="button secondary" onClick={downloadSample}><ArrowDownToLine size={16}/> Sample CSV</button>}/>
    <form className="panel form-panel batch-form" onSubmit={submit}>
      <div className="panel-heading"><div><h2>Upload a CSV</h2><p>Use UTF-8 with subject and body columns. Up to 500 rows and 2 MiB.</p></div>
        <span className="stat-icon"><FileSpreadsheet size={17}/></span></div>
      <input ref={input} type="file" accept=".csv,text/csv" hidden disabled={busy} onChange={event => {
        choose(event.target.files?.[0]); event.target.value = ''
      }}/>
      <button type="button" className={'drop-zone ' + (dragging ? 'dragging' : '')} disabled={busy}
        onClick={() => input.current?.click()} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true) }}
        onDragLeave={() => setDragging(false)} onDrop={event => {
          event.preventDefault(); setDragging(false)
          if (event.dataTransfer.files.length > 1 && !busy) {
            setFile(null); setResults(null); setError('Upload one CSV file at a time.')
          } else choose(event.dataTransfer.files[0])
        }}>
        <span className="empty-icon">{file ? <FileSpreadsheet size={22}/> : <UploadCloud size={22}/>}</span>
        <strong>{file?.name ?? 'Choose a file or drag it here'}</strong>
        <span>{file ? Math.ceil(file.size / 1024) + ' KiB · Click to replace' : 'CSV files only'}</span>
      </button>
      {error && <ErrorState message={error}/>}
      <div className="form-actions"><button className="button primary" disabled={!file || busy}><ScanLine size={17}/>{busy ? 'Analyzing…' : 'Analyze CSV'}</button>
        {file && <button type="button" className="button secondary" disabled={busy} onClick={() => {
          setFile(null); setResults(null); setError('')
        }}>Remove file</button>}</div>
    </form>
    <section className="panel recent-panel" aria-busy={busy}><div className="panel-heading">
      <div><h2>Batch results</h2><p>{results ? results.length + ' emails · ' + spam + ' spam · ' + (results.length - spam) + ' not spam' : 'Review classifications and export the results.'}</p></div>
      {results && <button className="button secondary small" onClick={() => downloadResults(results, 'spamshield-batch.csv')}>
        <ArrowDownToLine size={16}/> Download CSV</button>}</div>
      {busy ? <Skeleton label="Analyzing CSV"/> : results ? <ResultTable rows={results}/> :
        <Empty title="No batch results yet" description="Upload and analyze a CSV to see results here." icon={<FileSpreadsheet size={21}/>}/>}
    </section>
  </>
}

function HistoryPage({ history }: { history: Scan[] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const results = history.filter(row => (filter === 'all' || row.label === filter) &&
    (row.subject || '(No subject)').toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <PageTitle title="History" description="Review up to 1,000 recent results saved in this browser."
      action={<button className="button secondary" disabled={!results.length} onClick={() => downloadResults(results, 'spamshield-history.csv')}>
        <ArrowDownToLine size={16}/> Export results</button>}/>
    <section className="panel recent-panel">
      <div className="panel-heading filters"><label className="search"><Search size={16}/>
        <input aria-label="Search by subject" placeholder="Search by subject…" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <select aria-label="Filter by classification" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All classifications</option><option value="spam">Spam</option><option value="not_spam">Not spam</option></select></div>
      {results.length ? <ResultTable rows={results} showDate/> : history.length ?
        <Empty icon={<Search size={20}/>} title="No matching scans" description="Try a different subject or classification."
          action={<button className="button secondary small" onClick={() => { setQuery(''); setFilter('all') }}>Clear filters</button>}/> :
        <Empty icon={<History size={21}/>} title="No saved scans" description="Your scanner and batch results will appear here."
          action={<a href="#scanner" className="button primary small"><ScanLine size={15}/> Scan an email</a>}/>}
    </section>
  </>
}

function Models({ metrics, error, retry }: { metrics: Metrics | null; error: string; retry: () => void }) {
  return <>
    <PageTitle title="Model Insights" description="Compare classifier performance on held-out SpamAssassin emails."
      action={metrics && <a className="button secondary" href={metrics.dataset_url} target="_blank" rel="noreferrer">
        Dataset <ArrowUpRight size={16}/></a>}/>
    {!metrics ? <div className="panel form-panel">{error ? <ErrorState message={error} retry={retry}/> : <Skeleton label="Loading evaluation metrics"/>}</div> : <>
      <div className="stats-grid" aria-label="Dataset breakdown">
        {[
          ['Corpus emails', metrics.total], ['Training set', metrics.train_size],
          ['Validation set', metrics.validation_size], ['Held-out test set', metrics.test_size],
        ].map(([label, count]) => <div className="panel stat-card" key={label}><span className="stat-icon"><Mail size={17}/></span>
          <span className="stat-label">{label}</span><strong>{count.toLocaleString()}</strong></div>)}
      </div>
      <div className="overview-grid insights-grid"><section className="panel chart-panel">
        <div className="panel-heading"><div><h2>Model comparison</h2><p>Spam is the positive class for precision, recall, and F1.</p></div></div>
        <ComparisonChart models={metrics.models}/>
      </section><ConfusionMatrix models={metrics.models} active={metrics.best_model}/></div>
      <section className="panel recent-panel">
        <div className="panel-heading"><div><h2>Evaluation scores</h2><p>Validation F1 determines the active classifier.</p></div></div>
        <div className="table-scroll"><table><thead><tr>{['Model', 'Accuracy', 'Precision', 'Recall', 'Test F1', 'Validation F1'].map(label =>
          <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
          {metrics.models.map(model => <tr key={model.name}><td><strong>{model.name}</strong>
            {model.name === metrics.best_model && <span className="badge safe active-model"><Check size={13}/> Active</span>}</td>
            {[model.accuracy, model.precision, model.recall, model.f1, model.validation_f1].map((score, index) =>
              <td key={index} className="numeric">{percent(score)}</td>)}</tr>)}</tbody></table></div>
      </section>
    </>}
  </>
}
