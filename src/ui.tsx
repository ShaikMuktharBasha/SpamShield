import { useState, type ReactNode } from 'react'
import { AlertCircle, ArrowDownToLine, BrainCircuit, CircleHelp, Mail, ScanLine, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { downloadResults, formatDate, percent, type Email, type Model, type Prediction, type Scan } from './data'

export function Brand() {
  return <span className="brand"><span className="brand-icon"><ShieldCheck size={20} strokeWidth={2.25}/></span><span>Spam<span className="brand-accent">Shield</span></span></span>
}

export function Radar() {
  return <div className="radar" aria-hidden="true">
    <div className="radar-grid"/>
    <span className="orbit orbit-outer"/><span className="orbit orbit-middle"/><span className="orbit orbit-inner"/>
    <span className="radar-axis axis-x"/><span className="radar-axis axis-y"/>
    <span className="radar-point point-one"/><span className="radar-point point-two"/><span className="radar-point point-three"/>
    <span className="radar-tile tile-mail"><Mail size={17}/></span>
    <span className="radar-tile tile-scan"><ScanLine size={17}/></span>
    <div className="radar-core"><ShieldCheck size={42} strokeWidth={1.45}/></div>
  </div>
}

export function PageTitle({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

export function Empty({ title, description, action, icon }: {
  title: string; description: string; action?: ReactNode; icon?: ReactNode
}) {
  return <div className="empty"><span className="empty-icon">{icon ?? <ScanLine size={21}/>}</span>
    <strong>{title}</strong><p>{description}</p>{action}</div>
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="error-state" role="alert"><AlertCircle size={17}/><span>{message}</span>
    {retry && <button className="button secondary small" onClick={retry}>Retry</button>}</div>
}

export function Skeleton({ label }: { label: string }) {
  return <div className="skeleton-wrap" role="status" aria-label={label}><span/><span/><span/></div>
}

export function Badge({ label }: { label: Prediction['label'] }) {
  const spam = label === 'spam'
  return <span className={'badge ' + (spam ? 'danger' : 'safe')}>{spam ? <ShieldAlert size={13}/> : <ShieldCheck size={13}/>}
    {spam ? 'Spam' : 'Not spam'}</span>
}

export function ResultTable({ rows, showDate = false }: { rows: Prediction[]; showDate?: boolean }) {
  const [expanded, setExpanded] = useState<string | number | null>(null)
  return <div className="table-scroll"><table><thead><tr><th scope="col">Subject</th><th scope="col">Result</th>
    <th scope="col">Spam probability</th>{showDate && <><th scope="col">Source</th><th scope="col">Scanned</th></>}</tr></thead>
    <tbody>{rows.map((row, index) => {
      const scan = row as Partial<Scan>
      const key = scan.id ?? index
      return <tr key={key}><td><button className="subject-cell" aria-expanded={expanded === key}
        onClick={() => setExpanded(expanded === key ? null : key)}><Mail size={15}/><span>{row.subject || '(No subject)'}</span></button>
        {expanded === key && <div className="row-details">{row.keywords.length
          ? row.keywords.map(keyword => keyword.term).join(', ') : 'No spam-increasing terms found.'}</div>}</td>
        <td><Badge label={row.label}/></td><td className="numeric">{percent(row.spam_probability)}</td>
        {showDate && <><td>{scan.source}</td><td>{scan.timestamp && formatDate(scan.timestamp)}</td></>}</tr>
    })}</tbody></table></div>
}

export function Gauge({ value, spam }: { value: number; spam: boolean }) {
  return <div className={'gauge ' + (spam ? 'gauge-spam' : '')}>
    <svg viewBox="0 0 220 122" aria-hidden="true">
      <path className="gauge-track" d="M 14 110 A 96 96 0 0 1 206 110" pathLength="100"/>
      <path className="gauge-fill" d="M 14 110 A 96 96 0 0 1 206 110" pathLength="100"
        style={{ strokeDasharray: percent(value, 3).slice(0, -1) + ' 100' }}/>
    </svg>
    <div className="gauge-text"><strong>{percent(value)}</strong><span>Spam probability</span></div>
    <div className="gauge-range"><span>0%</span><span>100%</span></div>
  </div>
}

function Highlight({ text, prediction }: { text: string; prediction: Prediction }) {
  const terms = prediction.keywords.map(keyword => keyword.term)
    .filter(Boolean)
    .sort((first, second) => second.length - first.length)
  if (!terms.length || !text) return <>{text}</>
  const escape = (term: string) => Array.from(term, character =>
    '\\^$.*+?()[]{}|'.includes(character) ? '\\' + character : character).join('')
  const tokenPattern = (token: string) => {
    if (token === 'urltoken') return '(?:https?://|www\\.)[^\\s<>]+'
    if (token === 'emailtoken') return '[\\w.+-]+@[\\w.-]+\\.[a-z]{2,}'
    return escape(token)
  }
  const pattern = new RegExp('(?<![\\p{L}\\p{N}_])(' +
    terms.map(term => term.split(' ').map(tokenPattern).join('\\s+')).join('|') +
    ')(?![\\p{L}\\p{N}_])', 'giu')
  return <>{text.split(pattern).map((part, index) =>
    index % 2 ? <mark key={index}>{part}</mark> : part)}</>
}

export function ScanResult({ result, email }: { result: Prediction; email: Email }) {
  return <div className="result-content">
    <div className="result-hero"><Badge label={result.label}/><Gauge value={result.spam_probability} spam={result.label === 'spam'}/></div>
    <div className="result-section"><h3>Influential keywords <CircleHelp size={14} aria-label="Terms that increased the spam score"><title>Terms that increased the spam score</title></CircleHelp></h3>
      {result.keywords.length ? <div className="chips flex flex-wrap gap-2">{result.keywords.map(keyword =>
        <span className="chip warning-chip" key={keyword.term} title={'Contribution to spam log odds: ' + keyword.weight}>
          {keyword.term.replaceAll('urltoken', 'link').replaceAll('emailtoken', 'email address')}
        </span>)}</div> : <p>No terms increased the spam score.</p>}
    </div>
    <div className="result-section"><h3>Email preview</h3><div className="email-preview">{email.subject && <strong><Highlight text={email.subject} prediction={result}/></strong>}
      {email.body && <p><Highlight text={email.body} prediction={result}/></p>}</div></div>
    <button className="button secondary" onClick={() => downloadResults([result], 'spamshield-email.csv')}>
      <ArrowDownToLine size={16}/> Download result</button>
  </div>
}

export function ActivityChart({ history }: { history: Scan[] }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() - (6 - index))
    const tomorrow = new Date(date)
    tomorrow.setDate(date.getDate() + 1)
    const rows = history.filter(row => {
      const time = Date.parse(row.timestamp)
      return time >= +date && time < +tomorrow
    })
    const spam = rows.filter(row => row.label === 'spam').length
    return { day: date.toLocaleDateString(undefined, { weekday: 'short' }), spam, clean: rows.length - spam }
  })
  const maximum = Math.max(4, ...days.map(day => day.spam + day.clean))
  return <><div className="chart-legend"><span><i className="legend-clean"/>Not spam</span><span><i className="legend-spam"/>Spam</span></div>
    <div className="chart activity-chart" aria-label="Email scan counts for the last seven days">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={days} margin={{ left: -22, right: 3, top: 9, bottom: 0 }} barSize={18}>
          <CartesianGrid vertical={false} stroke="var(--line)"/>
          <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickMargin={10}/>
          <YAxis allowDecimals={false} domain={[0, maximum]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }}/>
          <Tooltip cursor={{ fill: 'var(--hover)' }} contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 }} labelStyle={{ color: 'var(--text)' }}/>
          <Bar dataKey="clean" name="Not spam" fill="var(--green)" stackId="scans" radius={[3, 3, 0, 0]}/>
          <Bar dataKey="spam" name="Spam" fill="var(--red)" stackId="scans" radius={[3, 3, 0, 0]}/>
        </BarChart>
      </ResponsiveContainer>
    </div></>
}

