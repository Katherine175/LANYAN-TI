# Transición del servicio y gestión del conocimiento

Cubre del sílabo las semanas 9 y 10: gestión de cambios, versiones y despliegues, validación y
pruebas, activos y configuración (CMDB) y gestión del conocimiento. En ISO/IEC 20000-1 apoya las
cláusulas 8.5.1 (cambios), 8.5.3 (versiones y despliegues), 8.2.5/8.2.6 (activos y configuración) y
7.5.4 (conocimiento).

## Cambios (RFC)

| Tipo | Flujo |
| --- | --- |
| Estándar | Bajo riesgo y conocido: nace **Aprobado** con riesgo bajo. |
| Normal | Registrado → Evaluado (riesgo e impacto) → Aprobado o Rechazado por la Jefatura de TI (CAB). |
| Emergencia | Puede ir directo de Registrado a la decisión del CAB. |

Luego: Programado (ventana futura) → Implementado o Fallido → Cerrado con la revisión posterior (PIR).
Rechazar exige un comentario. Solo el administrador (`changes:approve`) decide.

## Versiones y pruebas

Una versión agrupa cambios. Al agregar pruebas pasa a **En pruebas**; cuando todas quedan
**Superadas** pasa a **Lista**. Solo una versión lista se despliega, y al desplegar sus cambios
aprobados quedan implementados. Si se revierte, esos cambios quedan como fallidos.

## CMDB

Elementos de configuración (servidores, software, red, hardware, documentos) con su servicio, costo
y relaciones (depende de, funciona sobre, se conecta a). La edición usa control de versión: si otra
persona guardó antes, se responde 409.

## Conocimiento

Artículos en borrador, publicados o retirados. El público puede ser todos o solo TI. Los usuarios
solo ven lo publicado para todos; cada lectura suma una vista y cada persona vota una vez (útil o
no). Un problema con error conocido o resuelto se puede convertir en artículo borrador.

Pruebas: `TransitionTest` y `KnowledgeTest` (datos FICTICIOS).
