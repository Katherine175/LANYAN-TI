package pe.edu.unp.lanyan.improvement;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.edu.unp.lanyan.audit.application.AuditService;
import pe.edu.unp.lanyan.audit.domain.AuditAction;
import pe.edu.unp.lanyan.shared.application.ApiException;

/**
 * Mejora continua del servicio: cada iniciativa recorre los 7 pasos de la mejora y, con ellos, el ciclo
 * PDCA (pasos 1-2 planificar, 3-4 hacer, 5-6 verificar, 7 actuar). ISO/IEC 20000-1, 10.2.
 */
@Service
@Transactional(readOnly = true)
public class ImprovementService {
    public record StepNote(int step, String stepName, String note, BigDecimal measuredValue, String recordedBy, Instant recordedAt) { }
    public record InitiativeView(UUID id, String code, String title, UUID serviceId, String serviceName, String origin, String metric,
            BigDecimal baseline, BigDecimal target, BigDecimal currentValue, int step, String stepName, String pdca, String status, String owner,
            String resultNote, boolean targetReached, Instant createdAt, Instant closedAt, List<StepNote> history, long version) { }
    public record CreateInitiativeRequest(@NotBlank @Size(max = 160) String title, UUID serviceId,
            @NotNull @Pattern(regexp = "SLA|SURVEY|PROBLEM|CAPACITY|AUDIT|SUGGESTION") String origin, @NotBlank @Size(max = 160) String metric,
            @NotNull BigDecimal baseline, @NotNull BigDecimal target, @NotBlank @Size(max = 2000) String vision) { }
    public record AdvanceRequest(@NotBlank @Size(max = 2000) String note, BigDecimal measuredValue, @NotNull Long version) { }
    public record CloseRequest(@NotBlank @Size(max = 2000) String result, @NotNull BigDecimal finalValue, @NotNull Long version) { }

    static final String[] STEPS = {"", "Identificar la estrategia de mejora", "Definir qué se medirá", "Recopilar los datos", "Procesar los datos",
            "Analizar la información", "Presentar y usar la información", "Implementar la mejora"};

    static String pdca(int step) { return step <= 2 ? "PLAN" : step <= 4 ? "DO" : step <= 6 ? "CHECK" : "ACT"; }

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public ImprovementService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    @PreAuthorize("hasAuthority('improvement:manage')")
    public List<InitiativeView> list() {
        return jdbc.queryForList("SELECT id FROM improvement_initiatives ORDER BY status DESC, created_at DESC", UUID.class).stream().map(this::find).toList();
    }

