import { useEffect, useState, type FormEvent } from 'react'
import { Gauge, LifeBuoy, Pencil, Plus, Star, Truck } from 'lucide-react'
import { Badge, Button, Card, Input, Modal, PageHeader, Progress, Select, Textarea } from '../components/ui'
import { listPublishedServices, type CatalogService } from '../services/catalogService'
import { formatDateTime } from '../services/ticketService'
import type { Role } from '../types'
import {
  capacityLevelLabels, continuityResultLabels, createCapacity, createSupplier, evaluateSupplier, listCapacity, listPlans, listSuppliers, money,
  recordCapacity, recordContinuityTest, savePlan, supplierStatusLabels, updateSupplier,
  type CapacityResource, type ContinuityPlan, type ContinuityTest, type Supplier,
} from '../services/managementService'

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la operación.')
const today = () => new Date().toISOString().slice(0, 10)

function useServices() {
  const [services, setServices] = useState<CatalogService[]>([])
  useEffect(() => { listPublishedServices().then((page) => setServices(page.content)).catch(() => setServices([])) }, [])
  return services
}

type Tab = 'proveedores' | 'capacidad' | 'continuidad'

export function DesignPage({ role, notify }: { role: Role; notify: (message: string) => void }) {
  const [tab, setTab] = useState<Tab>('capacidad')
  const head = role === 'administrador'
  return (
    <>
      <PageHeader eyebrow="Diseño del servicio" title="Proveedores, capacidad y continuidad"
        description="Lo que hay que prever para que cada servicio funcione: quién lo provee, cuánto aguanta y cómo se recupera si falla." />
      <div className="admin-tabs">
        {([['capacidad', 'Capacidad'], ['continuidad', 'Continuidad'], ['proveedores', 'Proveedores']] as [Tab, string][]).map(([key, label]) =>
          <Button key={key} variant={tab === key ? 'primary' : 'secondary'} onClick={() => setTab(key)}>{label}</Button>)}
      </div>
      {tab === 'proveedores' && <SuppliersTab head={head} notify={notify} />}
      {tab === 'capacidad' && <CapacityTab head={head} notify={notify} />}
      {tab === 'continuidad' && <ContinuityTab head={head} notify={notify} />}
    </>
  )
}

// ------------------------------------------------------------------ Proveedores

