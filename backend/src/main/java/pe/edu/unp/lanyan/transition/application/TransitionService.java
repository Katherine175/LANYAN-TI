package pe.edu.unp.lanyan.transition.application;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.edu.unp.lanyan.audit.application.AuditService;
import pe.edu.unp.lanyan.audit.domain.AuditAction;
import pe.edu.unp.lanyan.shared.application.ApiException;
import pe.edu.unp.lanyan.transition.api.TransitionDtos.*;

/**
 * Transición del servicio: gestión de cambios (con evaluación y CAB), versiones y despliegues con
 * validación y pruebas. ISO/IEC 20000-1, 8.5.1 y 8.5.3.
 */
@Service
@Transactional(readOnly = true)
public class TransitionService {
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final Clock clock = Clock.systemUTC();

    public TransitionService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    // ---------------------------------------------------------------- Cambios

    @PreAuthorize("hasAuthority('transition:manage')")
    public List<ChangeView> changes() {
        return jdbc.query(CHANGE_SELECT + " ORDER BY c.created_at DESC LIMIT 200", (rs, i) -> change(rs));
    }

    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView change(UUID id) { return findChange(id); }

    /** Un cambio estándar es de bajo riesgo y procedimiento conocido: queda preaprobado. */
    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView register(CreateChangeRequest body) {
        requireService(body.serviceId());
        if (body.ciId() != null) requireCi(body.ciId());
        var id = UUID.randomUUID();
        var now = now();
        var standard = "STANDARD".equals(body.changeType());
        var code = "CHG-%04d".formatted(jdbc.queryForObject("SELECT nextval('change_code_seq')", Long.class));
        jdbc.update("""
                INSERT INTO changes (id, code, title, description, reason, change_type, service_id, ci_id, implementation_plan, rollback_plan,
                    test_plan, risk, status, decision_note, decided_by, requested_by, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.title().trim(), body.description().trim(), body.reason().trim(), body.changeType(), body.serviceId(),
                body.ciId(), body.implementationPlan().trim(), body.rollbackPlan().trim(), blank(body.testPlan()), standard ? "LOW" : null,
                standard ? "APPROVED" : "REGISTERED", standard ? "Cambio estándar preaprobado." : null, standard ? actor() : null, actor(), now, now);
        audit.record(AuditAction.CHANGE_REGISTERED, "CHANGE", id.toString(), code + "; tipo=" + body.changeType());
        return findChange(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView assess(UUID id, AssessChangeRequest body) {
        move(id, "status = 'ASSESSED', risk = ?, impact_assessment = ?, assessed_by = ?", "status = 'REGISTERED' AND change_type <> 'STANDARD'",
                body.risk(), body.impactAssessment().trim(), actor());
        audit.record(AuditAction.CHANGE_ASSESSED, "CHANGE", id.toString(), "riesgo=" + body.risk());
        return findChange(id);
    }

    /** CAB: decide sobre cambios evaluados. Una emergencia puede decidirse sin esperar la evaluación completa. */
    @Transactional
    @PreAuthorize("hasAuthority('changes:approve')")
    public ChangeView decide(UUID id, DecisionRequest body) {
        if (!body.approved() && (body.note() == null || body.note().isBlank())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "REASON_REQUIRED", "Indica el motivo del rechazo.");
        }
        move(id, "status = ?, decision_note = ?, decided_by = ?, risk = COALESCE(risk, 'HIGH')",
                "(status = 'ASSESSED' OR (status = 'REGISTERED' AND change_type = 'EMERGENCY'))",
                body.approved() ? "APPROVED" : "REJECTED", blank(body.note()), actor());
        audit.record(body.approved() ? AuditAction.CHANGE_APPROVED : AuditAction.CHANGE_REJECTED, "CHANGE", id.toString(), blank(body.note()));
        return findChange(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView schedule(UUID id, ScheduleChangeRequest body) {
        if (!body.end().isAfter(body.start())) throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WINDOW", "El fin debe ser posterior al inicio.");
        if (!body.start().isAfter(Instant.now(clock))) throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_WINDOW", "Programa el cambio a futuro.");
        move(id, "status = 'SCHEDULED', scheduled_start = ?, scheduled_end = ?", "status IN ('APPROVED', 'SCHEDULED')",
                Timestamp.from(body.start()), Timestamp.from(body.end()));
        audit.record(AuditAction.CHANGE_SCHEDULED, "CHANGE", id.toString(), body.start() + " a " + body.end());
        return findChange(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView implement(UUID id, ImplementChangeRequest body) {
        move(id, "status = ?, implemented_at = ?, implementation_note = ?", "status IN ('APPROVED', 'SCHEDULED')",
                body.successful() ? "IMPLEMENTED" : "FAILED", now(), body.note().trim());
        audit.record(body.successful() ? AuditAction.CHANGE_IMPLEMENTED : AuditAction.CHANGE_FAILED, "CHANGE", id.toString(), body.note().trim());
        return findChange(id);
    }

    /** Revisión post-implementación (PIR): se cierra el cambio con lo aprendido. */
    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ChangeView review(UUID id, ReviewChangeRequest body) {
        move(id, "status = 'CLOSED', review_note = ?", "status IN ('IMPLEMENTED', 'FAILED', 'REJECTED')", body.review().trim());
        audit.record(AuditAction.CHANGE_CLOSED, "CHANGE", id.toString(), null);
        return findChange(id);
    }

    // ---------------------------------------------------------------- Versiones y despliegues

    @PreAuthorize("hasAuthority('transition:manage')")
    public List<ReleaseView> releases() {
        return jdbc.query(RELEASE_SELECT + " ORDER BY r.created_at DESC LIMIT 100", (rs, i) -> rs.getObject("id", UUID.class))
                .stream().map(this::findRelease).toList();
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ReleaseView createRelease(CreateReleaseRequest body) {
        requireService(body.serviceId());
        var id = UUID.randomUUID();
        var code = "REL-%04d".formatted(jdbc.queryForObject("SELECT nextval('release_code_seq')", Long.class));
        jdbc.update("""
                INSERT INTO releases (id, code, name, version_label, description, service_id, planned_date, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.name().trim(), body.versionLabel().trim(), blank(body.description()), body.serviceId(),
                body.plannedDate() == null ? null : Date.valueOf(body.plannedDate()), actor(), now());
        for (var changeId : body.changeIds() == null ? List.<UUID>of() : body.changeIds()) {
            if (jdbc.update("UPDATE changes SET release_id = ?, updated_at = ?, version = version + 1 WHERE id = ? AND release_id IS NULL "
                    + "AND status IN ('APPROVED', 'SCHEDULED')", id, now(), changeId) == 0) {
                throw new ApiException(HttpStatus.CONFLICT, "CHANGE_NOT_RELEASABLE",
                        "Solo se agregan a una versión cambios aprobados o programados que no estén en otra versión.");
            }
        }
        audit.record(AuditAction.RELEASE_CREATED, "RELEASE", id.toString(), code + " " + body.versionLabel().trim());
        return findRelease(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ReleaseView addTest(UUID releaseId, AddTestRequest body) {
        var release = findRelease(releaseId);
        if (!List.of("PLANNED", "TESTING", "READY").contains(release.status())) throw releaseState();
        jdbc.update("INSERT INTO release_tests (id, release_id, name, test_type, expected_result) VALUES (?, ?, ?, ?, ?)",
                UUID.randomUUID(), releaseId, body.name().trim(), body.testType(), blank(body.expectedResult()));
        jdbc.update("UPDATE releases SET status = 'TESTING', version = version + 1 WHERE id = ?", releaseId);
        return findRelease(releaseId);
    }

    /** Validación: la versión queda lista solo cuando todas sus pruebas pasaron. */
    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ReleaseView recordResult(UUID releaseId, UUID testId, TestResultRequest body) {
        var release = findRelease(releaseId);
        if (!List.of("TESTING", "READY").contains(release.status())) throw releaseState();
        if (jdbc.update("UPDATE release_tests SET result = ?, observation = ?, executed_by = ?, executed_at = ? WHERE id = ? AND release_id = ?",
                body.result(), blank(body.observation()), actor(), now(), testId, releaseId) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "TEST_NOT_FOUND", "Prueba no encontrada.");
        }
        var pending = jdbc.queryForObject("SELECT count(*) FROM release_tests WHERE release_id = ? AND result <> 'PASSED'", Long.class, releaseId);
        jdbc.update("UPDATE releases SET status = ?, version = version + 1 WHERE id = ?", pending == 0 ? "READY" : "TESTING", releaseId);
        audit.record(AuditAction.RELEASE_TEST_RECORDED, "RELEASE", releaseId.toString(), release.code() + "; " + body.result());
        return findRelease(releaseId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ReleaseView deploy(UUID releaseId) {
        var release = findRelease(releaseId);
        if (!"READY".equals(release.status())) {
            throw new ApiException(HttpStatus.CONFLICT, "RELEASE_NOT_READY", "La versión solo se despliega cuando todas sus pruebas pasaron.");
        }
        jdbc.update("UPDATE releases SET status = 'DEPLOYED', deployed_at = ?, deployed_by = ?, version = version + 1 WHERE id = ?",
                now(), actor(), releaseId);
        jdbc.update("UPDATE changes SET status = 'IMPLEMENTED', implemented_at = ?, implementation_note = ?, updated_at = ?, version = version + 1 "
                + "WHERE release_id = ? AND status IN ('APPROVED', 'SCHEDULED')", now(), "Desplegado en " + release.code() + ".", now(), releaseId);
        audit.record(AuditAction.RELEASE_DEPLOYED, "RELEASE", releaseId.toString(), release.code());
        return findRelease(releaseId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public ReleaseView rollback(UUID releaseId, RollbackRequest body) {
        var release = findRelease(releaseId);
        if (!"DEPLOYED".equals(release.status())) throw releaseState();
        jdbc.update("UPDATE releases SET status = 'ROLLED_BACK', rollback_reason = ?, version = version + 1 WHERE id = ?", body.reason().trim(), releaseId);
        jdbc.update("UPDATE changes SET status = 'FAILED', implementation_note = ?, updated_at = ?, version = version + 1 "
                + "WHERE release_id = ? AND status = 'IMPLEMENTED'", "Revertido: " + body.reason().trim(), now(), releaseId);
        audit.record(AuditAction.RELEASE_ROLLED_BACK, "RELEASE", releaseId.toString(), body.reason().trim());
        return findRelease(releaseId);
    }

    // ---------------------------------------------------------------- Apoyo

    private void move(UUID id, String set, String when, Object... args) {
        var params = new Object[args.length + 2];
        System.arraycopy(args, 0, params, 0, args.length);
        params[args.length] = now();
        params[args.length + 1] = id;
        if (jdbc.update("UPDATE changes SET " + set + ", updated_at = ?, version = version + 1 WHERE id = ? AND " + when, params) == 0) {
            findChange(id);
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_TRANSITION", "Esta acción no corresponde al estado actual del cambio.");
        }
    }

    private static final String CHANGE_SELECT = """
            SELECT c.*, s.name AS service_name, ci.name AS ci_name, r.code AS release_code FROM changes c
            JOIN catalog_services s ON s.id = c.service_id LEFT JOIN configuration_items ci ON ci.id = c.ci_id
            LEFT JOIN releases r ON r.id = c.release_id
            """;
    private static final String RELEASE_SELECT = "SELECT r.*, s.name AS service_name FROM releases r JOIN catalog_services s ON s.id = r.service_id";

    private ChangeView findChange(UUID id) {
        return jdbc.query(CHANGE_SELECT + " WHERE c.id = ?", (rs, i) -> change(rs), id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CHANGE_NOT_FOUND", "Cambio no encontrado."));
    }

    private ReleaseView findRelease(UUID id) {
        var tests = jdbc.query("SELECT * FROM release_tests WHERE release_id = ? ORDER BY name", (rs, i) -> new TestView(rs.getObject("id", UUID.class),
                rs.getString("name"), rs.getString("test_type"), rs.getString("expected_result"), rs.getString("result"), rs.getString("observation"),
                rs.getString("executed_by"), instant(rs.getTimestamp("executed_at"))), id);
        var changes = jdbc.queryForList("SELECT code FROM changes WHERE release_id = ? ORDER BY code", String.class, id);
        return jdbc.query(RELEASE_SELECT + " WHERE r.id = ?", (rs, i) -> new ReleaseView(rs.getObject("id", UUID.class), rs.getString("code"),
                rs.getString("name"), rs.getString("version_label"), rs.getString("description"), rs.getObject("service_id", UUID.class),
                rs.getString("service_name"), rs.getString("status"), rs.getDate("planned_date") == null ? null : rs.getDate("planned_date").toLocalDate(),
                instant(rs.getTimestamp("deployed_at")), rs.getString("deployed_by"), rs.getString("rollback_reason"), rs.getString("created_by"),
                tests, changes), id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "RELEASE_NOT_FOUND", "Versión no encontrada."));
    }

    private static ChangeView change(ResultSet rs) throws SQLException {
        return new ChangeView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("title"), rs.getString("description"),
                rs.getString("reason"), rs.getString("change_type"), rs.getObject("service_id", UUID.class), rs.getString("service_name"),
                rs.getObject("ci_id", UUID.class), rs.getString("ci_name"), rs.getObject("release_id", UUID.class), rs.getString("release_code"),
                rs.getString("implementation_plan"), rs.getString("rollback_plan"), rs.getString("test_plan"), rs.getString("risk"),
                rs.getString("impact_assessment"), rs.getString("status"), rs.getString("decision_note"), instant(rs.getTimestamp("scheduled_start")),
                instant(rs.getTimestamp("scheduled_end")), instant(rs.getTimestamp("implemented_at")), rs.getString("implementation_note"),
                rs.getString("review_note"), rs.getString("requested_by"), rs.getString("assessed_by"), rs.getString("decided_by"),
                rs.getTimestamp("created_at").toInstant());
    }

    private ApiException releaseState() {
        return new ApiException(HttpStatus.CONFLICT, "INVALID_TRANSITION", "Esta acción no corresponde al estado actual de la versión.");
    }

    private void requireService(UUID serviceId) {
        if (jdbc.queryForObject("SELECT count(*) FROM catalog_services WHERE id = ?", Long.class, serviceId) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "SERVICE_NOT_FOUND", "Servicio no encontrado.");
        }
    }

    private void requireCi(UUID ciId) {
        if (jdbc.queryForObject("SELECT count(*) FROM configuration_items WHERE id = ?", Long.class, ciId) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "CI_NOT_FOUND", "Elemento de configuración no encontrado.");
        }
    }

    static String blank(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    static Instant instant(Timestamp value) { return value == null ? null : value.toInstant(); }
    private Timestamp now() { return Timestamp.from(Instant.now(clock)); }

    static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? null : auth.getName();
    }
}
