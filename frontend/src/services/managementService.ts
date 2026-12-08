import { api } from './api'

type Tone = 'lavender' | 'blue' | 'mint' | 'pink' | 'neutral' | 'danger'

// ------------------------------------------------------------------ Diseño

export interface SupplierEvaluation {
  period: string; quality: number; punctuality: number; support: number; average: number; note: string | null; evaluatedBy: string; evaluatedAt: string
}
export interface Supplier {
  id: string; code: string; name: string; supplied: string; serviceId: string | null; serviceName: string | null; contactName: string | null
  contactEmail: string | null; contractStart: string; contractEnd: string; daysToExpire: number; annualCost: number; agreedTerms: string | null
  status: 'ACTIVE' | 'SUSPENDED' | 'ENDED'; score: number | null; evaluations: SupplierEvaluation[]; version: number
}
export type SaveSupplier = {
  name: string; supplied: string; serviceId: string | null; contactName: string; contactEmail: string | null; contractStart: string; contractEnd: string
  annualCost: number; agreedTerms: string; status: Supplier['status']; version?: number
}
export interface CapacityResource {
  id: string; name: string; serviceId: string | null; serviceName: string | null; unit: string; capacity: number; currentUsage: number
  usagePercent: number; thresholdPercent: number; level: 'OK' | 'WARNING' | 'SATURATED'
  readings: { usage: number; capacity: number; recordedBy: string; recordedAt: string }[]; updatedAt: string; version: number
}
export interface ContinuityTest {
  id: string; testedOn: string; scenario: string; result: 'PASSED' | 'PARTIAL' | 'FAILED'; recoveryMinutes: number; withinRto: boolean
  note: string | null; recordedBy: string
}
export interface ContinuityPlan {
  id: string; serviceId: string; serviceName: string; rtoHours: number; rpoHours: number; backupFrequency: string; strategy: string
  recoverySteps: string; responsible: string; updatedBy: string; updatedAt: string; lastTestedOn: string | null; lastResult: ContinuityTest['result'] | null
  tests: ContinuityTest[]; version: number
}

export const supplierStatusLabels: Record<Supplier['status'], { text: string; tone: Tone }> = {
  ACTIVE: { text: 'Vigente', tone: 'mint' }, SUSPENDED: { text: 'Suspendido', tone: 'pink' }, ENDED: { text: 'Terminado', tone: 'neutral' },
}
export const capacityLevelLabels: Record<CapacityResource['level'], { text: string; tone: Tone }> = {
  OK: { text: 'Normal', tone: 'mint' }, WARNING: { text: 'Cerca del límite', tone: 'pink' }, SATURATED: { text: 'Saturado', tone: 'danger' },
}
export const continuityResultLabels: Record<ContinuityTest['result'], { text: string; tone: Tone }> = {
  PASSED: { text: 'Superada', tone: 'mint' }, PARTIAL: { text: 'Parcial', tone: 'pink' }, FAILED: { text: 'Fallida', tone: 'danger' },
}

export const listSuppliers = () => api<Supplier[]>('/design/suppliers')
export const createSupplier = (body: SaveSupplier) => api<Supplier>('/design/suppliers', { method: 'POST', body })
export const updateSupplier = (id: string, body: SaveSupplier) => api<Supplier>(`/design/suppliers/${id}`, { method: 'PUT', body })
export const evaluateSupplier = (id: string, body: { period: string; quality: number; punctuality: number; support: number; note: string }) =>
  api<Supplier>(`/design/suppliers/${id}/evaluations`, { method: 'POST', body })
export const listCapacity = () => api<CapacityResource[]>('/design/capacity')
export const createCapacity = (body: { name: string; serviceId: string | null; unit: string; capacity: number; currentUsage: number; thresholdPercent: number }) =>
  api<CapacityResource>('/design/capacity', { method: 'POST', body })
export const recordCapacity = (id: string, usage: number, capacity: number | null) =>
  api<CapacityResource>(`/design/capacity/${id}/readings`, { method: 'POST', body: { usage, capacity } })
