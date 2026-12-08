import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, BarChart3, CheckCircle2, Flag, Lightbulb, Plus, Printer, Wrench, Zap } from 'lucide-react'
import { Badge, Button, Card, Input, Modal, PageHeader, Progress, Select, Textarea } from '../components/ui'
import { listPublishedServices, type CatalogService } from '../services/catalogService'
import { formatDateTime } from '../services/ticketService'
import {
  advanceInitiative, closeInitiative, createInitiative, getReport, listInitiatives, originLabels, pdcaLabels, sevenSteps, supportGroupLabels,
  type Initiative, type Origin, type ReportSummary,
} from '../services/managementService'

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la operación.')

// ------------------------------------------------------------------ Mejora continua

const phaseIcons = { PLAN: Lightbulb, DO: Wrench, CHECK: BarChart3, ACT: Zap }

export function ImprovementPage({ notify }: { notify: (message: string) => void }) {
  const [items, setItems] = useState<Initiative[]>([])
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<Initiative['pdca'] | 'ALL'>('ALL')
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useState<Initiative | null>(null)
  const load = () => listInitiatives().then((data) => { setItems(data); setError(''); setOpen((o) => (o ? data.find((d) => d.id === o.id) ?? null : null)) }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  const active = items.filter((i) => i.status === 'OPEN')
  const shown = items.filter((i) => phase === 'ALL' || (i.status === 'OPEN' && i.pdca === phase))
  return (
    <>
      <PageHeader eyebrow="Mejora continua del servicio" title="Iniciativas de mejora (7 pasos y PDCA)"
        description="Cada mejora parte de un dato real, define cómo se medirá y no se cierra hasta comparar el resultado con la meta."
        action={<Button onClick={() => setCreating(true)}><Plus size={17} />Nueva iniciativa</Button>} />
      {error && <div className="error-note">{error}</div>}
      <div className="pdca">{(Object.keys(pdcaLabels) as Initiative['pdca'][]).map((key, index) => {
        const Icon = phaseIcons[key]
        return <Button variant="secondary" className={phase === key ? 'pdca-active' : ''} key={key} onClick={() => setPhase(phase === key ? 'ALL' : key)}>
          <div><Icon size={22} /></div><span>{pdcaLabels[key].steps}</span><strong>{pdcaLabels[key].text}</strong><small>{pdcaLabels[key].hint}</small>
          <Badge tone={phase === key ? 'lavender' : 'neutral'}>{active.filter((i) => i.pdca === key).length} en curso</Badge>{index < 3 && <ArrowRight className="pdca-arrow" size={18} />}</Button>
      })}</div>
      <Card className="table-card">
        <div className="card-title"><div><h2>{phase === 'ALL' ? 'Todas las iniciativas' : `En la fase ${pdcaLabels[phase].text.toLowerCase()}`}</h2>
          <p>{active.length} abiertas · {items.filter((i) => i.status === 'CLOSED' && i.targetReached).length} cerradas con la meta lograda</p></div></div>
        {shown.length === 0 && <p className="muted">No hay iniciativas aquí.</p>}
        {shown.map((i) => (
          <div className="action-row" key={i.id} onClick={() => setOpen(i)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(i) }}>
            <div className={`action-check ${i.status === 'CLOSED' ? 'done' : ''}`}>{i.status === 'CLOSED' && <CheckCircle2 size={14} />}</div>
            <div><strong>{i.code} · {i.title}</strong><span>{i.metric}: {Number(i.baseline)} → meta {Number(i.target)} · actual {i.currentValue ?? '—'}</span>
              <div className="step-track">{sevenSteps.map((_, n) => <i key={n} className={n + 1 < i.step || i.status === 'CLOSED' ? 'done' : n + 1 === i.step ? 'now' : ''} />)}</div></div>
            <div><small>Paso {i.step}: {i.stepName}</small></div>
            <Badge tone={i.status === 'CLOSED' ? (i.targetReached ? 'mint' : 'pink') : 'blue'}>{i.status === 'CLOSED' ? (i.targetReached ? 'Meta lograda' : 'Meta no lograda') : pdcaLabels[i.pdca].text}</Badge>
          </div>
        ))}
      </Card>
      {creating && <InitiativeModal onClose={() => setCreating(false)} onSaved={(m) => { notify(m); void load() }} />}
      {open && <InitiativeDetail item={open} onClose={() => setOpen(null)} onChanged={(m) => { notify(m); void load() }} />}
    </>
  )
}