export function ComparisonChart({ models }: { models: Model[] }) {
  const data = models.map(model => ({
    name: model.name.replace('Multinomial ', ''),
    Accuracy: model.accuracy, Precision: model.precision, Recall: model.recall, 'F1 score': model.f1,
  }))
  return <><div className="chart-legend">{[
    ['Accuracy', 'var(--green)'], ['Precision', '#65a5f6'], ['Recall', '#ac8cf0'], ['F1 score', '#e9ae6b'],
  ].map(([label, color]) => <span key={label}><i style={{ background: color }}/>{label}</span>)}</div>
  <div className="chart comparison-chart" aria-label="Model scores on the held-out test data">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <BarChart data={data} margin={{ top: 12, left: -10, right: 8 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="var(--line)"/>
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }}/>
        <YAxis domain={[0, 1]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickFormatter={value => percent(value, 0)}/>
        <Tooltip formatter={value => typeof value === 'number' ? percent(value) : value} cursor={{ fill: 'var(--hover)' }}
          contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 }} labelStyle={{ color: 'var(--text)' }}/>
        <Bar dataKey="Accuracy" fill="var(--green)" radius={[4, 4, 0, 0]} maxBarSize={36}/>
        <Bar dataKey="Precision" fill="#65a5f6" radius={[4, 4, 0, 0]} maxBarSize={36}/>
        <Bar dataKey="Recall" fill="#ac8cf0" radius={[4, 4, 0, 0]} maxBarSize={36}/>
        <Bar dataKey="F1 score" fill="#e9ae6b" radius={[4, 4, 0, 0]} maxBarSize={36}/>
      </BarChart>
    </ResponsiveContainer>
  </div></>
}