export const listPlans = () => api<ContinuityPlan[]>('/design/continuity')
export const savePlan = (body: {
  serviceId: string; rtoHours: number; rpoHours: number; backupFrequency: string; strategy: string; recoverySteps: string; responsible: string; version?: number
}) => api<ContinuityPlan>('/design/continuity', { method: 'POST', body })
export const recordContinuityTest = (id: string, body: { testedOn: string; scenario: string; result: ContinuityTest['result']; recoveryMinutes: number; note: string }) =>
  api<ContinuityPlan>(`/design/continuity/${id}/tests`, { method: 'POST', body })

// ------------------------------------------------------------------ Estrategia

export interface Proposal {
  id: string; code: string; name: string; description: string; businessCase: string; expectedUsers: number; estimatedCost: number
  status: 'PROPOSED' | 'APPROVED' | 'REJECTED'; decisionNote: string | null; decidedBy: string | null; decidedAt: string | null
  serviceName: string | null; proposedBy: string; createdAt: string
}
export interface PortfolioService {
  id: string; code: string; name: string; lifecycleStatus: 'DRAFT' | 'PUBLISHED' | 'RETIRED'; category: string; ticketsLast90Days: number; costThisMonth: number
}
export interface Portfolio { pipeline: Proposal[]; catalog: PortfolioService[]; retired: PortfolioService[] }
export type CostCategory = 'PERSONNEL' | 'HARDWARE' | 'SOFTWARE' | 'SUPPLIER' | 'OTHER'
export interface CostEntry { id: string; serviceId: string; serviceName: string; period: string; category: CostCategory; amount: number; description: string | null; recordedBy: string }
export interface Finance {
  period: string; total: number; entries: CostEntry[]
  byService: { serviceId: string; serviceName: string; total: number; tickets: number; costPerTicket: number | null }[]
}
export interface Bucket { label: string; count: number }
export interface Demand { days: number; total: number; byService: Bucket[]; byWeekday: Bucket[]; byHour: Bucket[]; byWeek: Bucket[]; peakDay: string | null; peakHour: string | null }
export interface Satisfaction {
  answered: number; average: number | null; satisfiedPercent: number | null; byRating: Bucket[]
  latest: { ticketCode: string; serviceName: string; rating: number; comment: string | null; answeredAt: string }[]
}
export interface PendingSurvey { ticketId: string; code: string; title: string; serviceName: string; resolvedAt: string }

export const proposalStatusLabels: Record<Proposal['status'], { text: string; tone: Tone }> = {
  PROPOSED: { text: 'En evaluación', tone: 'blue' }, APPROVED: { text: 'Aprobada', tone: 'mint' }, REJECTED: { text: 'Rechazada', tone: 'danger' },
}
export const costCategoryLabels: Record<CostCategory, string> = {
  PERSONNEL: 'Personal', HARDWARE: 'Hardware', SOFTWARE: 'Software y licencias', SUPPLIER: 'Proveedores', OTHER: 'Otros',
}

export const getPortfolio = () => api<Portfolio>('/strategy/portfolio')
export const proposeService = (body: { name: string; description: string; businessCase: string; expectedUsers: number; estimatedCost: number }) =>
  api<Proposal>('/strategy/proposals', { method: 'POST', body })
export const decideProposal = (id: string, approved: boolean, note: string, categoryId: string | null) =>
  api<Proposal>(`/strategy/proposals/${id}/decision`, { method: 'POST', body: { approved, note, categoryId } })
export const getFinance = (period: string) => api<Finance>(`/strategy/finance?period=${encodeURIComponent(period)}`)
export const addCost = (body: { serviceId: string; period: string; category: CostCategory; amount: number; description: string }) =>
  api<CostEntry>('/strategy/costs', { method: 'POST', body })
export const deleteCost = (id: string) => api<void>(`/strategy/costs/${id}`, { method: 'DELETE' })
export const getDemand = (days: number) => api<Demand>(`/strategy/demand?days=${days}`)
export const getSatisfaction = () => api<Satisfaction>('/strategy/satisfaction')
export const pendingSurveys = () => api<PendingSurvey[]>('/strategy/surveys/pending')
export const answerSurvey = (ticketId: string, rating: number, comment: string) =>
  api<void>('/strategy/surveys', { method: 'POST', body: { ticketId, rating, comment } })

