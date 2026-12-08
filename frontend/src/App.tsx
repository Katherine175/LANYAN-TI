import { useEffect, useState, type FormEvent } from 'react'
import {
  Activity, ArrowRight, BarChart3, BookOpen, Check, CheckCircle2,
  ChevronDown, ChevronRight, CircleAlert, ClipboardCheck, Clock3, Gauge,
  Headphones, KeyRound, LayoutDashboard, Lightbulb, LogOut, Menu,
  Plus, Search, Settings2,
  SlidersHorizontal, Sparkles, TicketCheck, TrendingUp,
  Wrench, X, Zap, GraduationCap, GitBranch, Boxes, Briefcase, Library, type LucideIcon,
} from 'lucide-react'
import type { Role, RouteKey } from './types'
import { AccessPage, ServiceRequestsPage } from './pages/workflows'
import { ProblemsPage } from './pages/problems'
import { OperationsPage } from './pages/operations'
import { ChangesPage, CmdbPage } from './pages/transition'
import { KnowledgePage } from './pages/knowledge'
import { DesignPage } from './pages/design'
import { StrategyPage, SurveyStrip } from './pages/strategy'
import { ImprovementPage, ReportsPage } from './pages/improvement'
import { FrameworkPage } from './pages/framework'
import { DashboardTickets, isStaff, ServiceDesk, SlaConfigPanel, TicketsPage, useTickets, useTicketStats } from './pages/tickets'
import { Badge, Button, Card, Input, Modal, PageHeader, Progress, Select } from './components/ui'
import { Catalog, ServicesPanel } from './pages/catalog'
import { AuditPanel, RolesPanel, UsersPanel } from './pages/administration'
import { CourseCatalog, CoursesPanel, MyCourses } from './pages/courses'
import { SESSION_EXPIRED_EVENT } from './services/api'
import { currentAccount, initials, login, logout, mainRoleLabel, portalRole, type Account } from './services/identityService'

const navItems: { id: RouteKey; label: string; icon: LucideIcon; roles: Role[] }[] = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'catalogo', label: 'Catálogo TI', icon: Sparkles, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'mis-cursos', label: 'Mis cursos', icon: BookOpen, roles: ['estudiante'] },
  { id: 'cursos', label: 'Catálogo de cursos', icon: GraduationCap, roles: ['estudiante', 'administrador'] },
  { id: 'tickets', label: 'Tickets', icon: TicketCheck, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'service-desk', label: 'Service Desk', icon: Headphones, roles: ['tecnico', 'administrador'] },
  { id: 'problemas', label: 'Problemas', icon: CircleAlert, roles: ['tecnico', 'administrador'] },
  { id: 'accesos', label: 'Accesos', icon: KeyRound, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'solicitudes', label: 'Solicitudes', icon: ClipboardCheck, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'operaciones', label: 'Operaciones TI', icon: Activity, roles: ['tecnico', 'administrador'] },
  { id: 'cambios', label: 'Cambios y versiones', icon: GitBranch, roles: ['tecnico', 'administrador'] },
  { id: 'cmdb', label: 'Activos (CMDB)', icon: Boxes, roles: ['tecnico', 'administrador'] },
  { id: 'diseno', label: 'Diseño del servicio', icon: Gauge, roles: ['tecnico', 'administrador'] },
  { id: 'estrategia', label: 'Estrategia', icon: Briefcase, roles: ['tecnico', 'administrador'] },
  { id: 'conocimiento', label: 'Conocimiento', icon: BookOpen, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'reportes', label: 'Reportes', icon: BarChart3, roles: ['tecnico', 'administrador'] },
  { id: 'mejora', label: 'Mejora continua', icon: TrendingUp, roles: ['tecnico', 'administrador'] },
  { id: 'marco-itil', label: 'Marco ITIL', icon: Library, roles: ['usuario', 'estudiante', 'tecnico', 'administrador'] },
  { id: 'administracion', label: 'Administración', icon: Settings2, roles: ['administrador'] },
]

const statusTone = (status: string) => {
  if (['Resuelto', 'Aprobado', 'Cerrado', 'Operativo', 'Completado'].includes(status)) return 'mint'
  if (['Nuevo', 'Pendiente', 'Investigando'].includes(status)) return 'blue'
  if (['Crítica', 'Revocado', 'Vencido'].includes(status)) return 'danger'
  if (['Alta', 'En espera'].includes(status)) return 'pink'
  return 'lavender'
}

