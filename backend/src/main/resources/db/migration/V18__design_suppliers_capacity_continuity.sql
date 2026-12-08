-- Diseño del servicio (sílabo semanas 6 a 8): proveedores, capacidad y continuidad del servicio.
-- La disponibilidad real ya se mide en Operaciones (V15) y la seguridad de accesos en V13.
-- ISO/IEC 20000-1: 8.3.4 proveedores, 8.4.3 capacidad, 8.7.2 continuidad.

-- Proveedores externos y su contrato.
CREATE SEQUENCE supplier_code_seq;
CREATE TABLE suppliers (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    name varchar(160) NOT NULL CHECK (length(trim(name)) > 0),
    supplied varchar(300) NOT NULL CHECK (length(trim(supplied)) > 0),
    service_id uuid REFERENCES catalog_services(id),
    contact_name varchar(120),
    contact_email varchar(254),
    contract_start date NOT NULL,
    contract_end date NOT NULL,
    annual_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (annual_cost >= 0),
    agreed_terms varchar(1000),
    status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ENDED')),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0,
    CONSTRAINT ck_supplier_contract CHECK (contract_end >= contract_start)
);

-- Evaluación periódica del desempeño del proveedor (1 a 5).
CREATE TABLE supplier_evaluations (
    id uuid PRIMARY KEY,
    supplier_id uuid NOT NULL REFERENCES suppliers(id),
    period varchar(20) NOT NULL,
    quality smallint NOT NULL CHECK (quality BETWEEN 1 AND 5),
    punctuality smallint NOT NULL CHECK (punctuality BETWEEN 1 AND 5),
    support smallint NOT NULL CHECK (support BETWEEN 1 AND 5),
    note varchar(1000),
    evaluated_by varchar(254) NOT NULL,
    evaluated_at timestamptz NOT NULL,
    CONSTRAINT uq_supplier_period UNIQUE (supplier_id, period)
);

-- Capacidad: cuánto aguanta cada recurso y cuánto se está usando.
CREATE TABLE capacity_resources (
    id uuid PRIMARY KEY,
    name varchar(160) NOT NULL UNIQUE,
    service_id uuid REFERENCES catalog_services(id),
    unit varchar(30) NOT NULL,
    capacity numeric(12,2) NOT NULL CHECK (capacity > 0),
    current_usage numeric(12,2) NOT NULL DEFAULT 0 CHECK (current_usage >= 0),
    threshold_percent smallint NOT NULL DEFAULT 80 CHECK (threshold_percent BETWEEN 1 AND 100),
    updated_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0
);

CREATE TABLE capacity_readings (
    id uuid PRIMARY KEY,
    resource_id uuid NOT NULL REFERENCES capacity_resources(id),
    usage numeric(12,2) NOT NULL CHECK (usage >= 0),
    capacity numeric(12,2) NOT NULL,
    recorded_by varchar(254) NOT NULL,
    recorded_at timestamptz NOT NULL
);
CREATE INDEX idx_capacity_readings ON capacity_readings(resource_id, recorded_at DESC);

-- Continuidad: un plan por servicio con tiempos objetivo de recuperación.
CREATE TABLE continuity_plans (
    id uuid PRIMARY KEY,
    service_id uuid NOT NULL UNIQUE REFERENCES catalog_services(id),
    rto_hours numeric(6,1) NOT NULL CHECK (rto_hours > 0),
    rpo_hours numeric(6,1) NOT NULL CHECK (rpo_hours >= 0),
    backup_frequency varchar(80) NOT NULL,
    strategy varchar(1000) NOT NULL,
    recovery_steps varchar(4000) NOT NULL,
    responsible varchar(120) NOT NULL,
    updated_by varchar(254) NOT NULL,
    updated_at timestamptz NOT NULL,
    version bigint NOT NULL DEFAULT 0
);

CREATE TABLE continuity_tests (
    id uuid PRIMARY KEY,
    plan_id uuid NOT NULL REFERENCES continuity_plans(id),
    tested_on date NOT NULL,
    scenario varchar(300) NOT NULL,
    result varchar(16) NOT NULL CHECK (result IN ('PASSED', 'PARTIAL', 'FAILED')),
    recovery_minutes integer NOT NULL CHECK (recovery_minutes >= 0),
    note varchar(1000),
    recorded_by varchar(254) NOT NULL,
    recorded_at timestamptz NOT NULL
);