const meanings = [
  ['True negatives', 'Legitimate emails correctly classified as not spam.'],
  ['False positives', 'Legitimate emails incorrectly flagged as spam.'],
  ['False negatives', 'Spam emails the classifier missed.'],
  ['True positives', 'Spam emails correctly flagged as spam.'],
]

export function ConfusionMatrix({ models, active }: { models: Model[]; active: string }) {
  const [selection, setSelection] = useState(active)
  const [selectedCell, setSelectedCell] = useState(0)
  const model = models.find(item => item.name === selection) ?? models[0]
  return <div className="panel matrix-panel"><div className="panel-heading"><div><h2>Confusion matrix</h2><p>Actual vs. predicted labels</p></div></div>
    <label className="sr-only" htmlFor="matrix-model">Confusion matrix model</label>
    <select id="matrix-model" value={model.name} onChange={event => { setSelection(event.target.value); setSelectedCell(0) }}>
      {models.map(item => <option key={item.name}>{item.name}</option>)}
    </select>
    <div className="matrix"><span/><span>Pred. not spam</span><span>Pred. spam</span>
      {model.confusion_matrix.map((row, rowIndex) => <div className="matrix-row" key={rowIndex}>
        <span>{rowIndex === 0 ? 'Actual not spam' : 'Actual spam'}</span>
        {row.map((count, columnIndex) => {
          const index = rowIndex * 2 + columnIndex
          return <button key={index} className={'matrix-cell ' + (rowIndex === columnIndex ? 'matrix-good' : 'matrix-bad')}
            onClick={() => setSelectedCell(index)} aria-pressed={index === selectedCell}
            aria-label={meanings[index][0] + ': ' + count}>{count.toLocaleString()}</button>
        })}
      </div>)}
    </div>
    <div className="matrix-note" aria-live="polite"><strong>{meanings[selectedCell][0]}</strong><p>{meanings[selectedCell][1]}</p></div>
  </div>
}

export function ModelIcon() {
  return <span className="stat-icon"><BrainCircuit size={17}/></span>
}

export function Status({ state }: { state: 'loading' | 'ready' | 'offline' }) {
  return <span className={'system-status status-' + state}><span className="status-dot"/>
    {state === 'ready' ? 'Model ready' : state === 'loading' ? 'Connecting' : 'Model unavailable'}</span>
}