function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [route, setRoute] = useState<RouteKey>('dashboard')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [toast, setToast] = useState('')

  useEffect(() => {
    const hash = window.location.hash.replace('#/', '') as RouteKey
    if (navItems.some((item) => item.id === hash)) setRoute(hash)
    const listener = () => {
      const next = window.location.hash.replace('#/', '') as RouteKey
      if (navItems.some((item) => item.id === next)) setRoute(next)
    }
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }, [])

  useEffect(() => {
    currentAccount().then(setAccount).catch(() => setAccount(null)).finally(() => setCheckingSession(false))
    const expired = () => setAccount(null)
    window.addEventListener(SESSION_EXPIRED_EVENT, expired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired)
  }, [])

  const navigate = (next: RouteKey) => {
    setRoute(next)
    setMobileMenu(false)
    window.location.hash = `/${next}`
  }

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2600)
  }

  const role = account ? portalRole(account) : null
  const allowed = role !== null && navItems.find((item) => item.id === route)?.roles.includes(role) === true

  useEffect(() => {
    if (role && !allowed) navigate('dashboard')
  }, [role, allowed])

  const closeSession = () => {
    logout().catch(() => undefined).finally(() => {
      setAccount(null)
      setRoute('dashboard')
      window.location.hash = ''
    })
  }

  if (checkingSession) return <div className="boot-screen"><Logo /></div>
  if (!account || !role) return <Login onLogin={setAccount} />

  const view: RouteKey = allowed ? route : 'dashboard'

  return (
    <div className="app-shell">
      <Sidebar role={role} route={view} onNavigate={navigate} open={mobileMenu} onClose={() => setMobileMenu(false)} onLogout={closeSession} />
      <div className="app-main">
        <Header account={account} onMenu={() => setMobileMenu(true)} />
        <main className="page-wrap">
          {(view === 'dashboard' || view === 'tickets') && <SurveyStrip key={view} notify={notify} />}
          {view === 'dashboard' && <Dashboard account={account} role={role} onNavigate={navigate} />}
          {view === 'catalogo' && <Catalog canOperate={role === 'tecnico' || role === 'administrador'} notify={notify} onNavigate={navigate} />}
          {view === 'cursos' && <CourseCatalog isAdmin={role === 'administrador'} notify={notify} onOpenMyCourses={() => navigate('mis-cursos')} />}
          {view === 'mis-cursos' && <MyCourses onOpenCatalog={() => navigate('cursos')} notify={notify} />}
          {view === 'tickets' && <TicketsPage role={role} notify={notify} />}
          {view === 'service-desk' && <ServiceDesk notify={notify} />}
          {view === 'problemas' && <ProblemsPage notify={notify} />}
          {view === 'accesos' && <AccessPage role={role} email={account.email} notify={notify} />}
          {view === 'solicitudes' && <ServiceRequestsPage role={role} email={account.email} notify={notify} />}
          {view === 'operaciones' && <OperationsPage notify={notify} />}
          {view === 'cambios' && <ChangesPage role={role} notify={notify} />}
          {view === 'cmdb' && <CmdbPage notify={notify} />}
          {view === 'conocimiento' && <KnowledgePage staff={isStaff(role)} notify={notify} />}
          {view === 'diseno' && <DesignPage role={role} notify={notify} />}
          {view === 'estrategia' && <StrategyPage role={role} notify={notify} />}
          {view === 'reportes' && <ReportsPage />}
          {view === 'mejora' && <ImprovementPage notify={notify} />}
          {view === 'marco-itil' && <FrameworkPage />}
          {view === 'administracion' && <Administration currentId={account.id} notify={notify} />}
        </main>
      </div>
      {toast && <div className="toast"><CheckCircle2 size={18} />{toast}</div>}
    </div>
  )
}