function InitiativeModal({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const [services, setServices] = useState<CatalogService[]>([])
  const [form, setForm] = useState({ title: '', serviceId: '', origin: 'SLA' as Origin, metric: '', baseline: '', target: '', vision: '' })
  const [error, setError] = useState('')
  useEffect(() => { listPublishedServices().then((p) => setServices(p.content)).catch(() => setServices([])) }, [])
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = await createInitiative({ ...form, serviceId: form.serviceId || null, baseline: Number(form.baseline), target: Number(form.target) })
      onSaved(`${saved.code} registrada`); onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Nueva iniciativa de mejora" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="initiative-form">Registrar</Button></>}>
      <form id="initiative-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Qué se quiere mejorar<Input required maxLength={160} value={form.title} onChange={set('title')} placeholder="Ej. Bajar el tiempo de resolución del Wi-Fi" /></label>
        <div className="form-grid">
          <label className="field-label">Servicio<Select value={form.serviceId} onChange={set('serviceId')}><option value="">General</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
          <label className="field-label">De dónde nace<Select value={form.origin} onChange={set('origin')}>{(Object.keys(originLabels) as Origin[]).map((o) => <option key={o} value={o}>{originLabels[o]}</option>)}</Select></label>
        </div>
        <label className="field-label">Indicador que se medirá<Input required maxLength={160} value={form.metric} onChange={set('metric')} placeholder="Ej. Horas promedio de resolución" /></label>
        <div className="form-grid"><label className="field-label">Valor actual (línea base)<Input type="number" step="0.01" required value={form.baseline} onChange={set('baseline')} /></label><label className="field-label">Meta<Input type="number" step="0.01" required value={form.target} onChange={set('target')} /></label></div>
        <label className="field-label">Paso 1 · Visión y estrategia de mejora<Textarea required rows={3} maxLength={2000} value={form.vision} onChange={set('vision')} placeholder="Qué se quiere lograr y por qué es importante para la universidad" /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function InitiativeDetail({ item, onClose, onChanged }: { item: Initiative; onClose: () => void; onChanged: (message: string) => void }) {
  const [note, setNote] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const last = item.step === 7
  const act = async () => {
    try {
      if (last) { const r = await closeInitiative(item.id, note, Number(value), item.version); onChanged(r.targetReached ? 'Mejora cerrada: meta lograda' : 'Mejora cerrada: la meta no se alcanzó') }
      else { await advanceInitiative(item.id, note, value === '' ? null : Number(value), item.version); onChanged(`Paso ${item.step} completado`) }
      setNote(''); setValue('')
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={`${item.code} · ${item.title}`}
      footer={item.status === 'OPEN' ? <><Button variant="secondary" onClick={onClose}>Cerrar ventana</Button><Button disabled={!note || (last && value === '')} onClick={() => void act()}>{last ? <><Flag size={15} />Cerrar con resultado</> : <><ArrowRight size={15} />Completar paso {item.step}</>}</Button></> : <Button variant="secondary" onClick={onClose}>Cerrar</Button>}>
      <div className="account-form">
        <p className="muted">{originLabels[item.origin]}{item.serviceName ? ` · ${item.serviceName}` : ''} · Responsable: {item.owner}</p>
        <p><strong>{item.metric}</strong>: línea base {Number(item.baseline)}, meta {Number(item.target)}, valor actual {item.currentValue ?? '—'}</p>
        <div className="step-track">{sevenSteps.map((_, n) => <i key={n} className={n + 1 < item.step || item.status === 'CLOSED' ? 'done' : n + 1 === item.step ? 'now' : ''} />)}</div>
        <ul className="history-list">{item.history.map((h, n) => <li key={n}><strong>Paso {h.step}. {h.stepName}</strong> — {h.note}{h.measuredValue != null && <> (medición: {h.measuredValue})</>}<small>{h.recordedBy} · {formatDateTime(h.recordedAt)}</small></li>)}</ul>
        {item.status === 'OPEN' && <>
          <p><strong>Ahora: paso {item.step}. {item.stepName}</strong> <span className="muted">({pdcaLabels[item.pdca].text})</span></p>
          <label className="field-label">{last ? 'Qué se implementó y qué se logró' : 'Qué se hizo en este paso'}<Textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <label className="field-label">{last ? 'Valor final del indicador' : 'Medición del indicador (opcional)'}<Input type="number" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        </>}
        {item.resultNote && <p><strong>Resultado:</strong> {item.resultNote}</p>}
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Reportes

const priorityText: Record<string, string> = { CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja' }
const statusText: Record<string, string> = { NEW: 'Nuevo', IN_PROGRESS: 'En progreso', ON_HOLD: 'En espera', RESOLVED: 'Resuelto' }
const pct = (v: number | null) => (v == null ? '—' : `${v} %`)

function Bars({ data, labels }: { data: { label: string; value: number }[]; labels?: Record<string, string> }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  if (data.length === 0) return <p className="muted">Sin datos en el periodo.</p>
  return <div className="bar-list">{data.map((d) => <div key={d.label}><span>{labels?.[d.label] ?? d.label}</span><div><i style={{ width: `${(d.value / max) * 100}%` }} /></div><strong>{d.value}</strong></div>)}</div>
}

export function ReportsPage() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<ReportSummary | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { getReport(days).then((d) => { setData(d); setError('') }).catch((e) => setError(errorText(e))) }, [days])
  return (
    <>
      <PageHeader eyebrow="Medición del servicio" title="Reportes e indicadores"
        description="Indicadores calculados con los registros reales del sistema; son el punto de partida de la mejora continua."
        action={<div className="header-actions"><Select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option><option value={365}>Último año</option></Select>
          <Button variant="secondary" onClick={() => window.print()}><Printer size={16} />Imprimir</Button></div>} />
      {error && <div className="error-note">{error}</div>}
      {data && <>
        <div className="stat-grid">
          <Card className="report-stat"><span>Cumplimiento de SLA (resolución)</span><strong>{pct(data.slaPercent)}</strong><small>{data.resolved} tickets resueltos</small><Progress value={Number(data.slaPercent ?? 0)} tone="mint" /></Card>
          <Card className="report-stat"><span>Primera respuesta a tiempo</span><strong>{pct(data.firstResponsePercent)}</strong><small>Frente al plazo de cada prioridad</small><Progress value={Number(data.firstResponsePercent ?? 0)} tone="blue" /></Card>
          <Card className="report-stat"><span>Tiempo medio de resolución</span><strong>{data.avgResolutionHours == null ? '—' : `${data.avgResolutionHours} h`}</strong><small>Desde que se registra hasta que se resuelve</small></Card>
          <Card className="report-stat"><span>Satisfacción del usuario</span><strong>{data.satisfaction == null ? '—' : `${data.satisfaction} / 5`}</strong><small>{data.surveys} encuestas</small><Progress value={Number(data.satisfaction ?? 0) * 20} tone="pink" /></Card>
        </div>
        <div className="stat-grid">
          <Card className="report-stat"><span>Tickets registrados</span><strong>{data.tickets}</strong><small>{data.open} abiertos en total</small></Card>
          <Card className="report-stat"><span>Solicitudes de servicio</span><strong>{data.requests}</strong><small>{data.requestsFulfilled} atendidas</small></Card>
          <Card className="report-stat"><span>Cambios exitosos</span><strong>{pct(data.changeSuccessPercent)}</strong><small>{data.changes} cambios implementados</small></Card>
          <Card className="report-stat"><span>Problemas</span><strong>{data.problemsOpen}</strong><small>En investigación · {data.knownErrors} errores conocidos</small></Card>
        </div>
        <div className="two-cols">
          <Card><div className="card-title"><div><h2>Tickets por prioridad</h2><p>Últimos {data.days} días</p></div></div><Bars data={data.byPriority} labels={priorityText} /></Card>
          <Card><div className="card-title"><div><h2>Tickets por grupo de soporte</h2><p>Funciones de la operación</p></div></div><Bars data={data.byGroup} labels={supportGroupLabels} /></Card>
        </div>
        <div className="two-cols">
          <Card><div className="card-title"><div><h2>Tickets por estado</h2><p>Del periodo</p></div></div><Bars data={data.byStatus} labels={statusText} /></Card>
          <Card><div className="card-title"><div><h2>Alertas de diseño y mejora</h2><p>Lo que hay que revisar</p></div></div>
            <ul className="history-list">
              <li><strong>{data.capacityAlerts}</strong> recurso(s) sobre su umbral de capacidad</li>
              <li><strong>{data.suppliersExpiring}</strong> contrato(s) de proveedor vencen en 60 días o menos</li>
              <li><strong>{data.continuityTests}</strong> prueba(s) de continuidad en el periodo</li>
              <li><strong>{data.events}</strong> evento(s) operativo(s) detectados</li>
              <li><strong>{data.improvementsOpen}</strong> iniciativa(s) de mejora abiertas</li>
            </ul></Card>
        </div>
        <Card className="table-card">
          <div className="card-title"><div><h2>Desempeño por servicio</h2><p>Base para la revisión de niveles de servicio (SLA)</p></div></div>
          <div className="table-scroll"><table>
            <thead><tr><th>Servicio</th><th>Tickets</th><th>Resueltos</th><th>SLA cumplido</th><th>Horas promedio</th><th>Satisfacción</th></tr></thead>
            <tbody>{data.byService.map((s) => <tr key={s.service}><td><strong>{s.service}</strong></td><td>{s.tickets}</td><td>{s.resolved}</td><td>{pct(s.slaPercent)}</td><td>{s.avgResolutionHours ?? '—'}</td><td>{s.satisfaction ?? '—'}</td></tr>)}</tbody>
          </table></div>
          {data.byService.length === 0 && <p className="muted">Sin tickets en el periodo.</p>}
        </Card>
      </>}
    </>
  )
}
