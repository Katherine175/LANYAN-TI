import { useEffect, useState, type FormEvent } from 'react'
import { Archive, BookOpen, ChevronRight, Lightbulb, Pencil, Plus, Search, Send, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Textarea } from '../components/ui'
import { api } from '../services/api'
import { listPublishedServices, type CatalogService } from '../services/catalogService'
import { listProblems, type Problem } from '../services/problemService'
import { formatDateTime } from '../services/ticketService'

export interface Article {
  id: string; code: string; title: string; summary: string; content: string; serviceId: string | null; serviceName: string | null
  problemId: string | null; problemCode: string | null; audience: 'ALL' | 'STAFF'; status: 'DRAFT' | 'PUBLISHED' | 'RETIRED'
  views: number; helpful: number; notHelpful: number; myVote: boolean | null; author: string | null; updatedAt: string
  publishedAt: string | null; version: number
}
type SaveArticle = { title: string; summary: string; content: string; serviceId: string | null; audience: 'ALL' | 'STAFF'; version?: number }

const listArticles = () => api<Article[]>('/knowledge/articles')
const readArticle = (id: string) => api<Article>(`/knowledge/articles/${id}`)
const createArticle = (body: SaveArticle) => api<Article>('/knowledge/articles', { method: 'POST', body })
const updateArticle = (id: string, body: SaveArticle) => api<Article>(`/knowledge/articles/${id}`, { method: 'PUT', body })
const articleFromProblem = (problemId: string) => api<Article>(`/knowledge/articles/from-problem/${problemId}`, { method: 'POST' })
const publishArticle = (id: string) => api<Article>(`/knowledge/articles/${id}/publish`, { method: 'POST' })
const retireArticle = (id: string) => api<Article>(`/knowledge/articles/${id}/retire`, { method: 'POST' })
const voteArticle = (id: string, helpful: boolean) => api<Article>(`/knowledge/articles/${id}/vote`, { method: 'POST', body: { helpful } })

const statusLabels = { DRAFT: { text: 'Borrador', tone: 'blue' }, PUBLISHED: { text: 'Publicado', tone: 'mint' }, RETIRED: { text: 'Retirado', tone: 'neutral' } } as const
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la operación.')
const usefulness = (a: Article) => (a.helpful + a.notHelpful === 0 ? null : Math.round((a.helpful * 100) / (a.helpful + a.notHelpful)))

