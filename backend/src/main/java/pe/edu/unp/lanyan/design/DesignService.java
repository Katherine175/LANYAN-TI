package pe.edu.unp.lanyan.design;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.*;
import org.springframework.dao.DuplicateKeyException;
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
 * Diseño del servicio: proveedores (contrato y evaluación), capacidad (uso frente a lo que soporta cada
 * recurso) y continuidad (RTO/RPO y pruebas del plan). ISO/IEC 20000-1, 8.3.4, 8.4.3 y 8.7.2.
 */
@Service
@Transactional(readOnly = true)
public class DesignService {
    public record SupplierView(UUID id, String code, String name, String supplied, UUID serviceId, String serviceName, String contactName,
            String contactEmail, LocalDate contractStart, LocalDate contractEnd, long daysToExpire, BigDecimal annualCost, String agreedTerms,
            String status, BigDecimal score, List<EvaluationView> evaluations, long version) { }
    public record EvaluationView(String period, int quality, int punctuality, int support, BigDecimal average, String note, String evaluatedBy,
            Instant evaluatedAt) { }
    public record SaveSupplierRequest(@NotBlank @Size(max = 160) String name, @NotBlank @Size(max = 300) String supplied, UUID serviceId,
            @Size(max = 120) String contactName, @Email @Size(max = 254) String contactEmail, @NotNull LocalDate contractStart,
            @NotNull LocalDate contractEnd, @NotNull @DecimalMin("0") BigDecimal annualCost, @Size(max = 1000) String agreedTerms,
            @Pattern(regexp = "ACTIVE|SUSPENDED|ENDED") String status, Long version) { }
    public record EvaluateRequest(@NotBlank @Size(max = 20) String period, @Min(1) @Max(5) int quality, @Min(1) @Max(5) int punctuality,
            @Min(1) @Max(5) int support, @Size(max = 1000) String note) { }

    public record CapacityView(UUID id, String name, UUID serviceId, String serviceName, String unit, BigDecimal capacity, BigDecimal currentUsage,
            BigDecimal usagePercent, int thresholdPercent, String level, List<ReadingView> readings, Instant updatedAt, long version) { }
    public record ReadingView(BigDecimal usage, BigDecimal capacity, String recordedBy, Instant recordedAt) { }
    public record CapacityReadingRequest(@NotNull @DecimalMin("0") BigDecimal usage, @DecimalMin(value = "0", inclusive = false) BigDecimal capacity) { }
    public record CreateCapacityRequest(@NotBlank @Size(max = 160) String name, UUID serviceId, @NotBlank @Size(max = 30) String unit,
            @NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal capacity, @NotNull @DecimalMin("0") BigDecimal currentUsage,
            @Min(1) @Max(100) Integer thresholdPercent) { }

    public record PlanView(UUID id, UUID serviceId, String serviceName, BigDecimal rtoHours, BigDecimal rpoHours, String backupFrequency,
            String strategy, String recoverySteps, String responsible, String updatedBy, Instant updatedAt, LocalDate lastTestedOn,
            String lastResult, List<ContinuityTestView> tests, long version) { }
    public record ContinuityTestView(UUID id, LocalDate testedOn, String scenario, String result, int recoveryMinutes, boolean withinRto,
            String note, String recordedBy) { }
    public record SavePlanRequest(@NotNull UUID serviceId, @NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal rtoHours,
            @NotNull @DecimalMin("0") BigDecimal rpoHours, @NotBlank @Size(max = 80) String backupFrequency, @NotBlank @Size(max = 1000) String strategy,
            @NotBlank @Size(max = 4000) String recoverySteps, @NotBlank @Size(max = 120) String responsible, Long version) { }
    public record ContinuityTestRequest(@NotNull LocalDate testedOn, @NotBlank @Size(max = 300) String scenario,
            @NotNull @Pattern(regexp = "PASSED|PARTIAL|FAILED") String result, @Min(0) int recoveryMinutes, @Size(max = 1000) String note) { }

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public DesignService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    // ------------------------------------------------------------ Proveedores

    @PreAuthorize("hasAuthority('design:manage')")
    public List<SupplierView> suppliers() {
        return jdbc.queryForList("SELECT id FROM suppliers ORDER BY status, contract_end", UUID.class).stream().map(this::supplier).toList();
    }