function Login({ onLogin }: { onLogin: (account: Account) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [help, setHelp] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onLogin(await login(email, password))
    } catch (e) {
      setPassword('')
      setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-layout">
      <section className="login-brand">
        <div className="ambient ambient-one" /><div className="ambient ambient-two" />
        <div className="brand-lockup"><Logo /><span>LANYAN TI</span></div>
        <div className="login-copy">
          <Badge tone="mint"><Sparkles size={13} /> Gestión TI · ITIL 4</Badge>
          <h1>Servicios que conectan a toda una comunidad.</h1>
          <p>La experiencia simple y humana para gestionar los servicios tecnológicos del Instituto de Idiomas.</p>
          <div className="login-metrics">
            <div><strong>ITIL 4</strong><span>Buenas prácticas</span></div>
            <div><strong>ISO/IEC 20000</strong><span>Procesos de referencia</span></div>
          </div>
        </div>
        <p className="login-foot">Universidad Nacional de Piura · Instituto de Idiomas</p>
      </section>
      <section className="login-panel">
        <form className="login-form" onSubmit={submit}>
          <div className="mobile-brand"><Logo /><span>LANYAN TI</span></div>
          <p className="eyebrow">Bienvenido de vuelta</p>
          <h2>Ingresa a tu espacio</h2>
          <p className="muted">Utiliza tus credenciales institucionales.</p>
          <label className="field-label">Correo institucional<Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="field-label">Contraseña<Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {error && <div className="error-note" role="alert">{error}</div>}
          {help && <div className="success-note"><CircleAlert size={17} />Para restablecer tu contraseña, comunícate con el Service Desk del Instituto.</div>}
          <div className="form-between"><span /><Button type="button" variant="ghost" onClick={() => setHelp(true)}>¿Olvidaste tu contraseña?</Button></div>
          <Button className="btn-wide" type="submit" disabled={busy}>{busy ? 'Verificando…' : 'Ingresar'}<ArrowRight size={17} /></Button>
        </form>
      </section>
    </div>
  )
}

function Logo() {
  return <div className="logo"><span /><span /><span /></div>
}