export function KnowledgePage({ staff, notify }: { staff: boolean; notify: (message: string) => void }) {
  const [articles, setArticles] = useState<Article[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Article | null>(null)
  const [editing, setEditing] = useState<Article | 'new' | null>(null)
  const [fromProblem, setFromProblem] = useState(false)
  const [error, setError] = useState('')
  const load = () => listArticles().then((data) => { setArticles(data); setError('') }).catch((e) => setError(errorText(e)))
  useEffect(() => { void load() }, [])

  const open = async (article: Article) => {
    try { setSelected(await readArticle(article.id)); void load() } catch (e) { setError(errorText(e)) }
  }
  const act = async (action: () => Promise<Article>, message: string) => {
    try { const saved = await action(); setSelected(saved); notify(message); void load() } catch (e) { setError(errorText(e)) }
  }
  const filtered = articles.filter((a) => `${a.code} ${a.title} ${a.summary} ${a.serviceName ?? ''}`.toLowerCase().includes(query.toLowerCase()))
  const topics = [...new Set(articles.filter((a) => a.status === 'PUBLISHED' && a.serviceName).map((a) => a.serviceName as string))]

  return (
    <>
      <PageHeader eyebrow="Ayuda y autoservicio" title="Base de conocimiento" description={staff ? 'Redacta, publica y retira artículos. Los errores conocidos se convierten en soluciones reutilizables.' : 'Respuestas para resolver por tu cuenta las dudas más frecuentes.'}
        action={staff ? <div className="header-actions"><Button variant="secondary" onClick={() => setFromProblem(true)}><Lightbulb size={16} />Desde un error conocido</Button><Button onClick={() => setEditing('new')}><Plus size={17} />Nuevo artículo</Button></div> : undefined} />
      {error && <div className="error-note">{error}</div>}
      <div className="knowledge-search"><BookOpen size={26} /><div><h2>¿Cómo podemos ayudarte?</h2><div className="hero-search"><Search size={19} /><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar una solución..." /></div></div></div>
      <div className="knowledge-layout">
        <div className="article-list">
          {filtered.map((a) => {
            const useful = usefulness(a)
            return (
              <Card className="article-card" key={a.id} onClick={() => void open(a)}>
                <div className="article-icon"><BookOpen size={19} /></div>
                <div>
                  <div className="badge-row"><Badge tone="blue">{a.serviceName ?? 'General'}</Badge>{staff && <Badge tone={statusLabels[a.status].tone}>{statusLabels[a.status].text}</Badge>}{a.audience === 'STAFF' && <Badge tone="lavender">Solo TI</Badge>}</div>
                  <h3>{a.code} · {a.title}</h3><p>{a.summary}</p>
                  <span>{a.views} lecturas · {useful === null ? 'sin valoraciones' : `${useful}% útil`} · actualizado {formatDateTime(a.updatedAt)}</span>
                </div>
                <ChevronRight size={18} />
              </Card>
            )
          })}
          {filtered.length === 0 && <Card><div className="empty-state"><BookOpen size={24} /><strong>No hay artículos{query ? ' que coincidan' : ''}</strong><span>{staff ? 'Crea el primero o documenta un error conocido.' : 'Si no encuentras la respuesta, registra un ticket.'}</span></div></Card>}
        </div>
        <Card className="popular-card"><h3>Temas</h3>{topics.length === 0 && <p className="muted">Aún no hay artículos publicados.</p>}{topics.map((topic, index) => <Button variant="ghost" key={topic} onClick={() => setQuery(topic)}><span>{String(index + 1).padStart(2, '0')}</span>{topic}<ChevronRight size={15} /></Button>)}</Card>
      </div>
      {selected && (
        <Modal open onClose={() => setSelected(null)} title={`${selected.code} · ${selected.title}`} footer={selected.status === 'PUBLISHED' ? <>
          <span className="muted">¿Te resultó útil?</span>
          <Button variant={selected.myVote === true ? 'primary' : 'secondary'} onClick={() => void act(() => voteArticle(selected.id, true), 'Gracias por tu valoración')}><ThumbsUp size={15} />Sí ({selected.helpful})</Button>
          <Button variant={selected.myVote === false ? 'primary' : 'ghost'} onClick={() => void act(() => voteArticle(selected.id, false), 'Gracias por tu valoración')}><ThumbsDown size={15} />No ({selected.notHelpful})</Button>
        </> : undefined}>
          <div className="badge-row"><Badge tone="blue">{selected.serviceName ?? 'General'}</Badge><Badge tone={statusLabels[selected.status].tone}>{statusLabels[selected.status].text}</Badge>{selected.problemCode && <Badge tone="pink">Error conocido {selected.problemCode}</Badge>}</div>
          <div className="article-content"><p><strong>{selected.summary}</strong></p>{selected.content.split('\n').filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}</div>
          <p className="muted">Autor: {selected.author ?? '—'} · {selected.views} lecturas{selected.publishedAt ? ` · publicado ${formatDateTime(selected.publishedAt)}` : ''}</p>
          {staff && <div className="header-actions">
            {selected.status !== 'RETIRED' && <Button variant="secondary" onClick={() => { setEditing(selected); setSelected(null) }}><Pencil size={15} />Editar</Button>}
            {selected.status === 'DRAFT' && <Button onClick={() => void act(() => publishArticle(selected.id), `${selected.code} publicado`)}><Send size={15} />Publicar</Button>}
            {selected.status !== 'RETIRED' && <Button variant="ghost" onClick={() => void act(() => retireArticle(selected.id), `${selected.code} retirado`)}><Archive size={15} />Retirar</Button>}
          </div>}
        </Modal>
      )}
      {editing && <ArticleModal article={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={(m) => { notify(m); void load() }} />}
      {fromProblem && <FromProblemModal onClose={() => setFromProblem(false)} onSaved={(a) => { notify(`Borrador ${a.code} creado desde ${a.problemCode}`); setSelected(a); void load() }} />}
    </>
  )
}

function ArticleModal({ article, onClose, onSaved }: { article: Article | null; onClose: () => void; onSaved: (message: string) => void }) {
  const [services, setServices] = useState<CatalogService[]>([])
  const [form, setForm] = useState({ title: article?.title ?? '', summary: article?.summary ?? '', content: article?.content ?? '', serviceId: article?.serviceId ?? '', audience: article?.audience ?? 'ALL' as 'ALL' | 'STAFF' })
  const [error, setError] = useState('')
  useEffect(() => { listPublishedServices().then((p) => setServices(p.content)).catch(() => setServices([])) }, [])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const body = { ...form, serviceId: form.serviceId || null, version: article?.version }
    try {
      if (article) { await updateArticle(article.id, body); onSaved(`${article.code} actualizado`) } else { const saved = await createArticle(body); onSaved(`Borrador ${saved.code} creado`) }
      onClose()
    } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title={article ? `Editar ${article.code}` : 'Nuevo artículo'} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="article-form">Guardar</Button></>}>
      <form id="article-form" className="account-form" onSubmit={submit}>
        <label className="field-label">Título<Input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ej. Cómo recuperar la contraseña del aula virtual" /></label>
        <label className="field-label">Resumen<Input required maxLength={300} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
        <div className="form-grid">
          <label className="field-label">Servicio<Select value={form.serviceId} onChange={(e) => setForm({ ...form, serviceId: e.target.value })}><option value="">General</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></label>
          <label className="field-label">Visible para<Select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as 'ALL' | 'STAFF' })}><option value="ALL">Todos los usuarios</option><option value="STAFF">Solo personal de TI</option></Select></label>
        </div>
        <label className="field-label">Contenido (un paso por línea)<Textarea required rows={8} maxLength={8000} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></label>
        {error && <div className="error-note">{error}</div>}
      </form>
    </Modal>
  )
}

function FromProblemModal({ onClose, onSaved }: { onClose: () => void; onSaved: (article: Article) => void }) {
  const [problems, setProblems] = useState<Problem[]>([])
  const [picked, setPicked] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    listProblems().then((all) => { const documented = all.filter((p) => p.status !== 'INVESTIGATING'); setProblems(documented); setPicked(documented[0]?.id ?? '') }).catch((e) => setError(errorText(e)))
  }, [])
  const save = async () => {
    try { onSaved(await articleFromProblem(picked)); onClose() } catch (e) { setError(errorText(e)) }
  }
  return (
    <Modal open onClose={onClose} title="Documentar un error conocido" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button disabled={!picked} onClick={() => void save()}>Crear borrador</Button></>}>
      <div className="account-form">
        <p className="muted">Se crea un borrador visible solo para TI con la causa y la solución del problema. Revísalo y publícalo.</p>
        {problems.length === 0 ? <p className="muted">No hay problemas con causa documentada.</p> : (
          <label className="field-label">Problema<Select value={picked} onChange={(e) => setPicked(e.target.value)}>{problems.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.title}</option>)}</Select></label>
        )}
        {error && <div className="error-note">{error}</div>}
      </div>
    </Modal>
  )
}
