import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Boxes, Check, GitBranch, Link2, Pencil, Plus, Rocket, RotateCcw, ShieldCheck, Undo2, X } from 'lucide-react'
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Textarea } from '../components/ui'
import { listPublishedServices, type CatalogService } from '../services/catalogService'
import { formatDateTime } from '../services/ticketService'
import type { Role } from '../types'
import {
  addReleaseTest, assessChange, changeStatusLabels, changeTypeLabels, ciStatusLabels, ciTypeLabels, createCi, createRelease, decideChange,
  deployRelease, implementChange, listChanges, listCis, listReleases, recordTestResult, registerChange, relateCi, relationLabels,
  releaseStatusLabels, reviewChange, riskLabels, rollbackRelease, scheduleChange, testTypeLabels, unrelateCi, updateCi,
  type Change, type ChangeType, type CiStatus, type CiType, type ConfigurationItem, type Relation, type Release, type Risk, type TestType,
} from '../services/transitionService'

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la operación.')

function useServices() {
  const [services, setServices] = useState<CatalogService[]>([])
  useEffect(() => { listPublishedServices().then((page) => setServices(page.content)).catch(() => setServices([])) }, [])
  return services
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="detail-callout"><small className="muted">{label}</small><p>{children}</p></div>
}

// ------------------------------------------------------------------ Cambios y versiones

export function ChangesPage({ role, notify }: { role: Role; notify: (message: string) => void }) {
  const [tab, setTab] = useState<'cambios' | 'versiones'>('cambios')
  const [changes, setChanges] = useState<Change[]>([])
  const [releases, setReleases] = useState<Release[]>([])
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [creatingRelease, setCreatingRelease] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)

  const load = () => Promise.all([listChanges(), listReleases()])
    .then(([c, r]) => { setChanges(c); setReleases(r); setError('') })
    .catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])

  const open = changes.filter((item) => !['CLOSED', 'REJECTED'].includes(item.status))
  const pendingCab = changes.filter((item) => item.status === 'ASSESSED' || (item.status === 'REGISTERED' && item.changeType === 'EMERGENCY'))
  const success = changes.filter((item) => item.status === 'IMPLEMENTED' || (item.status === 'CLOSED' && item.implementedAt && !item.implementationNote?.startsWith('Revertido')))
  const failed = changes.filter((item) => item.status === 'FAILED')
  const current = changes.find((item) => item.id === selected) ?? null

  return (
    <>
      <PageHeader eyebrow="Transición del servicio" title="Cambios y versiones" description="Solicitudes de cambio con evaluación y aprobación, versiones probadas antes de desplegarse."
        action={<div className="header-actions"><Button variant="secondary" onClick={() => setCreatingRelease(true)}><GitBranch size={16} />Nueva versión</Button><Button onClick={() => setCreating(true)}><Plus size={17} />Solicitar cambio</Button></div>} />
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Cambios abiertos</span><strong>{open.length}</strong><small>Sin cerrar ni rechazar</small></Card>
        <Card className="report-stat"><span>Esperan decisión del CAB</span><strong>{pendingCab.length}</strong><small>Evaluados o de emergencia</small></Card>
        <Card className="report-stat"><span>Implementados con éxito</span><strong>{success.length}</strong><small>Incluye los ya revisados</small></Card>
        <Card className="report-stat"><span>Cambios fallidos</span><strong>{failed.length}</strong><small>Se aplicó el plan de reversa</small></Card>
      </div>
      <div className="admin-tabs">
        <Button variant={tab === 'cambios' ? 'primary' : 'secondary'} onClick={() => setTab('cambios')}>Cambios (RFC)</Button>
        <Button variant={tab === 'versiones' ? 'primary' : 'secondary'} onClick={() => setTab('versiones')}>Versiones y despliegues</Button>
      </div>
      {tab === 'cambios' && (
        <Card className="table-card">
          <div className="card-title"><div><h2>Solicitudes de cambio</h2><p>Registrado → Evaluado → Aprobado → Programado → Implementado → Cerrado con revisión</p></div></div>
          <div className="table-scroll"><table>
            <thead><tr><th>Cambio</th><th>Tipo</th><th>Servicio</th><th>Riesgo</th><th>Estado</th><th>Ventana</th></tr></thead>
            <tbody>{changes.map((item) => (
              <tr key={item.id} onClick={() => setSelected(item.id)} style={{ cursor: 'pointer' }}>
                <td><strong>{item.code} · {item.title}</strong><span>Solicitado por {item.requestedBy ?? '—'} · {formatDateTime(item.createdAt)}</span></td>
                <td>{changeTypeLabels[item.changeType].text}</td>
                <td>{item.serviceName}{item.ciName && <span>{item.ciName}</span>}</td>
                <td>{item.risk ? <Badge tone={riskLabels[item.risk].tone}>{riskLabels[item.risk].text}</Badge> : '—'}</td>
                <td><Badge tone={changeStatusLabels[item.status].tone}>{changeStatusLabels[item.status].text}</Badge></td>
                <td>{item.scheduledStart ? formatDateTime(item.scheduledStart) : '—'}</td>
              </tr>
            ))}</tbody>
          </table>{changes.length === 0 && <div className="empty-state"><GitBranch size={24} /><strong>Sin cambios registrados</strong><span>Toda modificación a un servicio pasa por una solicitud de cambio.</span></div>}</div>
        </Card>
      )}
      {tab === 'versiones' && <ReleasesList releases={releases} notify={notify} onChanged={load} />}
      {creating && <ChangeModal onClose={() => setCreating(false)} onSaved={(code) => { notify(`Cambio ${code} registrado`); void load() }} />}
      {creatingRelease && <ReleaseModal changes={changes} onClose={() => setCreatingRelease(false)} onSaved={(code) => { notify(`Versión ${code} creada`); setTab('versiones'); void load() }} />}
      {current && <ChangeDetail change={current} canApprove={role === 'administrador'} onClose={() => setSelected(null)} onChanged={(message) => { notify(message); void load() }} />}
    </>
  )
}