    /** La iniciativa nace en el paso 1 con la visión (qué se quiere lograr) como primera nota. */
    @Transactional
    @PreAuthorize("hasAuthority('improvement:manage')")
    public InitiativeView create(CreateInitiativeRequest body) {
        var id = UUID.randomUUID();
        var code = "MEJ-%03d".formatted(jdbc.queryForObject("SELECT nextval('improvement_code_seq')", Long.class));
        var now = now();
        jdbc.update("""
                INSERT INTO improvement_initiatives (id, code, title, service_id, origin, metric, baseline, target, current_value, owner, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.title().trim(), body.serviceId(), body.origin(), body.metric().trim(), body.baseline(), body.target(),
                body.baseline(), actor(), now);
        note(id, 1, body.vision().trim(), body.baseline());
        audit.record(AuditAction.IMPROVEMENT_CREATED, "IMPROVEMENT", id.toString(), code + " " + body.title().trim());
        return find(id);
    }

    /** Deja constancia de lo hecho en el paso actual y pasa al siguiente. */
    @Transactional
    @PreAuthorize("hasAuthority('improvement:manage')")
    public InitiativeView advance(UUID id, AdvanceRequest body) {
        var current = find(id);
        if (!"OPEN".equals(current.status())) throw new ApiException(HttpStatus.CONFLICT, "IMPROVEMENT_CLOSED", "La iniciativa ya está cerrada.");
        if (current.step() >= 7) throw new ApiException(HttpStatus.CONFLICT, "LAST_STEP", "Está en el último paso: ciérrala con el resultado.");
        var updated = jdbc.update("""
                UPDATE improvement_initiatives SET step = step + 1, current_value = coalesce(?, current_value), version = version + 1
                WHERE id = ? AND version = ?
                """, body.measuredValue(), id, body.version());
        if (updated == 0) throw stale();
        note(id, current.step(), body.note().trim(), body.measuredValue());
        audit.record(AuditAction.IMPROVEMENT_ADVANCED, "IMPROVEMENT", id.toString(), "paso " + current.step() + " a " + (current.step() + 1));
        return find(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('improvement:manage')")
    public InitiativeView close(UUID id, CloseRequest body) {
        var current = find(id);
        if (!"OPEN".equals(current.status())) throw new ApiException(HttpStatus.CONFLICT, "IMPROVEMENT_CLOSED", "La iniciativa ya está cerrada.");
        if (current.step() < 7) throw new ApiException(HttpStatus.CONFLICT, "STEPS_PENDING", "Faltan pasos antes de implementar y cerrar la mejora.");
        var updated = jdbc.update("""
                UPDATE improvement_initiatives SET status = 'CLOSED', current_value = ?, result_note = ?, closed_at = ?, version = version + 1
                WHERE id = ? AND version = ?
                """, body.finalValue(), body.result().trim(), now(), id, body.version());
        if (updated == 0) throw stale();
        note(id, 7, body.result().trim(), body.finalValue());
        var result = find(id);
        audit.record(AuditAction.IMPROVEMENT_CLOSED, "IMPROVEMENT", id.toString(), result.targetReached() ? "meta alcanzada" : "meta no alcanzada");
        return result;
    }

    private void note(UUID id, int step, String text, BigDecimal value) {
        jdbc.update("INSERT INTO improvement_steps (id, initiative_id, step, note, measured_value, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), id, step, text, value, actor() == null ? "sistema" : actor(), now());
    }

    private InitiativeView find(UUID id) {
        var history = jdbc.query("SELECT * FROM improvement_steps WHERE initiative_id = ? ORDER BY recorded_at",
                (rs, i) -> new StepNote(rs.getInt("step"), STEPS[rs.getInt("step")], rs.getString("note"), rs.getBigDecimal("measured_value"),
                        rs.getString("recorded_by"), rs.getTimestamp("recorded_at").toInstant()), id);
        return jdbc.query("""
                SELECT i.*, s.name AS service_name FROM improvement_initiatives i LEFT JOIN catalog_services s ON s.id = i.service_id WHERE i.id = ?
                """, (rs, n) -> {
            var step = rs.getInt("step");
            var baseline = rs.getBigDecimal("baseline");
            var target = rs.getBigDecimal("target");
            var value = rs.getBigDecimal("current_value");
            // La meta puede ser subir (p. ej. % de SLA) o bajar (p. ej. horas de resolución).
            var reached = value != null && (target.compareTo(baseline) >= 0 ? value.compareTo(target) >= 0 : value.compareTo(target) <= 0);
            var closed = rs.getTimestamp("closed_at");
            return new InitiativeView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("title"), rs.getObject("service_id", UUID.class),
                    rs.getString("service_name"), rs.getString("origin"), rs.getString("metric"), baseline, target, value, step, STEPS[step], pdca(step),
                    rs.getString("status"), rs.getString("owner"), rs.getString("result_note"), reached, rs.getTimestamp("created_at").toInstant(),
                    closed == null ? null : closed.toInstant(), history, rs.getLong("version"));
        }, id).stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "IMPROVEMENT_NOT_FOUND", "Iniciativa no encontrada."));
    }

    private static ApiException stale() {
        return new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Otra persona modificó esta iniciativa. Recarga la lista.");
    }
    private static Timestamp now() { return Timestamp.from(Instant.now()); }
    private static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? null : auth.getName();
    }
}