function SuppliersTab({ head, notify }: { head: boolean; notify: (message: string) => void }) {
  const [items, setItems] = useState<Supplier[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const [evaluating, setEvaluating] = useState<Supplier | null>(null)
  const load = () => listSuppliers().then((data) => { setItems(data); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  const active = items.filter((s) => s.status === 'ACTIVE')
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Proveedores vigentes</span><strong>{active.length}</strong><small>{items.length} registrados</small></Card>
        <Card className="report-stat"><span>Contratos por vencer</span><strong>{active.filter((s) => s.daysToExpire <= 60).length}</strong><small>En los próximos 60 días</small></Card>
        <Card className="report-stat"><span>Gasto anual contratado</span><strong>{money(active.reduce((sum, s) => sum + Number(s.annualCost), 0))}</strong><small>Solo contratos vigentes</small></Card>
        <Card className="report-stat"><span>Nota promedio</span><strong>{avg(items.map((s) => s.score))}</strong><small>Calidad, puntualidad y soporte (1 a 5)</small></Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2><Truck size={17} />Proveedores y contratos</h2><p>Cada contrato dice qué se recibe y en qué condiciones; la evaluación periódica muestra si se cumple.</p></div>
          {head && <Button onClick={() => setEditing('new')}><Plus size={16} />Nuevo proveedor</Button>}</div>
        <div className="table-scroll"><table>
          <thead><tr><th>Proveedor</th><th>Servicio</th><th>Contrato</th><th>Costo anual</th><th>Evaluación</th><th></th></tr></thead>
          <tbody>{items.map((s) => (
            <tr key={s.id}>
              <td><strong>{s.code} · {s.name}</strong><span>{s.supplied}</span>{s.agreedTerms && <span className="muted">{s.agreedTerms}</span>}</td>
              <td>{s.serviceName ?? '—'}</td>
              <td><Badge tone={supplierStatusLabels[s.status].tone}>{supplierStatusLabels[s.status].text}</Badge>
                <span>{s.contractStart} al {s.contractEnd}</span>
                {s.status === 'ACTIVE' && <span className={s.daysToExpire <= 60 ? 'error-text' : 'muted'}>{s.daysToExpire < 0 ? 'Vencido' : `Vence en ${s.daysToExpire} días`}</span>}</td>
              <td>{money(s.annualCost)}</td>
              <td>{s.score == null ? <span className="muted">Sin evaluar</span> : <><strong>{s.score} / 5</strong><span>{s.evaluations.length} periodo(s)</span></>}</td>
              <td>{head && <div className="row-actions"><Button variant="ghost" onClick={() => setEditing(s)}><Pencil size={15} />Editar</Button><Button variant="ghost" onClick={() => setEvaluating(s)}><Star size={15} />Evaluar</Button></div>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
      {editing && <SupplierModal supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(m) => { notify(m); void load() }} />}
      {evaluating && <EvaluationModal supplier={evaluating} onClose={() => setEvaluating(null)} onSaved={() => { notify('Evaluación registrada'); void load() }} />}
    </>
  )
}

const avg = (values: (number | null)[]) => {
  const list = values.filter((v): v is number => v != null).map(Number)
  return list.length === 0 ? '—' : (list.reduce((a, b) => a + b, 0) / list.length).toFixed(1)
}

function SupplierModal({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: (message: string) => void }) {
  const services = useServices()
  const [form, setForm] = useState({
    name: supplier?.name ?? '', supplied: supplier?.supplied ?? '', serviceId: supplier?.serviceId ?? '', contactName: supplier?.contactName ?? '',
    contactEmail: supplier?.contactEmail ?? '', contractStart: supplier?.contractStart ?? today(), contractEnd: supplier?.contractEnd ?? '',
    annualCost: supplier ? String(supplier.annualCost) : '', agreedTerms: supplier?.agreedTerms ?? '', status: supplier?.status ?? 'ACTIVE' as Supplier['status'],
  })
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const body = { ...form, serviceId: form.serviceId || null, contactEmail: form.contactEmail || null, annualCost: Number(form.annualCost || 0), version: supplier?.version }
    try {
      if (supplier) { await updateSupplier(supplier.id, body); onSaved(`${supplier.code} actualizado`) } else { const saved = await createSupplier(body); onSaved(`${saved.code} registrado`) }
      onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={supplier ? `Editar ${supplier.code}` : 'Nuevo proveedor'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="supplier-form">Guardar</Button></>}>
      <form id="supplier-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Nombre<Input required maxLength={160} value={form.name} onChange={set('name')} /></label>
        <label className="field-label">Qué provee<Input required maxLength={300} value={form.supplied} onChange={set('supplied')} placeholder="Ej. Enlace de internet de 500 Mbps" /></label>
        <label className="field-label">Servicio que apoya<Select value={form.serviceId} onChange={set('serviceId')}><option value="">Ninguno en particular</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        <div className="form-grid"><label className="field-label">Contacto<Input maxLength={120} value={form.contactName} onChange={set('contactName')} /></label><label className="field-label">Correo del contacto<Input type="email" maxLength={254} value={form.contactEmail} onChange={set('contactEmail')} /></label></div>
        <div className="form-grid"><label className="field-label">Inicio del contrato<Input type="date" required value={form.contractStart} onChange={set('contractStart')} /></label><label className="field-label">Fin del contrato<Input type="date" required value={form.contractEnd} onChange={set('contractEnd')} /></label></div>
        <div className="form-grid"><label className="field-label">Costo anual (S/)<Input type="number" min="0" step="0.01" required value={form.annualCost} onChange={set('annualCost')} /></label>
          <label className="field-label">Estado<Select value={form.status} onChange={set('status')}>{(Object.keys(supplierStatusLabels) as Supplier['status'][]).map((s) => <option key={s} value={s}>{supplierStatusLabels[s].text}</option>)}</Select></label></div>
        <label className="field-label">Condiciones acordadas<Textarea rows={2} maxLength={1000} value={form.agreedTerms} onChange={set('agreedTerms')} placeholder="Ej. Atención de caídas en 4 horas" /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function EvaluationModal({ supplier, onClose, onSaved }: { supplier: Supplier; onClose: () => void; onSaved: () => void }) {
  const year = new Date().getFullYear()
  const [form, setForm] = useState({ period: `${year}-S${new Date().getMonth() < 6 ? 1 : 2}`, quality: 4, punctuality: 4, support: 4, note: '' })
  const [error, setError] = useState('')
  const save = async () => { try { await evaluateSupplier(supplier.id, form); onSaved(); onClose() } catch (e) { setError(errorText(e)) } }
  const score = (key: 'quality' | 'punctuality' | 'support', label: string) => (
    <label className="field-label">{label}<Select value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}</option>)}</Select></label>
  )
  return (
    <Modal open onClose={onClose} title={`Evaluar a ${supplier.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => void save()}>Registrar</Button></>}>
      <div className="account-form">
        <label className="field-label">Periodo<Input maxLength={20} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} /></label>
        <div className="form-grid">{score('quality', 'Calidad')}{score('punctuality', 'Puntualidad')}{score('support', 'Soporte')}</div>
        <label className="field-label">Observación<Textarea rows={2} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        {supplier.evaluations.length > 0 && <p className="muted">Anteriores: {supplier.evaluations.map((e) => `${e.period} (${e.average})`).join(', ')}</p>}
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ Capacidad

function CapacityTab({ head, notify }: { head: boolean; notify: (message: string) => void }) {
  const [items, setItems] = useState<CapacityResource[]>([])
  const [error, setError] = useState('')
  const [measuring, setMeasuring] = useState<CapacityResource | null>(null)
  const [creating, setCreating] = useState(false)
  const load = () => listCapacity().then((data) => { setItems(data); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Recursos vigilados</span><strong>{items.length}</strong><small>Con su límite y su uso actual</small></Card>
        <Card className="report-stat"><span>Cerca del límite</span><strong>{items.filter((i) => i.level === 'WARNING').length}</strong><small>Pasaron su umbral de alerta</small></Card>
        <Card className="report-stat"><span>Saturados</span><strong>{items.filter((i) => i.level === 'SATURATED').length}</strong><small>Al 100 % o más</small></Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2><Gauge size={17} />Capacidad de los recursos</h2><p>Cuando el uso pasa el umbral (80 % por defecto) hay que ampliar antes de que el servicio se degrade.</p></div>
          {head && <Button onClick={() => setCreating(true)}><Plus size={16} />Nuevo recurso</Button>}</div>
        <div className="table-scroll"><table>
          <thead><tr><th>Recurso</th><th>Uso actual</th><th>Nivel</th><th>Últimas mediciones</th><th></th></tr></thead>
          <tbody>{items.map((r) => (
            <tr key={r.id}>
              <td><strong>{r.name}</strong><span>{r.serviceName ?? '—'} · umbral {r.thresholdPercent} %</span></td>
              <td><strong>{Number(r.currentUsage)} / {Number(r.capacity)} {r.unit}</strong><Progress value={Math.min(100, Number(r.usagePercent))} tone={r.level === 'OK' ? 'mint' : 'pink'} /><span>{r.usagePercent} %</span></td>
              <td><Badge tone={capacityLevelLabels[r.level].tone}>{capacityLevelLabels[r.level].text}</Badge></td>
              <td><div className="sparkline mini">{[...r.readings].reverse().map((x, i) => <i key={i} title={`${x.usage} ${r.unit} · ${formatDateTime(x.recordedAt)}`} style={{ height: `${Math.min(100, (Number(x.usage) / Number(x.capacity)) * 100)}%` }} />)}</div></td>
              <td><Button variant="ghost" onClick={() => setMeasuring(r)}><Plus size={15} />Registrar uso</Button></td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
      {measuring && <ReadingModal resource={measuring} onClose={() => setMeasuring(null)} onSaved={(r) => { notify(`${r.name}: ${r.usagePercent} % (${capacityLevelLabels[r.level].text})`); void load() }} />}
      {creating && <CapacityModal onClose={() => setCreating(false)} onSaved={() => { notify('Recurso registrado'); void load() }} />}
    </>
  )
}

function ReadingModal({ resource, onClose, onSaved }: { resource: CapacityResource; onClose: () => void; onSaved: (r: CapacityResource) => void }) {
  const [usage, setUsage] = useState(String(resource.currentUsage))
  const [capacity, setCapacity] = useState(String(resource.capacity))
  const [error, setError] = useState('')
  const save = async () => {
    try { onSaved(await recordCapacity(resource.id, Number(usage), Number(capacity) === Number(resource.capacity) ? null : Number(capacity))); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={`Medición: ${resource.name}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => void save()}>Registrar</Button></>}>
      <div className="account-form">
        <div className="form-grid">
          <label className="field-label">Uso medido ({resource.unit})<Input type="number" min="0" step="0.01" value={usage} onChange={(e) => setUsage(e.target.value)} /></label>
          <label className="field-label">Capacidad ({resource.unit})<Input type="number" min="0.01" step="0.01" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></label>
        </div>
        <p className="muted">Cambia la capacidad solo si se amplió o redujo el recurso.</p>
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}

function CapacityModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const services = useServices()
  const [form, setForm] = useState({ name: '', serviceId: '', unit: '', capacity: '', currentUsage: '0', thresholdPercent: '80' })
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await createCapacity({ name: form.name, serviceId: form.serviceId || null, unit: form.unit, capacity: Number(form.capacity), currentUsage: Number(form.currentUsage), thresholdPercent: Number(form.thresholdPercent) })
      onSaved(); onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Nuevo recurso de capacidad" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="capacity-form">Guardar</Button></>}>
      <form id="capacity-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Recurso<Input required maxLength={160} value={form.name} onChange={set('name')} placeholder="Ej. Licencias de Office" /></label>
        <label className="field-label">Servicio<Select value={form.serviceId} onChange={set('serviceId')}><option value="">Ninguno</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        <div className="form-grid"><label className="field-label">Unidad<Input required maxLength={30} value={form.unit} onChange={set('unit')} placeholder="usuarios, GB, Mbps" /></label><label className="field-label">Capacidad<Input type="number" min="0.01" step="0.01" required value={form.capacity} onChange={set('capacity')} /></label></div>
        <div className="form-grid"><label className="field-label">Uso actual<Input type="number" min="0" step="0.01" required value={form.currentUsage} onChange={set('currentUsage')} /></label><label className="field-label">Umbral de alerta (%)<Input type="number" min="1" max="100" required value={form.thresholdPercent} onChange={set('thresholdPercent')} /></label></div>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ Continuidad

function ContinuityTab({ head, notify }: { head: boolean; notify: (message: string) => void }) {
  const [plans, setPlans] = useState<ContinuityPlan[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<ContinuityPlan | 'new' | null>(null)
  const [testing, setTesting] = useState<ContinuityPlan | null>(null)
  const load = () => listPlans().then((data) => { setPlans(data); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <Card className="table-card">
        <div className="card-title"><div><h2><LifeBuoy size={17} />Planes de continuidad</h2><p>RTO: tiempo máximo para recuperar el servicio. RPO: cuántas horas de datos se pueden perder como máximo.</p></div>
          {head && <Button onClick={() => setEditing('new')}><Plus size={16} />Nuevo plan</Button>}</div>
        <div className="table-scroll"><table>
          <thead><tr><th>Servicio</th><th>RTO / RPO</th><th>Respaldo</th><th>Última prueba</th><th></th></tr></thead>
          <tbody>{plans.map((p) => (
            <tr key={p.id}>
              <td><strong>{p.serviceName}</strong><span>{p.strategy}</span><span className="muted">Responsable: {p.responsible}</span></td>
              <td><strong>{Number(p.rtoHours)} h / {Number(p.rpoHours)} h</strong></td>
              <td>{p.backupFrequency}</td>
              <td>{p.tests.length === 0 ? <span className="error-text">Nunca probado</span> : <>
                <Badge tone={continuityResultLabels[p.tests[0].result].tone}>{continuityResultLabels[p.tests[0].result].text}</Badge>
                <span>{p.tests[0].testedOn} · {p.tests[0].recoveryMinutes} min {p.tests[0].withinRto ? '(dentro del RTO)' : '(fuera del RTO)'}</span></>}</td>
              <td><div className="row-actions">{head && <Button variant="ghost" onClick={() => setEditing(p)}><Pencil size={15} />Editar</Button>}<Button variant="ghost" onClick={() => setTesting(p)}><Plus size={15} />Registrar prueba</Button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
      {plans.filter((p) => p.tests.length > 0).length > 0 && <Card className="table-card">
        <div className="card-title"><div><h2>Historial de pruebas</h2><p>Probar el plan es la única forma de saber si de verdad funciona.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>Fecha</th><th>Servicio</th><th>Escenario</th><th>Resultado</th><th>Recuperación</th></tr></thead>
          <tbody>{plans.flatMap((p) => p.tests.map((t) => ({ ...t, service: p.serviceName }))).sort((a, b) => b.testedOn.localeCompare(a.testedOn)).map((t) => (
            <tr key={t.id}><td>{t.testedOn}</td><td>{t.service}</td><td>{t.scenario}{t.note && <span className="muted">{t.note}</span>}</td>
              <td><Badge tone={continuityResultLabels[t.result].tone}>{continuityResultLabels[t.result].text}</Badge></td>
              <td>{t.recoveryMinutes} min <span className={t.withinRto ? 'muted' : 'error-text'}>{t.withinRto ? 'Dentro del RTO' : 'Fuera del RTO'}</span></td></tr>))}</tbody>
        </table></div>
      </Card>}
      {editing && <PlanModal plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { notify('Plan guardado'); void load() }} />}
      {testing && <ContinuityTestModal plan={testing} onClose={() => setTesting(null)} onSaved={() => { notify('Prueba registrada'); void load() }} />}
    </>
  )
}

function PlanModal({ plan, onClose, onSaved }: { plan: ContinuityPlan | null; onClose: () => void; onSaved: () => void }) {
  const services = useServices()
  const [form, setForm] = useState({
    serviceId: plan?.serviceId ?? '', rtoHours: plan ? String(plan.rtoHours) : '', rpoHours: plan ? String(plan.rpoHours) : '',
    backupFrequency: plan?.backupFrequency ?? '', strategy: plan?.strategy ?? '', recoverySteps: plan?.recoverySteps ?? '', responsible: plan?.responsible ?? 'Jefatura de TI',
  })
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try { await savePlan({ ...form, rtoHours: Number(form.rtoHours), rpoHours: Number(form.rpoHours), version: plan?.version }); onSaved(); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={plan ? `Plan de ${plan.serviceName}` : 'Nuevo plan de continuidad'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="plan-form">Guardar</Button></>}>
      <form id="plan-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Servicio<Select required disabled={plan != null} value={form.serviceId} onChange={set('serviceId')}><option value="">Elige un servicio</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        <div className="form-grid"><label className="field-label">RTO (horas)<Input type="number" min="0.1" step="0.1" required value={form.rtoHours} onChange={set('rtoHours')} /></label><label className="field-label">RPO (horas)<Input type="number" min="0" step="0.1" required value={form.rpoHours} onChange={set('rpoHours')} /></label></div>
        <label className="field-label">Frecuencia de respaldo<Input required maxLength={80} value={form.backupFrequency} onChange={set('backupFrequency')} placeholder="Ej. Diaria a las 02:00" /></label>
        <label className="field-label">Estrategia de recuperación<Textarea required rows={2} maxLength={1000} value={form.strategy} onChange={set('strategy')} /></label>
        <label className="field-label">Pasos de recuperación<Textarea required rows={5} maxLength={4000} value={form.recoverySteps} onChange={set('recoverySteps')} /></label>
        <label className="field-label">Responsable<Input required maxLength={120} value={form.responsible} onChange={set('responsible')} /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function ContinuityTestModal({ plan, onClose, onSaved }: { plan: ContinuityPlan; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ testedOn: today(), scenario: '', result: 'PASSED' as ContinuityTest['result'], recoveryMinutes: '', note: '' })
  const [error, setError] = useState('')
  const save = async () => {
    try { await recordContinuityTest(plan.id, { ...form, recoveryMinutes: Number(form.recoveryMinutes) }); onSaved(); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={`Prueba del plan: ${plan.serviceName}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => void save()} disabled={!form.scenario || form.recoveryMinutes === ''}>Registrar</Button></>}>
      <div className="account-form">
        <pre className="steps-box">{plan.recoverySteps}</pre>
        <div className="form-grid"><label className="field-label">Fecha<Input type="date" max={today()} value={form.testedOn} onChange={(e) => setForm({ ...form, testedOn: e.target.value })} /></label>
          <label className="field-label">Resultado<Select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value as ContinuityTest['result'] })}>{(Object.keys(continuityResultLabels) as ContinuityTest['result'][]).map((r) => <option key={r} value={r}>{continuityResultLabels[r].text}</option>)}</Select></label></div>
        <label className="field-label">Escenario simulado<Input maxLength={300} value={form.scenario} onChange={(e) => setForm({ ...form, scenario: e.target.value })} placeholder="Ej. Caída del servidor principal" /></label>
        <label className="field-label">Minutos que tomó recuperar (RTO: {Number(plan.rtoHours) * 60} min)<Input type="number" min="0" value={form.recoveryMinutes} onChange={(e) => setForm({ ...form, recoveryMinutes: e.target.value })} /></label>
        <label className="field-label">Observación<Textarea rows={2} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}