function ChangeDetail({ change, canApprove, onClose, onChanged }: { change: Change; canApprove: boolean; onClose: () => void; onChanged: (message: string) => void }) {
  const [risk, setRisk] = useState<Risk>('MEDIUM')
  const [text, setText] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState('')
  const run = async (action: () => Promise<unknown>, message: string) => {
    setError('')
    try { await action(); setText(''); onChanged(message) } catch (e) { setError(errorText(e)) }
  }
  const s = change.status
  const canDecide = canApprove && (s === 'ASSESSED' || (s === 'REGISTERED' && change.changeType === 'EMERGENCY'))
  return (
    <Modal open onClose={onClose} title={`${change.code} · ${change.title}`}>
      <div className="badge-row">
        <Badge tone={changeStatusLabels[s].tone}>{changeStatusLabels[s].text}</Badge>
        <Badge tone="blue">{changeTypeLabels[change.changeType].text}</Badge>
        {change.risk && <Badge tone={riskLabels[change.risk].tone}>Riesgo {riskLabels[change.risk].text.toLowerCase()}</Badge>}
        {change.releaseCode && <Badge tone="lavender">{change.releaseCode}</Badge>}
      </div>
      <div className="detail-grid">
        <Field label="Servicio y elemento afectado">{change.serviceName}{change.ciName ? ` · ${change.ciName}` : ''}</Field>
        <Field label="Motivo">{change.reason}</Field>
      </div>
      <Field label="Descripción">{change.description}</Field>
      <div className="detail-grid">
        <Field label="Plan de implementación">{change.implementationPlan}</Field>
        <Field label="Plan de reversa">{change.rollbackPlan}</Field>
      </div>
      {change.testPlan && <Field label="Plan de pruebas">{change.testPlan}</Field>}
      {change.impactAssessment && <Field label={`Evaluación de impacto (${change.assessedBy ?? 'TI'})`}>{change.impactAssessment}</Field>}
      {change.decisionNote && <Field label={`Decisión del CAB (${change.decidedBy ?? '—'})`}>{change.decisionNote}</Field>}
      {change.scheduledStart && <Field label="Ventana programada">{formatDateTime(change.scheduledStart)} a {formatDateTime(change.scheduledEnd!)}</Field>}
      {change.implementationNote && <Field label="Resultado de la implementación">{change.implementationNote}</Field>}
      {change.reviewNote && <Field label="Revisión posterior (PIR)">{change.reviewNote}</Field>}

      {s === 'REGISTERED' && change.changeType !== 'STANDARD' && (
        <div className="section-box"><strong>Evaluar el cambio</strong>
          <label className="field-label">Riesgo<Select value={risk} onChange={(e) => setRisk(e.target.value as Risk)}>{(Object.keys(riskLabels) as Risk[]).map((r) => <option key={r} value={r}>{riskLabels[r].text}</option>)}</Select></label>
          <label className="field-label">Impacto: a quién afecta, cuánto tiempo y qué puede salir mal<Textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <Button disabled={!text.trim()} onClick={() => void run(() => assessChange(change.id, risk, text), `${change.code} evaluado`)}><ShieldCheck size={16} />Guardar evaluación</Button>
        </div>
      )}
      {canDecide && (
        <div className="section-box"><strong>Decisión del Comité de Cambios (CAB)</strong>
          <label className="field-label">Observación (obligatoria si se rechaza)<Textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <div className="header-actions"><Button onClick={() => void run(() => decideChange(change.id, true, text), `${change.code} aprobado`)}><Check size={16} />Aprobar</Button><Button variant="danger" onClick={() => void run(() => decideChange(change.id, false, text), `${change.code} rechazado`)}><X size={16} />Rechazar</Button></div>
        </div>
      )}
      {!canApprove && (s === 'ASSESSED') && <p className="muted">Espera la decisión de la Jefatura de TI (CAB).</p>}
      {(s === 'APPROVED' || s === 'SCHEDULED') && (
        <div className="section-box"><strong>{s === 'APPROVED' ? 'Programar la ventana de cambio' : 'Reprogramar'}</strong>
          <div className="form-grid"><label className="field-label">Inicio<Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label><label className="field-label">Fin<Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></label></div>
          <Button variant="secondary" disabled={!start || !end} onClick={() => void run(() => scheduleChange(change.id, new Date(start).toISOString(), new Date(end).toISOString()), `${change.code} programado`)}>Programar</Button>
          <label className="field-label">Resultado de la implementación<Textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Qué se hizo y cómo quedó el servicio" /></label>
          <div className="header-actions"><Button disabled={!text.trim()} onClick={() => void run(() => implementChange(change.id, true, text), `${change.code} implementado`)}><Check size={16} />Implementado con éxito</Button><Button variant="danger" disabled={!text.trim()} onClick={() => void run(() => implementChange(change.id, false, text), `${change.code} marcado como fallido`)}><Undo2 size={16} />Falló, se revirtió</Button></div>
        </div>
      )}
      {(s === 'IMPLEMENTED' || s === 'FAILED' || s === 'REJECTED') && (
        <div className="section-box"><strong>Revisión posterior a la implementación (PIR)</strong>
          <label className="field-label">¿Se logró el objetivo? ¿Qué se aprendió?<Textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></label>
          <Button disabled={!text.trim()} onClick={() => void run(() => reviewChange(change.id, text), `${change.code} cerrado`)}>Cerrar el cambio</Button>
        </div>
      )}
      {error && <div className="error-note">{error}</div>}
    </Modal>
  )
}