function Sidebar({ role, route, onNavigate, open, onClose, onLogout }: { role: Role; route: RouteKey; onNavigate: (route: RouteKey) => void; open: boolean; onClose: () => void; onLogout: () => void }) {
  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head"><div className="brand-lockup dark"><Logo /><span>LANYAN TI</span></div><Button className="mobile-close icon-btn" variant="ghost" onClick={onClose}><X size={19} /></Button></div>
        <div className="workspace"><div className="workspace-icon">II</div><div><strong>Instituto de Idiomas</strong><span>Universidad Nacional de Piura</span></div><ChevronDown size={15} /></div>
        <nav>
          <p className="nav-label">Espacio de trabajo</p>
          {navItems.filter((item) => item.roles.includes(role)).map((item) => {
            const Icon = item.icon
            return <Button variant="ghost" className={`nav-item ${route === item.id ? 'active' : ''}`} key={item.id} onClick={() => onNavigate(item.id)}><Icon size={18} /><span>{item.label}</span></Button>
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-card"><div className="support-icon"><Headphones size={18} /></div><strong>¿Necesitas ayuda?</strong><span>Contacta al Service Desk</span><Button variant="secondary" onClick={() => onNavigate('tickets')}>Abrir soporte</Button></div>
          <Button variant="ghost" className="nav-item logout" onClick={onLogout}><LogOut size={18} />Cerrar sesión</Button>
        </div>
      </aside>
    </>
  )
}

function Header({ account, onMenu }: { account: Account; onMenu: () => void }) {
  return (
    <header className="topbar">
      <Button variant="ghost" className="menu-button icon-btn" onClick={onMenu}><Menu size={21} /></Button>
      <div className="global-search"><Search size={18} /><Input placeholder="Buscar tickets, servicios, artículos..." /></div>
      <div className="top-actions">
        <div className="profile"><div className="avatar">{initials(account.fullName)}</div><div><strong>{account.fullName}</strong><span className="profile-role">{mainRoleLabel(account)}</span></div></div>
      </div>
    </header>
  )
}

const greeting = () => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
}

const longDate = () => {
  const text = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function Dashboard({ account, role, onNavigate }: { account: Account; role: Role; onNavigate: (route: RouteKey) => void }) {
  const { tickets } = useTickets(role)
  const stats = useTicketStats(tickets)
  const staff = isStaff(role)
  const cards = [
    { label: staff ? 'Tickets abiertos' : 'Mis tickets abiertos', value: String(stats.open), delta: `${stats.waiting} sin atender`, icon: TicketCheck, tone: 'lavender' },
    { label: 'Resueltos', value: String(stats.resolved), delta: `${stats.met} dentro del plazo`, icon: CheckCircle2, tone: 'mint' },
    { label: 'Por vencer o vencidos', value: String(stats.atRisk), delta: `${stats.breachedOpen} ya vencidos`, icon: Clock3, tone: 'pink' },
    { label: 'Cumplimiento SLA', value: stats.compliance === null ? '—' : `${stats.compliance}%`, delta: stats.compliance === null ? 'Aún sin tickets resueltos' : 'De los tickets resueltos', icon: Gauge, tone: 'blue' },
  ]
  const peak = Math.max(1, ...stats.months.flatMap((item) => [item.opened, item.resolved]))
  const compliance = stats.compliance ?? 0
  return (
    <>
      <PageHeader eyebrow={longDate()} title={`${greeting()}, ${account.fullName.trim().split(/\s+/)[0]}`} description={staff ? 'Aquí tienes el pulso de los servicios TI de hoy.' : 'Aquí ves el avance de tus tickets.'} action={<Button onClick={() => onNavigate('tickets')}><Plus size={17} />Nuevo ticket</Button>} />
      <div className="stat-grid">{cards.map(({ label, value, delta, icon: Icon, tone }) => <Card className="stat-card" key={label}><div className={`stat-icon icon-${tone}`}><Icon size={20} /></div><div className="stat-copy"><span>{label}</span><strong>{value}</strong><small>{delta}</small></div></Card>)}</div>
      <div className="dashboard-grid">
        <Card className="chart-card">
          <div className="card-title"><div><h2>Rendimiento de tickets</h2><p>Registrados y resueltos en los últimos 6 meses</p></div></div>
          <div className="legend"><span><i className="dot lavender" />Registrados</span><span><i className="dot mint" />Resueltos</span></div>
          <div className="bar-chart">{stats.months.map((item) => <div className="bar-group" key={item.month}><div className="bars"><span className="bar lavender-bar" style={{ height: `${(item.opened / peak) * 170}px` }} title={`${item.opened} registrados`} /><span className="bar mint-bar" style={{ height: `${(item.resolved / peak) * 170}px` }} title={`${item.resolved} resueltos`} /></div><small>{item.month}</small></div>)}</div>
        </Card>
        <Card className="sla-card">
          <div className="card-title"><div><h2>Salud del SLA</h2><p>Tickets resueltos dentro del plazo</p></div>{stats.compliance !== null && <Badge tone={compliance >= 90 ? 'mint' : 'pink'}>{compliance >= 90 ? 'En objetivo' : 'Bajo la meta'}</Badge>}</div>
          <div className="donut" style={{ background: `conic-gradient(var(--lavender-strong) 0 ${compliance}%, var(--surface-2) ${compliance}%)` }}><div><strong>{stats.compliance === null ? '—' : `${compliance}%`}</strong><span>cumplimiento</span></div></div>
          <div className="sla-list"><div><span>Resueltos a tiempo</span><strong>{stats.met}</strong></div><div><span>Abiertos por vencer o vencidos</span><strong>{stats.atRisk}</strong></div><div><span>Resueltos fuera de plazo</span><strong>{stats.missed}</strong></div></div>
        </Card>
      </div>
      <Card className="table-card">
        <div className="card-title"><div><h2>Actividad reciente</h2><p>{staff ? 'Últimos tickets registrados' : 'Tus últimos tickets'}</p></div><Button variant="ghost" onClick={() => onNavigate('tickets')}>Ver todos <ArrowRight size={16} /></Button></div>
        <DashboardTickets tickets={tickets} />
      </Card>
    </>
  )
}

function Administration({ currentId, notify }: { currentId: string; notify: (message: string) => void }) {
  const [tab, setTab] = useState('Usuarios')
  const [creating, setCreating] = useState(false)
  const [creatingService, setCreatingService] = useState(false)
  const [creatingCourse, setCreatingCourse] = useState(false)
  return (
    <>
      <PageHeader eyebrow="Configuración del sistema" title="Administración" description="Gestiona personas, permisos, servicios y acuerdos de nivel." action={tab === 'Usuarios' ? <Button onClick={() => setCreating(true)}><Plus size={17} />Añadir usuario</Button> : tab === 'Servicios' ? <Button onClick={() => setCreatingService(true)}><Plus size={17} />Añadir servicio</Button> : tab === 'Cursos' ? <Button onClick={() => setCreatingCourse(true)}><Plus size={17} />Añadir curso</Button> : undefined} />
      <div className="admin-tabs">{['Usuarios', 'Roles y permisos', 'Cursos', 'Auditoría', 'Servicios', 'Configuración SLA'].map((item) => <Button key={item} variant={tab === item ? 'primary' : 'secondary'} onClick={() => setTab(item)}>{item}</Button>)}</div>
      {tab === 'Usuarios' && <UsersPanel currentId={currentId} creating={creating} onCloseCreate={() => setCreating(false)} notify={notify} />}
      {tab === 'Roles y permisos' && <RolesPanel />}
      {tab === 'Cursos' && <CoursesPanel creating={creatingCourse} onCloseCreate={() => setCreatingCourse(false)} notify={notify} />}
      {tab === 'Auditoría' && <AuditPanel />}
      {tab === 'Servicios' && <ServicesPanel creating={creatingService} onCloseCreate={() => setCreatingService(false)} notify={notify} />}
      {tab === 'Configuración SLA' && <SlaConfigPanel notify={notify} />}
    </>
  )
}

export default App
