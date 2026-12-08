import { api } from './api'

type Tone = 'lavender' | 'blue' | 'mint' | 'pink' | 'neutral' | 'danger'

export type ChangeType = 'STANDARD' | 'NORMAL' | 'EMERGENCY'
export type ChangeStatus = 'REGISTERED' | 'ASSESSED' | 'APPROVED' | 'REJECTED' | 'SCHEDULED' | 'IMPLEMENTED' | 'FAILED' | 'CLOSED'
export type Risk = 'LOW' | 'MEDIUM' | 'HIGH'
export type ReleaseStatus = 'PLANNED' | 'TESTING' | 'READY' | 'DEPLOYED' | 'ROLLED_BACK'
export type TestType = 'FUNCTIONAL' | 'PERFORMANCE' | 'SECURITY' | 'USER_ACCEPTANCE'
export type CiType = 'HARDWARE' | 'SOFTWARE' | 'NETWORK' | 'SERVER' | 'DOCUMENT'
export type CiStatus = 'IN_USE' | 'IN_STOCK' | 'MAINTENANCE' | 'RETIRED'
export type Relation = 'DEPENDS_ON' | 'RUNS_ON' | 'CONNECTS_TO'

export interface Change {
  id: string; code: string; title: string; description: string; reason: string; changeType: ChangeType
  serviceId: string; serviceName: string; ciId: string | null; ciName: string | null; releaseId: string | null; releaseCode: string | null
  implementationPlan: string; rollbackPlan: string; testPlan: string | null; risk: Risk | null; impactAssessment: string | null
  status: ChangeStatus; decisionNote: string | null; scheduledStart: string | null; scheduledEnd: string | null
  implementedAt: string | null; implementationNote: string | null; reviewNote: string | null
  requestedBy: string | null; assessedBy: string | null; decidedBy: string | null; createdAt: string
}

export interface ReleaseTest {
  id: string; name: string; testType: TestType; expectedResult: string | null; result: 'PENDING' | 'PASSED' | 'FAILED'
  observation: string | null; executedBy: string | null; executedAt: string | null
}

export interface Release {
  id: string; code: string; name: string; versionLabel: string; description: string | null; serviceId: string; serviceName: string
  status: ReleaseStatus; plannedDate: string | null; deployedAt: string | null; deployedBy: string | null; rollbackReason: string | null
  createdBy: string | null; tests: ReleaseTest[]; changeCodes: string[]
}

export interface CiRelation { ciId: string; code: string; name: string; relation: Relation; outgoing: boolean }

export interface ConfigurationItem {
  id: string; code: string; name: string; ciType: CiType; status: CiStatus; serviceId: string | null; serviceName: string | null
  location: string | null; owner: string | null; serialNumber: string | null; acquiredOn: string | null; cost: number | null
  notes: string | null; version: number; relations: CiRelation[]; openChanges: number
}

export const changeTypeLabels: Record<ChangeType, { text: string; hint: string }> = {
  STANDARD: { text: 'Estándar', hint: 'Bajo riesgo y procedimiento conocido: queda preaprobado.' },
  NORMAL: { text: 'Normal', hint: 'Se evalúa el riesgo y lo aprueba la Jefatura de TI (CAB).' },
  EMERGENCY: { text: 'Emergencia', hint: 'Hay que hacerlo ya para restablecer un servicio: aprobación rápida.' },
}
export const changeStatusLabels: Record<ChangeStatus, { text: string; tone: Tone }> = {
  REGISTERED: { text: 'Registrado', tone: 'blue' },
  ASSESSED: { text: 'Evaluado', tone: 'lavender' },
  APPROVED: { text: 'Aprobado', tone: 'mint' },
  REJECTED: { text: 'Rechazado', tone: 'danger' },
  SCHEDULED: { text: 'Programado', tone: 'lavender' },
  IMPLEMENTED: { text: 'Implementado', tone: 'mint' },
  FAILED: { text: 'Fallido', tone: 'danger' },
  CLOSED: { text: 'Cerrado', tone: 'neutral' },
}
export const riskLabels: Record<Risk, { text: string; tone: Tone }> = {
  LOW: { text: 'Bajo', tone: 'mint' }, MEDIUM: { text: 'Medio', tone: 'pink' }, HIGH: { text: 'Alto', tone: 'danger' },
}
export const releaseStatusLabels: Record<ReleaseStatus, { text: string; tone: Tone }> = {
  PLANNED: { text: 'Planificada', tone: 'blue' },
  TESTING: { text: 'En pruebas', tone: 'lavender' },
  READY: { text: 'Lista para desplegar', tone: 'mint' },
  DEPLOYED: { text: 'Desplegada', tone: 'mint' },
  ROLLED_BACK: { text: 'Revertida', tone: 'danger' },
}
export const testTypeLabels: Record<TestType, string> = {
  FUNCTIONAL: 'Funcional', PERFORMANCE: 'Rendimiento', SECURITY: 'Seguridad', USER_ACCEPTANCE: 'Aceptación del usuario',
}
export const ciTypeLabels: Record<CiType, string> = {
  HARDWARE: 'Hardware', SOFTWARE: 'Software', NETWORK: 'Red', SERVER: 'Servidor', DOCUMENT: 'Documento',
}
export const ciStatusLabels: Record<CiStatus, { text: string; tone: Tone }> = {
  IN_USE: { text: 'En uso', tone: 'mint' }, IN_STOCK: { text: 'En almacén', tone: 'blue' },
  MAINTENANCE: { text: 'En mantenimiento', tone: 'pink' }, RETIRED: { text: 'Dado de baja', tone: 'neutral' },
}
export const relationLabels: Record<Relation, { out: string; in: string }> = {
  DEPENDS_ON: { out: 'depende de', in: 'es requerido por' },
  RUNS_ON: { out: 'funciona sobre', in: 'aloja a' },
  CONNECTS_TO: { out: 'se conecta a', in: 'recibe conexión de' },
}