// ------------------------------------------------------------------ Mejora continua y reportes

export type Origin = 'SLA' | 'SURVEY' | 'PROBLEM' | 'CAPACITY' | 'AUDIT' | 'SUGGESTION'
export interface Initiative {
  id: string; code: string; title: string; serviceId: string | null; serviceName: string | null; origin: Origin; metric: string
  baseline: number; target: number; currentValue: number | null; step: number; stepName: string; pdca: 'PLAN' | 'DO' | 'CHECK' | 'ACT'
  status: 'OPEN' | 'CLOSED'; owner: string; resultNote: string | null; targetReached: boolean; createdAt: string; closedAt: string | null
  history: { step: number; stepName: string; note: string; measuredValue: number | null; recordedBy: string; recordedAt: string }[]; version: number
}
export const sevenSteps = ['Identificar la estrategia de mejora', 'Definir qué se medirá', 'Recopilar los datos', 'Procesar los datos',
  'Analizar la información', 'Presentar y usar la información', 'Implementar la mejora']
export const pdcaLabels: Record<Initiative['pdca'], { text: string; hint: string; steps: string }> = {
  PLAN: { text: 'Planificar', hint: 'Qué se quiere lograr y cómo se medirá.', steps: 'Pasos 1-2' },
  DO: { text: 'Hacer', hint: 'Recoger y ordenar los datos.', steps: 'Pasos 3-4' },
  CHECK: { text: 'Verificar', hint: 'Analizar y presentar lo encontrado.', steps: 'Pasos 5-6' },
  ACT: { text: 'Actuar', hint: 'Aplicar la mejora y medir el resultado.', steps: 'Paso 7' },
}
export const originLabels: Record<Origin, string> = {
  SLA: 'Incumplimiento de SLA', SURVEY: 'Encuestas de satisfacción', PROBLEM: 'Problema recurrente', CAPACITY: 'Alerta de capacidad',
  AUDIT: 'Revisión o auditoría', SUGGESTION: 'Sugerencia del personal',
}
export const listInitiatives = () => api<Initiative[]>('/improvement/initiatives')
export const createInitiative = (body: { title: string; serviceId: string | null; origin: Origin; metric: string; baseline: number; target: number; vision: string }) =>
  api<Initiative>('/improvement/initiatives', { method: 'POST', body })
export const advanceInitiative = (id: string, note: string, measuredValue: number | null, version: number) =>
  api<Initiative>(`/improvement/initiatives/${id}/advance`, { method: 'POST', body: { note, measuredValue, version } })
export const closeInitiative = (id: string, result: string, finalValue: number, version: number) =>
  api<Initiative>(`/improvement/initiatives/${id}/close`, { method: 'POST', body: { result, finalValue, version } })

export interface ReportSummary {
  days: number; tickets: number; open: number; resolved: number; slaPercent: number | null; firstResponsePercent: number | null
  avgResolutionHours: number | null; satisfaction: number | null; surveys: number; requests: number; requestsFulfilled: number
  problemsOpen: number; knownErrors: number; changes: number; changeSuccessPercent: number | null; events: number; capacityAlerts: number
  continuityTests: number; suppliersExpiring: number; improvementsOpen: number
  byPriority: { label: string; value: number }[]; byStatus: { label: string; value: number }[]; byGroup: { label: string; value: number }[]
  byService: { service: string; tickets: number; resolved: number; slaPercent: number | null; avgResolutionHours: number | null; satisfaction: number | null }[]
}
export const getReport = (days: number) => api<ReportSummary>(`/reports/summary?days=${days}`)

export const supportGroupLabels: Record<string, string> = {
  SERVICE_DESK: 'Mesa de servicio', TECHNICAL: 'Gestión técnica', APPLICATIONS: 'Gestión de aplicaciones', OPERATIONS: 'Gestión de operaciones',
}

export const money = (value: number | null | undefined) => `S/ ${Number(value ?? 0).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