INSERT INTO identity_permissions (name, description) VALUES
    ('design:manage', 'Registrar mediciones de capacidad y pruebas de continuidad'),
    ('suppliers:manage', 'Registrar proveedores, contratos y planes de continuidad');

INSERT INTO identity_role_permissions (role_name, permission_name) VALUES
    ('ROLE_TECHNICIAN', 'design:manage'), ('ROLE_ADMIN', 'design:manage'), ('ROLE_ADMIN', 'suppliers:manage');

-- Datos de partida FICTICIOS para que la vista no empiece vacía.
INSERT INTO suppliers (id, code, name, supplied, service_id, contact_name, contract_start, contract_end, annual_cost, agreed_terms, created_at, updated_at)
SELECT gen_random_uuid(), 'SUP-' || lpad(nextval('supplier_code_seq')::text, 3, '0'), p.name, p.supplied, s.id, p.contact,
       p.start::date, p.finish::date, p.cost, p.terms, now(), now()
FROM (VALUES
    (1, 'Proveedor de Internet (ficticio)', 'Enlace dedicado de 500 Mbps', 'Internet y Wi-Fi', 'Mesa de ayuda del proveedor', '2026-01-01', '2026-12-31', 36000, 'Disponibilidad 99.5 %, atención de caídas en 4 horas'),
    (2, 'Soporte de proyectores (ficticio)', 'Mantenimiento preventivo y lámparas', 'Proyectores', 'Técnico asignado', '2026-03-01', '2027-02-28', 8400, 'Visita en 48 horas, mantenimiento cada semestre'),
    (3, 'Hosting en la nube (ficticio)', 'Servidor y copias de seguridad del aula virtual', 'Plataforma virtual', 'Soporte en línea', '2026-01-15', '2027-01-14', 24000, 'Copia diaria, restauración en 8 horas')
) AS p(position, name, supplied, service, contact, start, finish, cost, terms)
JOIN catalog_services s ON s.name = p.service
ORDER BY p.position;

INSERT INTO capacity_resources (id, name, service_id, unit, capacity, current_usage, updated_at)
SELECT gen_random_uuid(), r.name, s.id, r.unit, r.capacity, r.usage, now()
FROM (VALUES
    ('Ancho de banda de internet', 'Internet y Wi-Fi', 'Mbps', 500, 410),
    ('Usuarios simultáneos del aula virtual', 'Plataforma virtual', 'usuarios', 800, 520),
    ('Almacenamiento del servidor', 'Plataforma virtual', 'GB', 2000, 1500),
    ('Buzones de correo', 'Correo institucional', 'cuentas', 6000, 4200)
) AS r(name, service, unit, capacity, usage)
JOIN catalog_services s ON s.name = r.service;

INSERT INTO continuity_plans (id, service_id, rto_hours, rpo_hours, backup_frequency, strategy, recovery_steps, responsible, updated_by, updated_at)
SELECT gen_random_uuid(), s.id, c.rto, c.rpo, c.backup, c.strategy, c.steps, 'Jefatura de TI', 'sistema', now()
FROM (VALUES
    ('Plataforma virtual', 8, 24, 'Diaria a las 02:00', 'Restaurar en el servidor de respaldo del proveedor de hosting.', '1. Avisar a docentes y estudiantes.\n2. Activar el servidor de respaldo.\n3. Restaurar la última copia.\n4. Probar ingreso y entrega de tareas.\n5. Comunicar el restablecimiento.'),
    ('Matrícula', 4, 4, 'Cada 4 horas en periodo de matrícula', 'Reanudar en el servidor de aplicaciones secundario.', '1. Suspender la matrícula en línea.\n2. Levantar el servidor secundario.\n3. Restaurar la base de datos.\n4. Validar con 3 matrículas de prueba.\n5. Reabrir la matrícula.')
) AS c(service, rto, rpo, backup, strategy, steps)
JOIN catalog_services s ON s.name = c.service;
