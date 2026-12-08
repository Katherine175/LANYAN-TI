# Diseño, estrategia, mejora continua y reportes

Cubre del sílabo las semanas 4 a 8 (estrategia y diseño), 11 (funciones de la operación) y 13
(mejora continua). Datos de partida FICTICIOS en `V18` y `V19`.

## Diseño (`/api/v1/design`)

| Proceso | Qué hace el sistema | ISO/IEC 20000-1 |
| --- | --- | --- |
| Proveedores | Contrato (fechas, costo, condiciones), días para vencer y evaluación por periodo (calidad, puntualidad, soporte de 1 a 5; un periodo por proveedor). | 8.3.4 |
| Capacidad | Recurso con capacidad, uso y umbral (80 % por defecto). Nivel: Normal, Cerca del límite o Saturado. Guarda el historial de mediciones. | 8.4.3 |
| Continuidad | Un plan por servicio con RTO, RPO, respaldo y pasos. Cada prueba compara los minutos reales con el RTO. | 8.7.2 |

Registrar proveedores, recursos y planes: solo administrador (`suppliers:manage`). Medir capacidad y
registrar pruebas: técnico o administrador (`design:manage`).

## Estrategia (`/api/v1/strategy`)

- **Portafolio**: propuestas (pipeline) → la Jefatura aprueba o rechaza (`portfolio:decide`). Al
  aprobar, el servicio entra al catálogo como borrador. También lista catálogo y retirados.
- **Finanzas**: gastos por servicio, mes y tipo; costo total, costo por servicio y costo por ticket.
- **Demanda**: tickets por día de la semana, hora (Lima, 07:00-21:00), servicio y semana; día y hora pico.
- **Satisfacción**: el solicitante califica de 1 a 5 cada ticket resuelto, una sola vez.

## Funciones de la operación

Cada ticket tiene un grupo de soporte: mesa de servicio, gestión técnica, de aplicaciones o de
operaciones. `PUT /api/v1/tickets/{id}/group` (técnico o administrador) lo escala y queda auditado.

## Mejora continua (`/api/v1/improvement/initiatives`)

Una iniciativa tiene indicador, línea base y meta, y avanza por los 7 pasos:

| Paso | Nombre | PDCA |
| --- | --- | --- |
| 1-2 | Estrategia de mejora; qué se medirá | Planificar |
| 3-4 | Recopilar y procesar datos | Hacer |
| 5-6 | Analizar; presentar y usar la información | Verificar |
| 7 | Implementar la mejora | Actuar |

Solo se cierra en el paso 7, con el valor final; el sistema indica si se alcanzó la meta (sirve
para metas que suben o que bajan).

## Reportes (`/api/v1/reports/summary?days=30`)

KPI calculados con datos reales: cumplimiento de SLA, primera respuesta a tiempo, tiempo medio de
resolución, satisfacción, solicitudes atendidas, cambios exitosos (los fallos se toman de la
auditoría), problemas y errores conocidos, y alertas de capacidad, contratos y continuidad.

Pruebas: `ManagementModulesTest`.
