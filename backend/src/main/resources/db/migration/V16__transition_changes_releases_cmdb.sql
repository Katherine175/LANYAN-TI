-- Transición del servicio (sílabo semanas 9 y 10): gestión de cambios con evaluación, versiones y
-- despliegues con validación y pruebas, y gestión de activos y configuración (CMDB).
-- ISO/IEC 20000-1: 8.2.5 activos, 8.2.6 configuración, 8.5.1 cambios, 8.5.3 versiones y despliegues.

-- Elemento de configuración (CI): todo lo que hay que controlar para entregar un servicio.
CREATE SEQUENCE ci_code_seq;
CREATE TABLE configuration_items (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
    ci_type varchar(16) NOT NULL CHECK (ci_type IN ('HARDWARE', 'SOFTWARE', 'NETWORK', 'SERVER', 'DOCUMENT')),
    status varchar(16) NOT NULL DEFAULT 'IN_USE' CHECK (status IN ('IN_USE', 'IN_STOCK', 'MAINTENANCE', 'RETIRED')),
    service_id uuid REFERENCES catalog_services(id),
    location varchar(120),
    owner varchar(120),
    serial_number varchar(80),
    acquired_on date,
    cost numeric(12,2) CHECK (cost IS NULL OR cost >= 0),
    notes varchar(1000),
    created_by varchar(254),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0
);
CREATE INDEX idx_ci_service ON configuration_items(service_id);

-- Relaciones entre CI: permiten ver qué se afecta si uno falla o cambia.
CREATE TABLE ci_relations (
    parent_id uuid NOT NULL REFERENCES configuration_items(id),
    child_id uuid NOT NULL REFERENCES configuration_items(id),
    relation varchar(16) NOT NULL CHECK (relation IN ('DEPENDS_ON', 'RUNS_ON', 'CONNECTS_TO')),
    PRIMARY KEY (parent_id, child_id),
    CONSTRAINT ck_ci_relation_self CHECK (parent_id <> child_id)
);

-- Versión (release): conjunto de cambios que se prueba y se despliega junto.
CREATE SEQUENCE release_code_seq;
CREATE TABLE releases (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    name varchar(160) NOT NULL CHECK (length(trim(name)) > 0),
    version_label varchar(32) NOT NULL,
    description varchar(2000),
    service_id uuid NOT NULL REFERENCES catalog_services(id),
    status varchar(16) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'TESTING', 'READY', 'DEPLOYED', 'ROLLED_BACK')),
    planned_date date,
    deployed_at timestamptz,
    deployed_by varchar(254),
    rollback_reason varchar(1000),
    created_by varchar(254),
    created_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0
);

-- Validación y pruebas del servicio: cada versión debe aprobar sus pruebas antes de desplegarse.
CREATE TABLE release_tests (
    id uuid PRIMARY KEY,
    release_id uuid NOT NULL REFERENCES releases(id),
    name varchar(160) NOT NULL CHECK (length(trim(name)) > 0),
    test_type varchar(20) NOT NULL CHECK (test_type IN ('FUNCTIONAL', 'PERFORMANCE', 'SECURITY', 'USER_ACCEPTANCE')),
    expected_result varchar(500),
    result varchar(8) NOT NULL DEFAULT 'PENDING' CHECK (result IN ('PENDING', 'PASSED', 'FAILED')),
    observation varchar(1000),
    executed_by varchar(254),
    executed_at timestamptz
);
CREATE INDEX idx_release_tests_release ON release_tests(release_id);

-- Solicitud de cambio (RFC). Estándar: preaprobado. Normal: evaluación y aprobación del CAB. Emergencia: aprobación rápida.
CREATE SEQUENCE change_code_seq;
CREATE TABLE changes (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
    description varchar(4000) NOT NULL,
    reason varchar(1000) NOT NULL,
    change_type varchar(16) NOT NULL CHECK (change_type IN ('STANDARD', 'NORMAL', 'EMERGENCY')),
    service_id uuid NOT NULL REFERENCES catalog_services(id),
    ci_id uuid REFERENCES configuration_items(id),
    release_id uuid REFERENCES releases(id),
    implementation_plan varchar(2000) NOT NULL,
    rollback_plan varchar(2000) NOT NULL,
    test_plan varchar(2000),
    risk varchar(8) CHECK (risk IN ('LOW', 'MEDIUM', 'HIGH')),
    impact_assessment varchar(2000),
    status varchar(16) NOT NULL DEFAULT 'REGISTERED'
        CHECK (status IN ('REGISTERED', 'ASSESSED', 'APPROVED', 'REJECTED', 'SCHEDULED', 'IMPLEMENTED', 'FAILED', 'CLOSED')),
    decision_note varchar(1000),
    scheduled_start timestamptz,
    scheduled_end timestamptz,
    implemented_at timestamptz,
    implementation_note varchar(1000),
    review_note varchar(2000),
    requested_by varchar(254),
    assessed_by varchar(254),
    decided_by varchar(254),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT ck_change_window CHECK (scheduled_end IS NULL OR scheduled_end > scheduled_start)
);
CREATE INDEX idx_changes_status ON changes(status, created_at DESC);

INSERT INTO identity_permissions (name, description) VALUES
    ('transition:manage', 'Registrar cambios, versiones, pruebas y elementos de configuración'),
    ('changes:approve', 'Aprobar o rechazar cambios como Comité de Cambios (CAB)');

INSERT INTO identity_role_permissions (role_name, permission_name) VALUES
    ('ROLE_TECHNICIAN', 'transition:manage'), ('ROLE_ADMIN', 'transition:manage'), ('ROLE_ADMIN', 'changes:approve');

-- CMDB inicial con los componentes que sostienen el catálogo; se ajusta desde la aplicación.
INSERT INTO configuration_items (id, code, name, ci_type, status, service_id, location, owner, created_by, created_at, updated_at)
SELECT gen_random_uuid(), 'CI-' || lpad(nextval('ci_code_seq')::text, 4, '0'), c.name, c.ci_type, 'IN_USE', s.id, c.location, 'Service Desk TI',
       'sistema', now(), now()
FROM (VALUES
    (1, 'Servidor de la plataforma virtual', 'SERVER', 'Plataforma virtual', 'Centro de datos'),
    (2, 'Moodle (aula virtual)', 'SOFTWARE', 'Plataforma virtual', 'Servidor de la plataforma virtual'),
    (3, 'Sistema de matrícula', 'SOFTWARE', 'Matrícula', 'Servidor de aplicaciones'),
    (4, 'Router principal', 'NETWORK', 'Internet y Wi-Fi', 'Sala de comunicaciones'),
    (5, 'Puntos de acceso Wi-Fi de aulas', 'NETWORK', 'Internet y Wi-Fi', 'Aulas y laboratorios'),
    (6, 'Proyectores de aulas', 'HARDWARE', 'Proyectores', 'Aulas')
) AS c(position, name, ci_type, service, location)
JOIN catalog_services s ON s.name = c.service
ORDER BY c.position;

INSERT INTO ci_relations (parent_id, child_id, relation)
SELECT a.id, b.id, 'RUNS_ON' FROM configuration_items a, configuration_items b
WHERE a.name = 'Moodle (aula virtual)' AND b.name = 'Servidor de la plataforma virtual';
INSERT INTO ci_relations (parent_id, child_id, relation)
SELECT a.id, b.id, 'CONNECTS_TO' FROM configuration_items a, configuration_items b
WHERE a.name = 'Puntos de acceso Wi-Fi de aulas' AND b.name = 'Router principal';
