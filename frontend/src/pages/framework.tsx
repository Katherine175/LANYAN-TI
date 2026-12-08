import { Card, PageHeader } from '../components/ui'

type Block = { title: string; text: string; items: string[]; where: string }

const lifecycle: Block[] = [
  { title: 'Estrategia del servicio', text: 'Decide qué servicios ofrecer y por qué, con su costo y su demanda.',
    items: ['Gestión del portafolio', 'Gestión financiera', 'Gestión de la demanda', 'Relación con el negocio'], where: 'En LANYAN: Estrategia y Catálogo TI' },
  { title: 'Diseño del servicio', text: 'Prepara el servicio para que cumpla lo acordado antes de ponerlo en marcha.',
    items: ['Catálogo y niveles de servicio (SLA)', 'Disponibilidad y capacidad', 'Continuidad y seguridad', 'Proveedores'], where: 'En LANYAN: Diseño, Catálogo, SLA y Accesos' },
  { title: 'Transición del servicio', text: 'Lleva los cambios a producción con el menor riesgo posible.',
    items: ['Gestión de cambios (CAB)', 'Versiones y despliegues', 'Validación y pruebas', 'Activos y configuración (CMDB)', 'Gestión del conocimiento'], where: 'En LANYAN: Cambios y versiones, CMDB y Conocimiento' },
  { title: 'Operación del servicio', text: 'Atiende el día a día para que el servicio siga funcionando.',
    items: ['Incidentes y solicitudes', 'Problemas', 'Eventos', 'Accesos', 'Funciones: mesa de servicio, gestión técnica, de aplicaciones y de operaciones'], where: 'En LANYAN: Tickets, Service Desk, Problemas, Operaciones y Accesos' },
  { title: 'Mejora continua (CSI)', text: 'Mide, compara con la meta y mejora, en un ciclo que no termina.',
    items: ['Los 7 pasos de la mejora', 'Ciclo de Deming (PDCA)', 'Indicadores y reportes'], where: 'En LANYAN: Mejora continua y Reportes' },
]

const itil4: Block[] = [
  { title: 'Cuatro dimensiones', text: 'Todo servicio se piensa desde cuatro miradas a la vez.',
    items: ['Organizaciones y personas: roles de usuario, técnico y jefatura', 'Información y tecnología: base de datos, CMDB y API', 'Socios y proveedores: contratos y su evaluación', 'Flujos de valor y procesos: del ticket a la mejora'], where: 'Se reflejan en los roles, módulos y registros del sistema' },
  { title: 'Siete principios guía', text: 'Recomendaciones que orientan cualquier decisión.',
    items: ['Enfocarse en el valor', 'Comenzar donde se está', 'Avanzar de forma iterativa con retroalimentación', 'Colaborar y promover la visibilidad', 'Pensar y trabajar de forma holística', 'Mantenerlo simple y práctico', 'Optimizar y automatizar'], where: 'Ej.: SLA automático por prioridad y encuesta al cerrar el ticket' },
  { title: 'Sistema de valor y cadena de valor', text: 'Convierte una necesidad en valor mediante seis actividades.',
    items: ['Planificar', 'Mejorar', 'Involucrar', 'Diseñar y hacer la transición', 'Obtener y construir', 'Entregar y dar soporte'], where: 'Ej.: propuesta de servicio → diseño → cambio → ticket → encuesta' },
]

const frameworks: Block[] = [
  { title: 'ISO/IEC 20000-1', text: 'Norma internacional que pide un sistema de gestión del servicio con procesos documentados, medidos y mejorados.',
    items: ['Planificación y soporte del sistema de gestión', 'Relación, acuerdos y proveedores', 'Diseño, construcción y transición', 'Resolución y cumplimiento', 'Garantía del servicio', 'Evaluación del desempeño y mejora'], where: 'LANYAN apoya estos procesos; no es una certificación' },
  { title: 'COBIT', text: 'Marco de gobierno: asegura que TI se alinee con los objetivos de la institución y se controle con indicadores.',
    items: ['Evaluar, orientar y supervisar (gobierno)', 'Planificar, construir, ejecutar y monitorear (gestión)', 'Auditoría y trazabilidad'], where: 'En LANYAN: auditoría de acciones, permisos por rol y reportes' },
  { title: 'PMBOK', text: 'Guía para dirigir proyectos: alcance, cronograma, costo, calidad, riesgos e interesados.',
    items: ['Inicio, planificación, ejecución, monitoreo y cierre', 'Gestión de riesgos', 'Gestión de interesados'], where: 'Se usó para planificar el propio proyecto LANYAN TI' },
  { title: 'Scrum', text: 'Marco ágil: el trabajo se divide en sprints cortos con entregas que se revisan y mejoran.',
    items: ['Product backlog y sprint backlog', 'Sprint, revisión y retrospectiva', 'Roles: Product Owner, Scrum Master y equipo'], where: 'LANYAN se construyó por bloques (sprints) según el sílabo' },
  { title: 'DevOps', text: 'Une desarrollo y operación para entregar cambios pequeños, probados y frecuentes.',
    items: ['Integración continua y pruebas automáticas', 'Despliegue controlado y reversión', 'Monitoreo y retroalimentación'], where: 'En LANYAN: pruebas automáticas, versiones con pruebas y reversión' },
]

function Section({ title, blocks }: { title: string; blocks: Block[] }) {
  return (
    <>
      <h2 className="section-title">{title}</h2>
      <div className="framework-grid">{blocks.map((b) => (
        <Card key={b.title}><h2>{b.title}</h2><p>{b.text}</p><ul>{b.items.map((i) => <li key={i}>{i}</li>)}</ul><p className="where">{b.where}</p></Card>
      ))}</div>
    </>
  )
}

export function FrameworkPage() {
  return (
    <>
      <PageHeader eyebrow="Base teórica" title="Marco de referencia ITIL"
        description="Cómo se relacionan ITIL v3, ITIL 4, ISO/IEC 20000, COBIT, PMBOK, Scrum y DevOps con los módulos de LANYAN TI." />
      <Section title="Ciclo de vida del servicio (ITIL v3)" blocks={lifecycle} />
      <Section title="ITIL 4" blocks={itil4} />
      <Section title="Otros marcos y buenas prácticas" blocks={frameworks} />
    </>
  )
}
