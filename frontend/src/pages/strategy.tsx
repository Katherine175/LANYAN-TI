import { useEffect, useState, type FormEvent } from 'react'
import { BarChart3, Briefcase, Check, Plus, Smile, Trash2, Wallet, X } from 'lucide-react'
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Textarea } from '../components/ui'
import { listCategories, listPublishedServices, type CatalogService } from '../services/catalogService'
import { formatDateTime } from '../services/ticketService'
import type { Role } from '../types'
import {
  addCost, answerSurvey, costCategoryLabels, decideProposal, deleteCost, getDemand, getFinance, getPortfolio, getSatisfaction, money,
  pendingSurveys, proposalStatusLabels, proposeService,
  type Bucket, type CostCategory, type Demand, type Finance, type PendingSurvey, type Portfolio, type Proposal, type Satisfaction,
} from '../services/managementService'

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la operación.')
const thisMonth = () => new Date().toISOString().slice(0, 7)

type Tab = 'portafolio' | 'finanzas' | 'demanda' | 'satisfaccion'

export function StrategyPage({ role, notify }: { role: Role; notify: (message: string) => void }) {
  const [tab, setTab] = useState<Tab>('portafolio')
  return (
    <>
      <PageHeader eyebrow="Estrategia del servicio" title="Portafolio, finanzas, demanda y satisfacción"
        description="Qué servicios ofrecer, cuánto cuestan, cuándo se piden más y cómo los valora la comunidad universitaria." />
      <div className="admin-tabs">
        {([['portafolio', 'Portafolio'], ['finanzas', 'Finanzas'], ['demanda', 'Demanda'], ['satisfaccion', 'Satisfacción']] as [Tab, string][]).map(([key, label]) =>
          <Button key={key} variant={tab === key ? 'primary' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>)}
      </div>
      {tab === 'portafolio' && <PortfolioTab head={role === 'administrador'} notify={notify} />}
      {tab === 'finanzas' && <FinanceTab notify={notify} />}
      {tab === 'demanda' && <DemandTab />}
      {tab === 'satisfaccion' && <SatisfactionTab />}
    </>
  )
}

// ------------------------------------------------------------------ Portafolio

function PortfolioTab({ head, notify }: { head: boolean; notify: (message: string) => void }) {
  const [data, setData] = useState<Portfolio | null>(null)
  const [error, setError] = useState('')
  const [proposing, setProposing] = useState(false)
  const [deciding, setDeciding] = useState<Proposal | null>(null)
  const load = () => getPortfolio().then((d) => { setData(d); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  if (!data) return error ? <div className="error-note">{error}</div> : null
  const pending = data.pipeline.filter((p) => p.status === 'PROPOSED')
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>En evaluación (pipeline)</span><strong>{pending.length}</strong><small>Propuestas de servicios nuevos</small></Card>
        <Card className="report-stat"><span>Catálogo de servicios</span><strong>{data.catalog.length}</strong><small>{data.catalog.filter((s) => s.lifecycleStatus === 'DRAFT').length} en diseño (borrador)</small></Card>
        <Card className="report-stat"><span>Servicios retirados</span><strong>{data.retired.length}</strong><small>Ya no se ofrecen</small></Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2><Briefcase size={17} />Pipeline: propuestas de servicio</h2><p>Antes de ofrecer un servicio nuevo se justifica el beneficio y el costo; la Jefatura de TI decide.</p></div>
          <Button onClick={() => setProposing(true)}><Plus size={16} />Proponer servicio</Button></div>
        {data.pipeline.length === 0 ? <p className="muted">Aún no hay propuestas.</p> : <div className="table-scroll"><table>
          <thead><tr><th>Propuesta</th><th>Justificación</th><th>Usuarios / costo</th><th>Estado</th><th></th></tr></thead>
          <tbody>{data.pipeline.map((p) => (
            <tr key={p.id}>
              <td><strong>{p.code} · {p.name}</strong><span>{p.description}</span></td>
              <td>{p.businessCase}</td>
              <td>{p.expectedUsers} usuarios<span>{money(p.estimatedCost)}</span></td>
              <td><Badge tone={proposalStatusLabels[p.status].tone}>{proposalStatusLabels[p.status].text}</Badge>{p.decisionNote && <span>{p.decisionNote}</span>}{p.serviceName && <span>Pasó al catálogo</span>}</td>
              <td>{head && p.status === 'PROPOSED' && <Button variant="ghost" onClick={() => setDeciding(p)}>Decidir</Button>}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      </Card>
      <Card className="table-card">
        <div className="card-title"><div><h2>Catálogo y servicios retirados</h2><p>Uso de los últimos 90 días y costo del mes, para decidir qué mantener, mejorar o retirar.</p></div></div>
        <div className="table-scroll"><table>
          <thead><tr><th>Servicio</th><th>Categoría</th><th>Etapa</th><th>Tickets (90 días)</th><th>Costo del mes</th></tr></thead>
          <tbody>{[...data.catalog, ...data.retired].map((s) => (
            <tr key={s.id}><td><strong>{s.code} · {s.name}</strong></td><td>{s.category}</td>
              <td><Badge tone={s.lifecycleStatus === 'PUBLISHED' ? 'mint' : s.lifecycleStatus === 'DRAFT' ? 'blue' : 'neutral'}>{{ PUBLISHED: 'En catálogo', DRAFT: 'En diseño', RETIRED: 'Retirado' }[s.lifecycleStatus]}</Badge></td>
              <td>{s.ticketsLast90Days}</td><td>{money(s.costThisMonth)}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
      {proposing && <ProposalModal onClose={() => setProposing(false)} onSaved={(m) => { notify(m); void load() }} />}
      {deciding && <DecisionModal proposal={deciding} onClose={() => setDeciding(null)} onSaved={(m) => { notify(m); void load() }} />}
    </>
  )
}

function ProposalModal({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({ name: '', description: '', businessCase: '', expectedUsers: '', estimatedCost: '' })
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = await proposeService({ ...form, expectedUsers: Number(form.expectedUsers || 0), estimatedCost: Number(form.estimatedCost || 0) })
      onSaved(`${saved.code} registrada`); onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Proponer un servicio nuevo" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="proposal-form">Registrar</Button></>}>
      <form id="proposal-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Nombre del servicio<Input required maxLength={120} value={form.name} onChange={set('name')} placeholder="Ej. Préstamo de laptops" /></label>
        <label className="field-label">Qué ofrecería<Textarea required rows={2} maxLength={2000} value={form.description} onChange={set('description')} /></label>
        <label className="field-label">Por qué se necesita (caso de negocio)<Textarea required rows={3} maxLength={2000} value={form.businessCase} onChange={set('businessCase')} /></label>
        <div className="form-grid"><label className="field-label">Usuarios esperados<Input type="number" min="0" value={form.expectedUsers} onChange={set('expectedUsers')} /></label><label className="field-label">Costo estimado (S/)<Input type="number" min="0" step="0.01" value={form.estimatedCost} onChange={set('estimatedCost')} /></label></div>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function DecisionModal({ proposal, onClose, onSaved }: { proposal: Proposal; onClose: () => void; onSaved: (message: string) => void }) {
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { listCategories().then((c) => { setCategories(c); setCategoryId(c[0]?.id ?? '') }).catch(() => setCategories([])) }, [])
  const decide = async (approved: boolean) => {
    try { await decideProposal(proposal.id, approved, note, approved ? categoryId : null); onSaved(approved ? `${proposal.name} pasa al catálogo como borrador` : 'Propuesta rechazada'); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={`Decidir ${proposal.code}`} footer={<><Button variant="secondary" onClick={() => void decide(false)}><X size={15} />Rechazar</Button><Button onClick={() => void decide(true)}><Check size={15} />Aprobar</Button></>}>
      <div className="account-form">
        <p><strong>{proposal.name}</strong></p><p className="muted">{proposal.businessCase}</p>
        <label className="field-label">Categoría si se aprueba<Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></label>
        <label className="field-label">Comentario (obligatorio si se rechaza)<Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Finanzas

function FinanceTab({ notify }: { notify: (message: string) => void }) {
  const [period, setPeriod] = useState(thisMonth())
  const [data, setData] = useState<Finance | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const load = () => getFinance(period).then((d) => { setData(d); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [period])
  const max = Math.max(1, ...(data?.byService.map((s) => Number(s.total)) ?? [1]))
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Costo total del mes</span><strong>{money(data?.total)}</strong><small>{data?.entries.length ?? 0} registros de gasto</small></Card>
        <Card className="report-stat"><span>Servicio más costoso</span><strong>{data?.byService[0] && Number(data.byService[0].total) > 0 ? data.byService[0].serviceName : '—'}</strong><small>{money(data?.byService[0]?.total)}</small></Card>
        <Card className="report-stat"><span>Tickets del mes</span><strong>{data?.byService.reduce((s, l) => s + l.tickets, 0) ?? 0}</strong><small>Para calcular el costo por atención</small></Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2><Wallet size={17} />Costo por servicio</h2><p>Se reparte el gasto entre los servicios para saber cuánto cuesta cada uno y cada ticket atendido.</p></div>
          <div className="header-actions"><Input type="month" value={period} onChange={(e) => setPeriod(e.target.value || thisMonth())} /><Button onClick={() => setAdding(true)}><Plus size={16} />Registrar gasto</Button></div></div>
        <div className="table-scroll"><table>
          <thead><tr><th>Servicio</th><th>Costo</th><th>Tickets</th><th>Costo por ticket</th></tr></thead>
          <tbody>{data?.byService.map((s) => (
            <tr key={s.serviceId}><td><strong>{s.serviceName}</strong></td>
              <td><div className="bar-list"><div><span>{money(s.total)}</span><div><i style={{ width: `${(Number(s.total) / max) * 100}%` }} /></div><strong /></div></div></td>
              <td>{s.tickets}</td><td>{s.costPerTicket == null ? '—' : money(s.costPerTicket)}</td></tr>
          ))}</tbody>
        </table></div>
      </Card>
      <Card className="table-card">
        <div className="card-title"><div><h2>Detalle de gastos de {data?.period}</h2><p>Personal, equipos, licencias y proveedores.</p></div></div>
        {data?.entries.length === 0 ? <p className="muted">No hay gastos registrados en este mes.</p> : <div className="table-scroll"><table>
          <thead><tr><th>Servicio</th><th>Tipo</th><th>Detalle</th><th>Monto</th><th></th></tr></thead>
          <tbody>{data?.entries.map((c) => (
            <tr key={c.id}><td>{c.serviceName}</td><td>{costCategoryLabels[c.category]}</td><td>{c.description ?? '—'}<span>{c.recordedBy}</span></td><td>{money(c.amount)}</td>
              <td><Button variant="ghost" className="icon-btn" aria-label="Eliminar gasto" onClick={() => void deleteCost(c.id).then(() => { notify('Gasto eliminado'); void load() }).catch((e) => setError(errorText(e)))}><Trash2 size={14} /></Button></td></tr>
          ))}</tbody>
        </table></div>}
      </Card>
      {adding && <CostModal period={period} onClose={() => setAdding(false)} onSaved={() => { notify('Gasto registrado'); void load() }} />}
    </>
  )
}

function CostModal({ period, onClose, onSaved }: { period: string; onClose: () => void; onSaved: () => void }) {
  const [services, setServices] = useState<CatalogService[]>([])
  const [form, setForm] = useState({ serviceId: '', period, category: 'PERSONNEL' as CostCategory, amount: '', description: '' })
  const [error, setError] = useState('')
  useEffect(() => { listPublishedServices().then((p) => { setServices(p.content); setForm((f) => ({ ...f, serviceId: p.content[0]?.id ?? '' })) }).catch(() => setServices([])) }, [])
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try { await addCost({ ...form, amount: Number(form.amount) }); onSaved(); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Registrar gasto" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="cost-form">Guardar</Button></>}>
      <form id="cost-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Servicio<Select required value={form.serviceId} onChange={set('serviceId')}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        <div className="form-grid"><label className="field-label">Mes<Input type="month" required value={form.period} onChange={set('period')} /></label>
          <label className="field-label">Tipo de gasto<Select value={form.category} onChange={set('category')}>{(Object.keys(costCategoryLabels) as CostCategory[]).map((c) => <option key={c} value={c}>{costCategoryLabels[c]}</option>)}</Select></label></div>
        <label className="field-label">Monto (S/)<Input type="number" min="0.01" step="0.01" required value={form.amount} onChange={set('amount')} /></label>
        <label className="field-label">Detalle<Input maxLength={300} value={form.description} onChange={set('description')} /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ Demanda

function Columns({ data, peak }: { data: Bucket[]; peak: string | null }) {
  const max = Math.max(1, ...data.map((d) => d.count))
  return <div className="columns-chart">{data.map((d) => <div key={d.label} title={`${d.label}: ${d.count}`}><span>{d.count || ''}</span><i className={d.label === peak ? 'peak' : ''} style={{ height: `${(d.count / max) * 100}%` }} /><span>{d.label.length > 5 ? d.label.slice(0, 3) : d.label.slice(0, 2)}</span></div>)}</div>
}

function DemandTab() {
  const [days, setDays] = useState(90)
  const [data, setData] = useState<Demand | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { getDemand(days).then((d) => { setData(d); setError('') }).catch((e) => setError(errorText(e))) }, [days])
  const max = Math.max(1, ...(data?.byService.map((s) => s.count) ?? [1]))
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Tickets en el periodo</span><strong>{data?.total ?? 0}</strong><small>Últimos {days} días</small></Card>
        <Card className="report-stat"><span>Día de mayor demanda</span><strong>{data?.peakDay ?? '—'}</strong><small>Conviene reforzar la mesa de ayuda</small></Card>
        <Card className="report-stat"><span>Hora pico</span><strong>{data?.peakHour ?? '—'}</strong><small>Hora de Lima</small></Card>
      </div>
      <div className="two-cols">
        <Card><div className="card-title"><div><h2><BarChart3 size={17} />Por día de la semana</h2><p>Patrón de actividad del negocio</p></div>
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={30}>30 días</option><option value={90}>90 días</option><option value={180}>180 días</option><option value={365}>1 año</option></Select></div>
          {data && <Columns data={data.byWeekday} peak={data.peakDay} />}</Card>
        <Card><div className="card-title"><div><h2>Por hora (horario de atención)</h2><p>De 07:00 a 21:00</p></div></div>{data && <Columns data={data.byHour} peak={data.peakHour} />}</Card>
      </div>
      <div className="two-cols">
        <Card><div className="card-title"><div><h2>Por servicio</h2><p>Qué servicios generan más trabajo</p></div></div>
          <div className="bar-list">{data?.byService.map((s) => <div key={s.label}><span>{s.label}</span><div><i style={{ width: `${(s.count / max) * 100}%` }} /></div><strong>{s.count}</strong></div>)}</div>
          {data?.byService.length === 0 && <p className="muted">Sin tickets en el periodo.</p>}</Card>
        <Card><div className="card-title"><div><h2>Por semana</h2><p>Tendencia: sube en matrícula y en exámenes</p></div></div>{data && <Columns data={data.byWeek} peak={null} />}</Card>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Satisfacción

function SatisfactionTab() {
  const [data, setData] = useState<Satisfaction | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { getSatisfaction().then(setData).catch((e) => setError(errorText(e))) }, [])
  const max = Math.max(1, ...(data?.byRating.map((b) => b.count) ?? [1]))
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Encuestas respondidas</span><strong>{data?.answered ?? 0}</strong><small>Una por ticket resuelto</small></Card>
        <Card className="report-stat"><span>Nota promedio</span><strong>{data?.average ?? '—'} / 5</strong><small>Escala de 1 a 5 estrellas</small></Card>
        <Card className="report-stat"><span>Usuarios satisfechos</span><strong>{data?.satisfiedPercent ?? '—'} %</strong><small>Calificaron con 4 o 5</small></Card>
      </div>
      <div className="two-cols">
        <Card><div className="card-title"><div><h2><Smile size={17} />Distribución de notas</h2><p>Relación con el usuario</p></div></div>
          <div className="bar-list">{data?.byRating.map((b) => <div key={b.label}><span>{b.label}</span><div><i style={{ width: `${(b.count / max) * 100}%` }} /></div><strong>{b.count}</strong></div>)}</div></Card>
        <Card><div className="card-title"><div><h2>Últimos comentarios</h2><p>Lo que dicen los usuarios al cerrar su ticket</p></div></div>
          {data?.latest.length === 0 && <p className="muted">Todavía no hay respuestas.</p>}
          <ul className="history-list">{data?.latest.map((s) => <li key={s.ticketCode}><strong>{'★'.repeat(s.rating)}</strong> {s.comment ?? <span className="muted">Sin comentario</span>}<small>{s.ticketCode} · {s.serviceName} · {formatDateTime(s.answeredAt)}</small></li>)}</ul></Card>
      </div>
    </>
  )
}

/** Aviso para el solicitante: califica los tickets que TI ya resolvió. */
export function SurveyStrip({ notify }: { notify: (message: string) => void }) {
  const [pending, setPending] = useState<PendingSurvey[]>([])
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const load = () => pendingSurveys().then(setPending).catch(() => setPending([]))
  useEffect(() => { void load() }, [])
  const current = pending[0]
  if (!current) return null
  const send = async () => {
    try { await answerSurvey(current.ticketId, rating, comment); notify('¡Gracias por tu respuesta!'); setRating(0); setComment(''); void load() } catch (e) { notify(errorText(e)) }
  }
  return (
    <div className="survey-strip">
      <span>¿Cómo te atendimos en <strong>{current.code}</strong> ({current.serviceName})?</span>
      <span className="stars">{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} className={n <= rating ? 'on' : ''} aria-label={`${n} estrellas`} onClick={() => setRating(n)}>★</button>)}</span>
      <Input maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comentario (opcional)" />
      <Button disabled={rating === 0} onClick={() => void send()}>Enviar</Button>
      {pending.length > 1 && <small className="muted">{pending.length - 1} más por calificar</small>}
    </div>
  )
}
