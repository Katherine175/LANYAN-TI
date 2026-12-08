-- Transición del servicio: gestión del conocimiento (sílabo semana 10).
-- Un artículo nace como borrador, se publica para todos y se retira cuando deja de servir.
-- Puede nacer de un error conocido para que la solución no se pierda. ISO/IEC 20000-1, 7.5 (información documentada).

CREATE SEQUENCE article_code_seq;
CREATE TABLE knowledge_articles (
    id uuid PRIMARY KEY,
    code varchar(16) NOT NULL UNIQUE,
    title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
    summary varchar(300) NOT NULL CHECK (length(trim(summary)) > 0),
    content varchar(8000) NOT NULL CHECK (length(trim(content)) > 0),
    service_id uuid REFERENCES catalog_services(id),
    problem_id uuid REFERENCES problems(id),
    audience varchar(8) NOT NULL DEFAULT 'ALL' CHECK (audience IN ('ALL', 'STAFF')),
    status varchar(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'RETIRED')),
    views integer NOT NULL DEFAULT 0,
    author varchar(254),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    published_at timestamptz,
    version bigint NOT NULL DEFAULT 0
);
CREATE INDEX idx_articles_status ON knowledge_articles(status, updated_at DESC);

-- Una valoración por persona y artículo: "me ayudó" o "no me ayudó".
CREATE TABLE knowledge_votes (
    article_id uuid NOT NULL REFERENCES knowledge_articles(id),
    user_id uuid NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
    helpful boolean NOT NULL,
    voted_at timestamptz NOT NULL,
    PRIMARY KEY (article_id, user_id)
);

INSERT INTO identity_permissions (name, description) VALUES
    ('knowledge:manage', 'Redactar, publicar y retirar artículos de conocimiento');
INSERT INTO identity_role_permissions (role_name, permission_name) VALUES
    ('ROLE_TECHNICIAN', 'knowledge:manage'), ('ROLE_ADMIN', 'knowledge:manage');