function ChangeModal({ onClose, onSaved }: { onClose: () => void; onSaved: (code: string) => void }) {
  const services = useServices()
  const [cis, setCis] = useState<ConfigurationItem[]>([])
  const [form, setForm] = useState({ title: '', description: '', reason: '', changeType: 'NORMAL' as ChangeType, serviceId: '', ciId: '', implementationPlan: '', rollbackPlan: '', testPlan: '' })
  const [error, setError] = useState('')
  useEffect(() => { listCis().then(setCis).catch(() => setCis([])) }, [])
  useEffect(() => { if (!form.serviceId && services[0]) setForm((f) => ({ ...f, serviceId: services[0].id })) }, [services])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = await registerChange({ ...form, ciId: form.ciId || undefined, testPlan: form.testPlan || undefined })
      onSaved(saved.code); onClose()
    } catch (e) { setError(errorText(e)) }
  }
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  return (
    <Modal open onClose={onClose} title="Solicitud de cambio (RFC)" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="change-form">Registrar</Button></>}>
      <form id="change-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Título<Input required maxLength={160} value={form.title} onChange={set('title')} placeholder="Ej. Actualizar Moodle a la versión 4.4" /></label>
        <div className="form-grid">
          <label className="field-label">Tipo de cambio<Select value={form.changeType} onChange={set('changeType')}>{(Object.keys(changeTypeLabels) as ChangeType[]).map((t) => <option key={t} value={t}>{changeTypeLabels[t].text}</option>)}</Select></label>
          <label className="field-label">Servicio<Select value={form.serviceId} onChange={set('serviceId')}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        </div>
        <p className="muted">{changeTypeLabels[form.changeType].hint}</p>
        <label className="field-label">Elemento de configuración afectado (opcional)<Select value={form.ciId} onChange={set('ciId')}><option value="">Ninguno</option>{cis.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</Select></label>
        <label className="field-label">Descripción<Textarea required rows={2} maxLength={4000} value={form.description} onChange={set('description')} /></label>
        <label className="field-label">Motivo (por qué se necesita)<Textarea required rows={2} maxLength={1000} value={form.reason} onChange={set('reason')} /></label>
        <label className="field-label">Plan de implementación<Textarea required rows={2} maxLength={2000} value={form.implementationPlan} onChange={set('implementationPlan')} /></label>
        <label className="field-label">Plan de reversa (cómo volver atrás si falla)<Textarea required rows={2} maxLength={2000} value={form.rollbackPlan} onChange={set('rollbackPlan')} /></label>
        <label className="field-label">Plan de pruebas (opcional)<Textarea rows={2} maxLength={2000} value={form.testPlan} onChange={set('testPlan')} /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function ReleasesList({ releases, notify, onChanged }: { releases: Release[]; notify: (message: string) => void; onChanged: () => void }) {
  const [error, setError] = useState('')
  const [test, setTest] = useState<Record<string, { name: string; testType: TestType; expectedResult: string }>>({})
  const run = async (action: () => Promise<unknown>, message: string) => {
    setError('')
    try { await action(); notify(message); onChanged() } catch (e) { setError(errorText(e)) }
  }
  if (releases.length === 0) return <Card><div className="empty-state"><Rocket size={24} /><strong>Sin versiones</strong><span>Agrupa cambios aprobados en una versión, pruébala y despliégala.</span></div></Card>
  return (
    <>
      {error && <div className="error-note">{error}</div>}
      <div className="problem-list">{releases.map((release) => {
        const draft = test[release.id] ?? { name: '', testType: 'FUNCTIONAL' as TestType, expectedResult: '' }
        const passed = release.tests.filter((t) => t.result === 'PASSED').length
        return (
          <Card key={release.id}>
            <div className="card-title"><div><h2>{release.code} · {release.name} <small className="muted">v{release.versionLabel}</small></h2><p>{release.serviceName}{release.plannedDate ? ` · planificada para ${release.plannedDate}` : ''}{release.changeCodes.length ? ` · cambios: ${release.changeCodes.join(', ')}` : ''}</p></div><Badge tone={releaseStatusLabels[release.status].tone}>{releaseStatusLabels[release.status].text}</Badge></div>
            <p className="muted">Validación y pruebas: {passed} de {release.tests.length} aprobadas. La versión solo se despliega cuando todas pasan.</p>
            <div className="table-scroll"><table>
              <thead><tr><th>Prueba</th><th>Tipo</th><th>Resultado esperado</th><th>Resultado</th><th></th></tr></thead>
              <tbody>{release.tests.map((t) => (
                <tr key={t.id}>
                  <td><strong>{t.name}</strong>{t.observation && <span>{t.observation}</span>}</td>
                  <td>{testTypeLabels[t.testType]}</td>
                  <td>{t.expectedResult ?? '—'}</td>
                  <td><Badge tone={t.result === 'PASSED' ? 'mint' : t.result === 'FAILED' ? 'danger' : 'neutral'}>{t.result === 'PASSED' ? 'Aprobada' : t.result === 'FAILED' ? 'Fallida' : 'Pendiente'}</Badge></td>
                  <td>{(release.status === 'TESTING' || release.status === 'READY') && <div className="row-actions">
                    <Button variant="ghost" onClick={() => void run(() => recordTestResult(release.id, t.id, 'PASSED', ''), 'Prueba aprobada')}><Check size={15} />Pasó</Button>
                    <Button variant="ghost" onClick={() => { const why = window.prompt('¿Qué falló?') ?? ''; void run(() => recordTestResult(release.id, t.id, 'FAILED', why), 'Prueba fallida registrada') }}><X size={15} />Falló</Button>
                  </div>}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {['PLANNED', 'TESTING', 'READY'].includes(release.status) && (
              <div className="inline-form">
                <Input placeholder="Nueva prueba, ej. Ingreso al aula con 50 usuarios" value={draft.name} onChange={(e) => setTest({ ...test, [release.id]: { ...draft, name: e.target.value } })} />
                <Select value={draft.testType} onChange={(e) => setTest({ ...test, [release.id]: { ...draft, testType: e.target.value as TestType } })}>{(Object.keys(testTypeLabels) as TestType[]).map((t) => <option key={t} value={t}>{testTypeLabels[t]}</option>)}</Select>
                <Input placeholder="Resultado esperado" value={draft.expectedResult} onChange={(e) => setTest({ ...test, [release.id]: { ...draft, expectedResult: e.target.value } })} />
                <Button variant="secondary" disabled={!draft.name.trim()} onClick={() => void run(async () => { await addReleaseTest(release.id, { name: draft.name, testType: draft.testType, expectedResult: draft.expectedResult || undefined }); setTest({ ...test, [release.id]: { name: '', testType: 'FUNCTIONAL', expectedResult: '' } }) }, 'Prueba agregada')}><Plus size={15} />Agregar prueba</Button>
              </div>
            )}
            <div className="header-actions">
              {release.status === 'READY' && <Button onClick={() => void run(() => deployRelease(release.id), `${release.code} desplegada`)}><Rocket size={16} />Desplegar</Button>}
              {release.status === 'DEPLOYED' && <><span className="muted">Desplegada {release.deployedAt ? formatDateTime(release.deployedAt) : ''} por {release.deployedBy}</span><Button variant="danger" onClick={() => { const why = window.prompt('Motivo de la reversión'); if (why) void run(() => rollbackRelease(release.id, why), `${release.code} revertida`) }}><RotateCcw size={16} />Revertir</Button></>}
              {release.status === 'ROLLED_BACK' && <span className="muted">Revertida: {release.rollbackReason}</span>}
            </div>
          </Card>
        )
      })}</div>
    </>
  )
}

function ReleaseModal({ changes, onClose, onSaved }: { changes: Change[]; onClose: () => void; onSaved: (code: string) => void }) {
  const services = useServices()
  const [form, setForm] = useState({ name: '', versionLabel: '', description: '', serviceId: '', plannedDate: '' })
  const [picked, setPicked] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => { if (!form.serviceId && services[0]) setForm((f) => ({ ...f, serviceId: services[0].id })) }, [services])
  const candidates = changes.filter((c) => !c.releaseId && (c.status === 'APPROVED' || c.status === 'SCHEDULED'))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = await createRelease({ ...form, description: form.description || undefined, plannedDate: form.plannedDate || undefined, changeIds: picked })
      onSaved(saved.code); onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Nueva versión" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="release-form">Crear</Button></>}>
      <form id="release-form" className="account-form" onSubmit={submit}>
        <div className="form-grid"><label className="field-label">Nombre<Input required maxLength={160} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Actualización del aula virtual" /></label><label className="field-label">Versión<Input required maxLength={32} value={form.versionLabel} onChange={(e) => setForm({ ...form, versionLabel: e.target.value })} placeholder="4.4.1" /></label></div>
        <div className="form-grid"><label className="field-label">Servicio<Select value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label><label className="field-label">Fecha planificada<Input type="date" value={form.plannedDate} onChange={(e) => setForm({ ...form, plannedDate: e.target.value })} /></label></div>
        <label className="field-label">Descripción<Textarea rows={2} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <strong>Cambios aprobados que incluye</strong>
        {candidates.length === 0 && <p className="muted">No hay cambios aprobados libres. Puedes crear la versión y agregar pruebas igualmente.</p>}
        {candidates.map((c) => <label className="check-line" key={c.id}><input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((id) => id !== c.id))} />{c.code} · {c.title}</label>)}
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

// ------------------------------------------------------------------ CMDB

export function CmdbPage({ notify }: { notify: (message: string) => void }) {
  const [items, setItems] = useState<ConfigurationItem[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<ConfigurationItem | 'new' | null>(null)
  const [relating, setRelating] = useState<ConfigurationItem | null>(null)
  const [type, setType] = useState<CiType | ''>('')
  const load = () => listCis().then((data) => { setItems(data); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])
  const shown = items.filter((item) => !type || item.ciType === type)
  const totalCost = items.filter((i) => i.status !== 'RETIRED').reduce((sum, i) => sum + Number(i.cost ?? 0), 0)
  return (
    <>
      <PageHeader eyebrow="Transición del servicio" title="Activos y configuración (CMDB)" description="Elementos que sostienen cada servicio, cómo se relacionan y qué cambios los afectan."
        action={<Button onClick={() => setEditing('new')}><Plus size={17} />Nuevo elemento</Button>} />
      {error && <div className="error-note">{error}</div>}
      <div className="stat-grid">
        <Card className="report-stat"><span>Elementos registrados</span><strong>{items.length}</strong><small>{items.filter((i) => i.status === 'IN_USE').length} en uso</small></Card>
        <Card className="report-stat"><span>En mantenimiento</span><strong>{items.filter((i) => i.status === 'MAINTENANCE').length}</strong><small>Fuera de operación normal</small></Card>
        <Card className="report-stat"><span>Con cambios abiertos</span><strong>{items.filter((i) => i.openChanges > 0).length}</strong><small>Hay una RFC en curso</small></Card>
        <Card className="report-stat"><span>Valor de los activos</span><strong>S/ {totalCost.toLocaleString('es-PE', { maximumFractionDigits: 0 })}</strong><small>Sin contar los dados de baja</small></Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2><Boxes size={17} />Elementos de configuración</h2><p>Las relaciones muestran qué se afecta si un elemento falla o cambia.</p></div>
          <Select value={type} onChange={(e) => setType(e.target.value as CiType | '')}><option value="">Todos los tipos</option>{(Object.keys(ciTypeLabels) as CiType[]).map((t) => <option key={t} value={t}>{ciTypeLabels[t]}</option>)}</Select></div>
        <div className="table-scroll"><table>
          <thead><tr><th>Elemento</th><th>Tipo</th><th>Servicio</th><th>Estado</th><th>Relaciones</th><th></th></tr></thead>
          <tbody>{shown.map((item) => (
            <tr key={item.id}>
              <td><strong>{item.code} · {item.name}</strong><span>{[item.location, item.owner, item.serialNumber && `S/N ${item.serialNumber}`].filter(Boolean).join(' · ') || '—'}</span></td>
              <td>{ciTypeLabels[item.ciType]}</td>
              <td>{item.serviceName ?? '—'}</td>
              <td><Badge tone={ciStatusLabels[item.status].tone}>{ciStatusLabels[item.status].text}</Badge>{item.openChanges > 0 && <span>{item.openChanges} cambio(s) abierto(s)</span>}</td>
              <td>{item.relations.length === 0 ? <span className="muted">—</span> : item.relations.map((r) => (
                <span key={`${r.ciId}-${r.outgoing}`}>{relationLabels[r.relation][r.outgoing ? 'out' : 'in']} <strong>{r.name}</strong>
                  {r.outgoing && <Button variant="ghost" className="icon-btn" aria-label="Quitar relación" onClick={() => void unrelateCi(item.id, r.ciId).then(() => { notify('Relación eliminada'); void load() }).catch((e) => setError(errorText(e)))}><X size={12} /></Button>}</span>
              ))}</td>
              <td><div className="row-actions"><Button variant="ghost" onClick={() => setEditing(item)}><Pencil size={15} />Editar</Button><Button variant="ghost" onClick={() => setRelating(item)}><Link2 size={15} />Relacionar</Button></div></td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>
      {editing && <CiModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(m) => { notify(m); void load() }} />}
      {relating && <RelationModal item={relating} items={items} onClose={() => setRelating(null)} onSaved={() => { notify('Relación registrada'); void load() }} />}
    </>
  )
}

function CiModal({ item, onClose, onSaved }: { item: ConfigurationItem | null; onClose: () => void; onSaved: (message: string) => void }) {
  const services = useServices()
  const [form, setForm] = useState({
    name: item?.name ?? '', ciType: item?.ciType ?? 'HARDWARE' as CiType, status: item?.status ?? 'IN_USE' as CiStatus, serviceId: item?.serviceId ?? '',
    location: item?.location ?? '', owner: item?.owner ?? '', serialNumber: item?.serialNumber ?? '', acquiredOn: item?.acquiredOn ?? '',
    cost: item?.cost != null ? String(item.cost) : '', notes: item?.notes ?? '',
  })
  const [error, setError] = useState('')
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const body = { ...form, serviceId: form.serviceId || null, acquiredOn: form.acquiredOn || null, cost: form.cost === '' ? null : Number(form.cost), version: item?.version }
    try {
      if (item) { await updateCi(item.id, body); onSaved(`${item.code} actualizado`) } else { const saved = await createCi(body); onSaved(`${saved.code} registrado`) }
      onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={item ? `Editar ${item.code}` : 'Nuevo elemento de configuración'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="ci-form">Guardar</Button></>}>
      <form id="ci-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Nombre<Input required maxLength={120} value={form.name} onChange={set('name')} placeholder="Ej. Laptop del laboratorio 3" /></label>
        <div className="form-grid">
          <label className="field-label">Tipo<Select value={form.ciType} onChange={set('ciType')}>{(Object.keys(ciTypeLabels) as CiType[]).map((t) => <option key={t} value={t}>{ciTypeLabels[t]}</option>)}</Select></label>
          <label className="field-label">Estado<Select value={form.status} onChange={set('status')}>{(Object.keys(ciStatusLabels) as CiStatus[]).map((t) => <option key={t} value={t}>{ciStatusLabels[t].text}</option>)}</Select></label>
        </div>
        <label className="field-label">Servicio que sostiene<Select value={form.serviceId} onChange={set('serviceId')}><option value="">Ninguno</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
        <div className="form-grid"><label className="field-label">Ubicación<Input maxLength={120} value={form.location} onChange={set('location')} /></label><label className="field-label">Responsable<Input maxLength={120} value={form.owner} onChange={set('owner')} /></label></div>
        <div className="form-grid"><label className="field-label">N.° de serie<Input maxLength={80} value={form.serialNumber} onChange={set('serialNumber')} /></label><label className="field-label">Fecha de adquisición<Input type="date" value={form.acquiredOn} onChange={set('acquiredOn')} /></label></div>
        <label className="field-label">Costo (S/)<Input type="number" min="0" step="0.01" value={form.cost} onChange={set('cost')} /></label>
        <label className="field-label">Notas<Textarea rows={2} maxLength={1000} value={form.notes} onChange={set('notes')} /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function RelationModal({ item, items, onClose, onSaved }: { item: ConfigurationItem; items: ConfigurationItem[]; onClose: () => void; onSaved: () => void }) {
  const others = items.filter((i) => i.id !== item.id)
  const [childId, setChildId] = useState(others[0]?.id ?? '')
  const [relation, setRelation] = useState<Relation>('DEPENDS_ON')
  const [error, setError] = useState('')
  const save = async () => {
    try { await relateCi(item.id, childId, relation); onSaved(); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={`Relacionar ${item.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => void save()} disabled={!childId}>Guardar</Button></>}>
      <div className="account-form">
        <p><strong>{item.name}</strong></p>
        <label className="field-label">Relación<Select value={relation} onChange={(e) => setRelation(e.target.value as Relation)}>{(Object.keys(relationLabels) as Relation[]).map((r) => <option key={r} value={r}>{relationLabels[r].out}</option>)}</Select></label>
        <label className="field-label">Elemento<Select value={childId} onChange={(e) => setChildId(e.target.value)}>{others.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</Select></label>
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}
