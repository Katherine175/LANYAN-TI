-- Estrategia del servicio (sílabo semanas 4 y 5): portafolio, gestión financiera, demanda y relaciones
-- con el usuario (encuestas de satisfacción). Mejora continua (semana 13): iniciativas con los 7 pasos y
-- el ciclo PDCA. Funciones de operación (semana 11): grupo de soporte de cada ticket.
-- ISO/IEC 20000-1: 8.2.2 planificación de servicios (portafolio), 8.4.1 presupuesto y contabilidad, 8.4.2 demanda, 8.3.2 relación
-- con el negocio y satisfacción, 10.2 mejora.

-- Portafolio: propuestas de servicios nuevos (pipeline) que la Jefatura aprueba o rechaza.
CREATE SEQUENCE portfolio_code_seq;
CREATE TABLE portfolio_proposals (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    name varchar(120) NOT NULL CHECK (length(trim(name)) > 0),
    description varchar(2000) NOT NULL,
    business_case varchar(2000) NOT NULL,
    expected_users integer NOT NULL DEFAULT 0 CHECK (expected_users >= 0),
    estimated_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (estimated_cost >= 0),
    status varchar(16) NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED', 'APPROVED', 'REJECTED')),
    decision_note varchar(1000),
    decided_by varchar(254),
    decided_at timestamptz,
    service_id uuid REFERENCES catalog_services(id),
    proposed_by varchar(254) NOT NULL,
    created_at timestamptz NOT NULL
);

-- Gestión financiera: costo de cada servicio por mes y tipo de gasto.
CREATE TABLE service_costs (
    id uuid PRIMARY KEY,
    service_id uuid NOT NULL REFERENCES catalog_services(id),
    period varchar(7) NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    category varchar(16) NOT NULL CHECK (category IN ('PERSONNEL', 'HARDWARE', 'SOFTWARE', 'SUPPLIER', 'OTHER')),
    amount numeric(12,2) NOT NULL CHECK (amount > 0),
    description varchar(300),
    recorded_by varchar(254) NOT NULL,
    recorded_at timestamptz NOT NULL
);
CREATE INDEX idx_service_costs ON service_costs(period, service_id);

-- Relación con el usuario: una encuesta por ticket resuelto, respondida por quien lo pidió.
CREATE TABLE satisfaction_surveys (
    ticket_id uuid PRIMARY KEY REFERENCES tickets(id),
    rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment varchar(1000),
    answered_by uuid REFERENCES identity_users(id) ON DELETE SET NULL,
    answered_at timestamptz NOT NULL
);

-- Mejora continua: cada iniciativa avanza por los 7 pasos y se ubica en el ciclo PDCA.
CREATE SEQUENCE improvement_code_seq;
CREATE TABLE improvement_initiatives (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
    service_id uuid REFERENCES catalog_services(id),
    origin varchar(20) NOT NULL CHECK (origin IN ('SLA', 'SURVEY', 'PROBLEM', 'CAPACITY', 'AUDIT', 'SUGGESTION')),
    metric varchar(160) NOT NULL,
    baseline numeric(12,2) NOT NULL,
    target numeric(12,2) NOT NULL,
    current_value numeric(12,2),
    step smallint NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 7),
    status varchar(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    owner varchar(254) NOT NULL,
    result_note varchar(2000),
    created_at timestamptz NOT NULL,
    closed_at timestamptz,
    version bigint NOT NULL DEFAULT 0
);

CREATE TABLE improvement_steps (
    id uuid PRIMARY KEY,
    initiative_id uuid NOT NULL REFERENCES improvement_initiatives(id),
    step smallint NOT NULL CHECK (step BETWEEN 1 AND 7),
    note varchar(2000) NOT NULL,
    measured_value numeric(12,2),
    recorded_by varchar(254) NOT NULL,
    recorded_at timestamptz NOT NULL
);
CREATE INDEX idx_improvement_steps ON improvement_steps(initiative_id, recorded_at);

-- Funciones de la operación: el ticket indica qué grupo lo atiende.
ALTER TABLE tickets ADD COLUMN support_group varchar(16) NOT NULL DEFAULT 'SERVICE_DESK'
    CHECK (support_group IN ('SERVICE_DESK', 'TECHNICAL', 'APPLICATIONS', 'OPERATIONS'));

INSERT INTO identity_permissions (name, description) VALUES
    ('strategy:manage', 'Proponer servicios, registrar costos y ver demanda y satisfacción'),
    ('portfolio:decide', 'Aprobar o rechazar propuestas del portafolio'),
    ('improvement:manage', 'Registrar y hacer avanzar iniciativas de mejora continua'),
    ('reports:read', 'Ver indicadores y reportes de gestión'),
    ('surveys:answer', 'Responder la encuesta de satisfacción de sus tickets');

INSERT INTO identity_role_permissions (role_name, permission_name) VALUES
    ('ROLE_TECHNICIAN', 'strategy:manage'), ('ROLE_ADMIN', 'strategy:manage'), ('ROLE_ADMIN', 'portfolio:decide'),
    ('ROLE_TECHNICIAN', 'improvement:manage'), ('ROLE_ADMIN', 'improvement:manage'),
    ('ROLE_TECHNICIAN', 'reports:read'), ('ROLE_ADMIN', 'reports:read'),
    ('ROLE_USER', 'surveys:answer'), ('ROLE_STUDENT', 'surveys:answer'), ('ROLE_TECHNICIAN', 'surveys:answer'), ('ROLE_ADMIN', 'surveys:answer');

-- Costos de partida FICTICIOS del mes en curso, para que el reporte financiero no empiece vacío.
INSERT INTO service_costs (id, service_id, period, category, amount, description, recorded_by, recorded_at)
SELECT gen_random_uuid(), s.id, to_char(now(), 'YYYY-MM'), c.category, c.amount, c.description, 'sistema', now()
FROM (VALUES
    ('Internet y Wi-Fi', 'SUPPLIER', 3000, 'Enlace dedicado (cuota mensual)'),
    ('Plataforma virtual', 'SUPPLIER', 2000, 'Hosting y copias de seguridad'),
    ('Plataforma virtual', 'PERSONNEL', 1800, 'Horas del administrador del aula virtual'),
    ('Proyectores', 'SUPPLIER', 700, 'Mantenimiento preventivo'),
    ('Soporte técnico', 'PERSONNEL', 4500, 'Técnicos de la mesa de ayuda')
) AS c(service, category, amount, description)
JOIN catalog_services s ON s.name = c.service;