    @Transactional
    @PreAuthorize("hasAuthority('suppliers:manage')")
    public SupplierView createSupplier(SaveSupplierRequest body) {
        checkContract(body);
        var id = UUID.randomUUID();
        var code = "SUP-%03d".formatted(jdbc.queryForObject("SELECT nextval('supplier_code_seq')", Long.class));
        var now = now();
        jdbc.update("""
                INSERT INTO suppliers (id, code, name, supplied, service_id, contact_name, contact_email, contract_start, contract_end, annual_cost,
                    agreed_terms, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.name().trim(), body.supplied().trim(), body.serviceId(), blank(body.contactName()), blank(body.contactEmail()),
                Date.valueOf(body.contractStart()), Date.valueOf(body.contractEnd()), body.annualCost(), blank(body.agreedTerms()),
                body.status() == null ? "ACTIVE" : body.status(), now, now);
        audit.record(AuditAction.SUPPLIER_CREATED, "SUPPLIER", id.toString(), code + " " + body.name().trim());
        return supplier(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('suppliers:manage')")
    public SupplierView updateSupplier(UUID id, SaveSupplierRequest body) {
        checkContract(body);
        if (body.version() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VERSION_REQUIRED", "Falta la versión del registro.");
        var updated = jdbc.update("""
                UPDATE suppliers SET name = ?, supplied = ?, service_id = ?, contact_name = ?, contact_email = ?, contract_start = ?, contract_end = ?,
                    annual_cost = ?, agreed_terms = ?, status = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?
                """, body.name().trim(), body.supplied().trim(), body.serviceId(), blank(body.contactName()), blank(body.contactEmail()),
                Date.valueOf(body.contractStart()), Date.valueOf(body.contractEnd()), body.annualCost(), blank(body.agreedTerms()),
                body.status() == null ? "ACTIVE" : body.status(), now(), id, body.version());
        if (updated == 0) {
            supplier(id);
            throw stale();
        }
        audit.record(AuditAction.SUPPLIER_UPDATED, "SUPPLIER", id.toString(), "estado=" + body.status());
        return supplier(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('suppliers:manage')")
    public SupplierView evaluate(UUID id, EvaluateRequest body) {
        supplier(id);
        try {
            jdbc.update("""
                    INSERT INTO supplier_evaluations (id, supplier_id, period, quality, punctuality, support, note, evaluated_by, evaluated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, UUID.randomUUID(), id, body.period().trim(), body.quality(), body.punctuality(), body.support(), blank(body.note()), actor(), now());
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "EVALUATION_EXISTS", "Ese periodo ya fue evaluado para este proveedor.");
        }
        audit.record(AuditAction.SUPPLIER_EVALUATED, "SUPPLIER", id.toString(), body.period().trim());
        return supplier(id);
    }

    private void checkContract(SaveSupplierRequest body) {
        if (body.contractEnd().isBefore(body.contractStart())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_CONTRACT", "El contrato no puede terminar antes de empezar.");
        }
    }

    private SupplierView supplier(UUID id) {
        var evaluations = jdbc.query("""
                SELECT * FROM supplier_evaluations WHERE supplier_id = ? ORDER BY evaluated_at DESC
                """, (rs, i) -> new EvaluationView(rs.getString("period"), rs.getInt("quality"), rs.getInt("punctuality"), rs.getInt("support"),
                average(rs.getInt("quality"), rs.getInt("punctuality"), rs.getInt("support")), rs.getString("note"), rs.getString("evaluated_by"),
                rs.getTimestamp("evaluated_at").toInstant()), id);
        var score = evaluations.isEmpty() ? null : evaluations.stream().map(EvaluationView::average).reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(evaluations.size()), 1, RoundingMode.HALF_UP);
        var today = LocalDate.now();
        return jdbc.query("""
                SELECT p.*, s.name AS service_name FROM suppliers p LEFT JOIN catalog_services s ON s.id = p.service_id WHERE p.id = ?
                """, (rs, i) -> {
            var end = rs.getDate("contract_end").toLocalDate();
            return new SupplierView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("name"), rs.getString("supplied"),
                    rs.getObject("service_id", UUID.class), rs.getString("service_name"), rs.getString("contact_name"), rs.getString("contact_email"),
                    rs.getDate("contract_start").toLocalDate(), end, java.time.temporal.ChronoUnit.DAYS.between(today, end), rs.getBigDecimal("annual_cost"), rs.getString("agreed_terms"),
                    rs.getString("status"), score, evaluations, rs.getLong("version"));
        }, id).stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "SUPPLIER_NOT_FOUND", "Proveedor no encontrado."));
    }

    private static BigDecimal average(int a, int b, int c) {
        return BigDecimal.valueOf(a + b + c).divide(BigDecimal.valueOf(3), 1, RoundingMode.HALF_UP);
    }

    // ------------------------------------------------------------ Capacidad

    @PreAuthorize("hasAuthority('design:manage')")
    public List<CapacityView> capacity() {
        return jdbc.queryForList("SELECT id FROM capacity_resources ORDER BY name", UUID.class).stream().map(this::resource).toList();
    }

    @Transactional
    @PreAuthorize("hasAuthority('suppliers:manage')")
    public CapacityView createResource(CreateCapacityRequest body) {
        var id = UUID.randomUUID();
        try {
            jdbc.update("""
                    INSERT INTO capacity_resources (id, name, service_id, unit, capacity, current_usage, threshold_percent, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, body.name().trim(), body.serviceId(), body.unit().trim(), body.capacity(), body.currentUsage(),
                    body.thresholdPercent() == null ? 80 : body.thresholdPercent(), now());
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "RESOURCE_EXISTS", "Ya existe un recurso con ese nombre.");
        }
        reading(id, body.currentUsage(), body.capacity());
        audit.record(AuditAction.CAPACITY_UPDATED, "CAPACITY", id.toString(), "alta " + body.name().trim());
        return resource(id);
    }

    /** Registra una medición de uso (y, si cambió, la nueva capacidad) y deja el historial para ver la tendencia. */
    @Transactional
    @PreAuthorize("hasAuthority('design:manage')")
    public CapacityView record(UUID id, CapacityReadingRequest body) {
        var current = resource(id);
        var capacity = body.capacity() == null ? current.capacity() : body.capacity();
        jdbc.update("UPDATE capacity_resources SET current_usage = ?, capacity = ?, updated_at = ?, version = version + 1 WHERE id = ?",
                body.usage(), capacity, now(), id);
        reading(id, body.usage(), capacity);
        var result = resource(id);
        audit.record(AuditAction.CAPACITY_UPDATED, "CAPACITY", id.toString(), result.usagePercent() + "% " + result.level());
        return result;
    }

    private void reading(UUID id, BigDecimal usage, BigDecimal capacity) {
        jdbc.update("INSERT INTO capacity_readings (id, resource_id, usage, capacity, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), id, usage, capacity, actor() == null ? "sistema" : actor(), now());
    }

    private CapacityView resource(UUID id) {
        var readings = jdbc.query("SELECT * FROM capacity_readings WHERE resource_id = ? ORDER BY recorded_at DESC LIMIT 10",
                (rs, i) -> new ReadingView(rs.getBigDecimal("usage"), rs.getBigDecimal("capacity"), rs.getString("recorded_by"),
                        rs.getTimestamp("recorded_at").toInstant()), id);
        return jdbc.query("""
                SELECT r.*, s.name AS service_name FROM capacity_resources r LEFT JOIN catalog_services s ON s.id = r.service_id WHERE r.id = ?
                """, (rs, i) -> {
            var capacity = rs.getBigDecimal("capacity");
            var usage = rs.getBigDecimal("current_usage");
            var percent = usage.multiply(BigDecimal.valueOf(100)).divide(capacity, 1, RoundingMode.HALF_UP);
            var threshold = rs.getInt("threshold_percent");
            var level = percent.compareTo(BigDecimal.valueOf(100)) >= 0 ? "SATURATED"
                    : percent.compareTo(BigDecimal.valueOf(threshold)) >= 0 ? "WARNING" : "OK";
            return new CapacityView(rs.getObject("id", UUID.class), rs.getString("name"), rs.getObject("service_id", UUID.class),
                    rs.getString("service_name"), rs.getString("unit"), capacity, usage, percent, threshold, level, readings,
                    rs.getTimestamp("updated_at").toInstant(), rs.getLong("version"));
        }, id).stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "RESOURCE_NOT_FOUND", "Recurso no encontrado."));
    }

    // ------------------------------------------------------------ Continuidad

    @PreAuthorize("hasAuthority('design:manage')")
    public List<PlanView> plans() {
        return jdbc.queryForList("""
                SELECT p.id FROM continuity_plans p JOIN catalog_services s ON s.id = p.service_id ORDER BY s.name
                """, UUID.class).stream().map(this::plan).toList();
    }

    @Transactional
    @PreAuthorize("hasAuthority('suppliers:manage')")
    public PlanView savePlan(SavePlanRequest body) {
        var existing = jdbc.queryForList("SELECT id FROM continuity_plans WHERE service_id = ?", UUID.class, body.serviceId());
        UUID id;
        if (existing.isEmpty()) {
            id = UUID.randomUUID();
            jdbc.update("""
                    INSERT INTO continuity_plans (id, service_id, rto_hours, rpo_hours, backup_frequency, strategy, recovery_steps, responsible,
                        updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, id, body.serviceId(), body.rtoHours(), body.rpoHours(), body.backupFrequency().trim(), body.strategy().trim(),
                    body.recoverySteps().trim(), body.responsible().trim(), actor(), now());
        } else {
            id = existing.getFirst();
            if (body.version() == null) throw new ApiException(HttpStatus.CONFLICT, "PLAN_EXISTS", "Ese servicio ya tiene plan. Edítalo desde la lista.");
            var updated = jdbc.update("""
                    UPDATE continuity_plans SET rto_hours = ?, rpo_hours = ?, backup_frequency = ?, strategy = ?, recovery_steps = ?, responsible = ?,
                        updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?
                    """, body.rtoHours(), body.rpoHours(), body.backupFrequency().trim(), body.strategy().trim(), body.recoverySteps().trim(),
                    body.responsible().trim(), actor(), now(), id, body.version());
            if (updated == 0) throw stale();
        }
        audit.record(AuditAction.CONTINUITY_PLAN_SAVED, "CONTINUITY_PLAN", id.toString(), "RTO=" + body.rtoHours() + "h RPO=" + body.rpoHours() + "h");
        return plan(id);
    }

    /** Prueba del plan: se compara el tiempo real de recuperación con el RTO comprometido. */
    @Transactional
    @PreAuthorize("hasAuthority('design:manage')")
    public PlanView recordTest(UUID planId, ContinuityTestRequest body) {
        plan(planId);
        if (body.testedOn().isAfter(LocalDate.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FUTURE_TEST", "La prueba no puede tener fecha futura.");
        }
        jdbc.update("""
                INSERT INTO continuity_tests (id, plan_id, tested_on, scenario, result, recovery_minutes, note, recorded_by, recorded_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, UUID.randomUUID(), planId, Date.valueOf(body.testedOn()), body.scenario().trim(), body.result(), body.recoveryMinutes(),
                blank(body.note()), actor(), now());
        audit.record(AuditAction.CONTINUITY_TEST_RECORDED, "CONTINUITY_PLAN", planId.toString(), body.result() + " " + body.recoveryMinutes() + " min");
        return plan(planId);
    }

    private PlanView plan(UUID id) {
        var rto = jdbc.queryForList("SELECT rto_hours FROM continuity_plans WHERE id = ?", BigDecimal.class, id);
        if (rto.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "PLAN_NOT_FOUND", "Plan de continuidad no encontrado.");
        var limit = rto.getFirst().multiply(BigDecimal.valueOf(60));
        var tests = jdbc.query("SELECT * FROM continuity_tests WHERE plan_id = ? ORDER BY tested_on DESC, recorded_at DESC",
                (rs, i) -> new ContinuityTestView(rs.getObject("id", UUID.class), rs.getDate("tested_on").toLocalDate(), rs.getString("scenario"),
                        rs.getString("result"), rs.getInt("recovery_minutes"), BigDecimal.valueOf(rs.getInt("recovery_minutes")).compareTo(limit) <= 0,
                        rs.getString("note"), rs.getString("recorded_by")), id);
        return jdbc.query("""
                SELECT p.*, s.name AS service_name FROM continuity_plans p JOIN catalog_services s ON s.id = p.service_id WHERE p.id = ?
                """, (rs, i) -> new PlanView(rs.getObject("id", UUID.class), rs.getObject("service_id", UUID.class), rs.getString("service_name"),
                rs.getBigDecimal("rto_hours"), rs.getBigDecimal("rpo_hours"), rs.getString("backup_frequency"), rs.getString("strategy"),
                rs.getString("recovery_steps"), rs.getString("responsible"), rs.getString("updated_by"), rs.getTimestamp("updated_at").toInstant(),
                tests.isEmpty() ? null : tests.getFirst().testedOn(), tests.isEmpty() ? null : tests.getFirst().result(), tests,
                rs.getLong("version")), id).getFirst();
    }

    // ------------------------------------------------------------ Apoyo

    private static ApiException stale() {
        return new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Otra persona modificó este registro. Recarga la lista.");
    }

    private static Timestamp now() { return Timestamp.from(Instant.now()); }
    private static String blank(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? null : auth.getName();
    }
}