export const listChanges = () => api<Change[]>('/transition/changes')
export const registerChange = (body: {
  title: string; description: string; reason: string; changeType: ChangeType; serviceId: string; ciId?: string
  implementationPlan: string; rollbackPlan: string; testPlan?: string
}) => api<Change>('/transition/changes', { method: 'POST', body })
export const assessChange = (id: string, risk: Risk, impactAssessment: string) =>
  api<Change>(`/transition/changes/${id}/assess`, { method: 'POST', body: { risk, impactAssessment } })
export const decideChange = (id: string, approved: boolean, note: string) =>
  api<Change>(`/transition/changes/${id}/decision`, { method: 'POST', body: { approved, note } })
export const scheduleChange = (id: string, start: string, end: string) =>
  api<Change>(`/transition/changes/${id}/schedule`, { method: 'POST', body: { start, end } })
export const implementChange = (id: string, successful: boolean, note: string) =>
  api<Change>(`/transition/changes/${id}/implement`, { method: 'POST', body: { successful, note } })
export const reviewChange = (id: string, review: string) =>
  api<Change>(`/transition/changes/${id}/review`, { method: 'POST', body: { review } })

export const listReleases = () => api<Release[]>('/transition/releases')
export const createRelease = (body: { name: string; versionLabel: string; description?: string; serviceId: string; plannedDate?: string; changeIds: string[] }) =>
  api<Release>('/transition/releases', { method: 'POST', body })
export const addReleaseTest = (id: string, body: { name: string; testType: TestType; expectedResult?: string }) =>
  api<Release>(`/transition/releases/${id}/tests`, { method: 'POST', body })
export const recordTestResult = (id: string, testId: string, result: 'PASSED' | 'FAILED', observation: string) =>
  api<Release>(`/transition/releases/${id}/tests/${testId}`, { method: 'PUT', body: { result, observation } })
export const deployRelease = (id: string) => api<Release>(`/transition/releases/${id}/deploy`, { method: 'POST' })
export const rollbackRelease = (id: string, reason: string) => api<Release>(`/transition/releases/${id}/rollback`, { method: 'POST', body: { reason } })

export type SaveCi = {
  name: string; ciType: CiType; status: CiStatus; serviceId?: string | null; location?: string; owner?: string; serialNumber?: string
  acquiredOn?: string | null; cost?: number | null; notes?: string; version?: number
}
export const listCis = () => api<ConfigurationItem[]>('/transition/cmdb')
export const createCi = (body: SaveCi) => api<ConfigurationItem>('/transition/cmdb', { method: 'POST', body })
export const updateCi = (id: string, body: SaveCi) => api<ConfigurationItem>(`/transition/cmdb/${id}`, { method: 'PUT', body })
export const relateCi = (id: string, childId: string, relation: Relation) =>
  api<ConfigurationItem>(`/transition/cmdb/${id}/relations`, { method: 'POST', body: { childId, relation } })
export const unrelateCi = (id: string, childId: string) => api<ConfigurationItem>(`/transition/cmdb/${id}/relations/${childId}`, { method: 'DELETE' })
