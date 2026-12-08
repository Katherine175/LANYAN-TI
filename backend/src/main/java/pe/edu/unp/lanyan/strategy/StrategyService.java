package pe.edu.unp.lanyan.strategy;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.YearMonth;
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
 * Estrategia del servicio: portafolio (propuestas, catálogo y retirados), gestión financiera (costo por
 * servicio y por ticket), demanda (patrones de uso a partir de los tickets) y relación con el usuario
 * (encuestas de satisfacción). ISO/IEC 20000-1, 8.2.2, 8.2.3, 8.2.4 y 8.3.2.
 */
@Service
@Transactional(readOnly = true)
public class StrategyService {
    public record ProposalView(UUID id, String code, String name, String description, String businessCase, int expectedUsers,
            BigDecimal estimatedCost, String status, String decisionNote, String decidedBy, Instant decidedAt, String serviceName,
            String proposedBy, Instant createdAt) { }
    public record ProposalRequest(@NotBlank @Size(max = 120) String name, @NotBlank @Size(max = 2000) String description,
            @NotBlank @Size(max = 2000) String businessCase, @Min(0) int expectedUsers, @NotNull @DecimalMin("0") BigDecimal estimatedCost) { }
    public record ProposalDecision(boolean approved, @Size(max = 1000) String note, UUID categoryId) { }
    public record PortfolioServiceView(UUID id, String code, String name, String lifecycleStatus, String category, long ticketsLast90Days,
            BigDecimal costThisMonth) { }
    public record PortfolioView(List<ProposalView> pipeline, List<PortfolioServiceView> catalog, List<PortfolioServiceView> retired) { }

    public record CostView(UUID id, UUID serviceId, String serviceName, String period, String category, BigDecimal amount, String description,
            String recordedBy) { }
    public record CostRequest(@NotNull UUID serviceId, @NotBlank @Pattern(regexp = "\\d{4}-(0[1-9]|1[0-2])") String period,
            @NotNull @Pattern(regexp = "PERSONNEL|HARDWARE|SOFTWARE|SUPPLIER|OTHER") String category, @NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal amount,
            @Size(max = 300) String description) { }
    public record ServiceCostLine(UUID serviceId, String serviceName, BigDecimal total, long tickets, BigDecimal costPerTicket) { }
    public record FinanceView(String period, BigDecimal total, List<ServiceCostLine> byService, List<CostView> entries) { }

    public record Bucket(String label, long count) { }
    public record DemandView(int days, long total, List<Bucket> byService, List<Bucket> byWeekday, List<Bucket> byHour, List<Bucket> byWeek,
            String peakDay, String peakHour) { }

    public record PendingSurvey(UUID ticketId, String code, String title, String serviceName, Instant resolvedAt) { }
    public record SurveyRequest(@NotNull UUID ticketId, @Min(1) @Max(5) int rating, @Size(max = 1000) String comment) { }
    public record SurveyView(String ticketCode, String serviceName, int rating, String comment, Instant answeredAt) { }
    public record SatisfactionView(long answered, BigDecimal average, BigDecimal satisfiedPercent, List<Bucket> byRating,
            List<SurveyView> latest) { }

    private static final String[] DAYS = {"Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"};

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public StrategyService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    // ------------------------------------------------------------ Portafolio

    @PreAuthorize("hasAuthority('strategy:manage')")
    public PortfolioView portfolio() {
        var month = YearMonth.now().toString();
        var services = jdbc.query("""
                SELECT s.id, s.code, s.name, s.lifecycle_status, c.name AS category,
                    (SELECT count(*) FROM tickets t WHERE t.service_id = s.id AND t.created_at > now() - interval '90 days') AS tickets,
                    (SELECT coalesce(sum(amount), 0) FROM service_costs sc WHERE sc.service_id = s.id AND sc.period = ?) AS cost
                FROM catalog_services s JOIN catalog_categories c ON c.id = s.category_id ORDER BY s.name
                """, (rs, i) -> new PortfolioServiceView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("name"),
                rs.getString("lifecycle_status"), rs.getString("category"), rs.getLong("tickets"), rs.getBigDecimal("cost")), month);
        return new PortfolioView(proposals(),
                services.stream().filter(s -> !"RETIRED".equals(s.lifecycleStatus())).toList(),
                services.stream().filter(s -> "RETIRED".equals(s.lifecycleStatus())).toList());
    }

    @Transactional
    @PreAuthorize("hasAuthority('strategy:manage')")
    public ProposalView propose(ProposalRequest body) {
        var id = UUID.randomUUID();
        var code = "PRO-%03d".formatted(jdbc.queryForObject("SELECT nextval('portfolio_code_seq')", Long.class));
        jdbc.update("""
                INSERT INTO portfolio_proposals (id, code, name, description, business_case, expected_users, estimated_cost, proposed_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.name().trim(), body.description().trim(), body.businessCase().trim(), body.expectedUsers(), body.estimatedCost(),
                actor(), now());
        audit.record(AuditAction.PORTFOLIO_PROPOSAL_CREATED, "PROPOSAL", id.toString(), code + " " + body.name().trim());
        return proposal(id);
    }

    /** Al aprobar, el servicio entra al catálogo como borrador para que se complete su diseño antes de publicarlo. */
    @Transactional
    @PreAuthorize("hasAuthority('portfolio:decide')")
    public ProposalView decide(UUID id, ProposalDecision body) {
        var current = proposal(id);
        if (!"PROPOSED".equals(current.status())) throw new ApiException(HttpStatus.CONFLICT, "ALREADY_DECIDED", "La propuesta ya fue decidida.");
        if (!body.approved() && (body.note() == null || body.note().isBlank())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "NOTE_REQUIRED", "Explica por qué se rechaza la propuesta.");
        }
        UUID serviceId = null;
        if (body.approved()) {
            if (body.categoryId() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "CATEGORY_REQUIRED", "Elige la categoría del nuevo servicio.");
            if (Boolean.TRUE.equals(jdbc.queryForObject("SELECT exists(SELECT 1 FROM catalog_services WHERE lower(name) = lower(?))", Boolean.class, current.name()))) {
                throw new ApiException(HttpStatus.CONFLICT, "SERVICE_EXISTS", "Ya hay un servicio con ese nombre en el catálogo.");
            }
            serviceId = UUID.randomUUID();
            jdbc.update("""
                    INSERT INTO catalog_services (id, code, name, description, category_id, owner, icon, lifecycle_status, availability_target, response_target_minutes)
                    VALUES (?, 'SRV-' || lpad(nextval('catalog_service_code_seq')::text, 3, '0'), ?, ?, ?, 'Jefatura de TI', 'HEADSET', 'DRAFT', 99.00, 60)
                    """, serviceId, current.name(), current.description().length() > 300 ? current.description().substring(0, 300) : current.description(),
                    body.categoryId());
        }
        jdbc.update("""
                UPDATE portfolio_proposals SET status = ?, decision_note = ?, decided_by = ?, decided_at = ?, service_id = ? WHERE id = ?
                """, body.approved() ? "APPROVED" : "REJECTED", blank(body.note()), actor(), now(), serviceId, id);
        audit.record(AuditAction.PORTFOLIO_PROPOSAL_DECIDED, "PROPOSAL", id.toString(), current.code() + (body.approved() ? " aprobada" : " rechazada"));
        return proposal(id);
    }

    private List<ProposalView> proposals() {
        return jdbc.queryForList("SELECT id FROM portfolio_proposals ORDER BY created_at DESC", UUID.class).stream().map(this::proposal).toList();
    }

    private ProposalView proposal(UUID id) {
        return jdbc.query("""
                SELECT p.*, s.name AS service_name FROM portfolio_proposals p LEFT JOIN catalog_services s ON s.id = p.service_id WHERE p.id = ?
                """, (rs, i) -> new ProposalView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("name"), rs.getString("description"),
                rs.getString("business_case"), rs.getInt("expected_users"), rs.getBigDecimal("estimated_cost"), rs.getString("status"),
                rs.getString("decision_note"), rs.getString("decided_by"), instant(rs.getTimestamp("decided_at")), rs.getString("service_name"),
                rs.getString("proposed_by"), instant(rs.getTimestamp("created_at"))), id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "PROPOSAL_NOT_FOUND", "Propuesta no encontrada."));
    }

    // ------------------------------------------------------------ Finanzas

    @PreAuthorize("hasAuthority('strategy:manage')")
    public FinanceView finance(String period) {
        var month = period == null || period.isBlank() ? YearMonth.now().toString() : YearMonth.parse(period).toString();
        var start = YearMonth.parse(month).atDay(1);
        var entries = jdbc.query("""
                SELECT c.*, s.name AS service_name FROM service_costs c JOIN catalog_services s ON s.id = c.service_id WHERE c.period = ?
                ORDER BY s.name, c.category
                """, (rs, i) -> new CostView(rs.getObject("id", UUID.class), rs.getObject("service_id", UUID.class), rs.getString("service_name"),
                rs.getString("period"), rs.getString("category"), rs.getBigDecimal("amount"), rs.getString("description"), rs.getString("recorded_by")), month);
        var lines = jdbc.query("""
                SELECT s.id, s.name, coalesce(sum(c.amount), 0) AS total,
                    (SELECT count(*) FROM tickets t WHERE t.service_id = s.id AND t.created_at >= ?::date AND t.created_at < (?::date + interval '1 month')) AS tickets
                FROM catalog_services s LEFT JOIN service_costs c ON c.service_id = s.id AND c.period = ?
                WHERE s.lifecycle_status <> 'RETIRED' GROUP BY s.id, s.name ORDER BY total DESC, s.name
                """, (rs, i) -> {
            var total = rs.getBigDecimal("total");
            var tickets = rs.getLong("tickets");
            return new ServiceCostLine(rs.getObject("id", UUID.class), rs.getString("name"), total, tickets,
                    tickets == 0 ? null : total.divide(BigDecimal.valueOf(tickets), 2, RoundingMode.HALF_UP));
        }, start.toString(), start.toString(), month);
        var total = lines.stream().map(ServiceCostLine::total).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new FinanceView(month, total, lines, entries);
    }

    @Transactional
    @PreAuthorize("hasAuthority('strategy:manage')")
    public CostView addCost(CostRequest body) {
        var id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO service_costs (id, service_id, period, category, amount, description, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, id, body.serviceId(), body.period(), body.category(), body.amount(), blank(body.description()), actor(), now());
        audit.record(AuditAction.SERVICE_COST_RECORDED, "SERVICE_COST", id.toString(), body.period() + " " + body.category() + " " + body.amount());
        return jdbc.query("""
                SELECT c.*, s.name AS service_name FROM service_costs c JOIN catalog_services s ON s.id = c.service_id WHERE c.id = ?
                """, (rs, i) -> new CostView(rs.getObject("id", UUID.class), rs.getObject("service_id", UUID.class), rs.getString("service_name"),
                rs.getString("period"), rs.getString("category"), rs.getBigDecimal("amount"), rs.getString("description"), rs.getString("recorded_by")), id)
                .getFirst();
    }

    @Transactional
    @PreAuthorize("hasAuthority('strategy:manage')")
    public void deleteCost(UUID id) {
        if (jdbc.update("DELETE FROM service_costs WHERE id = ?", id) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "COST_NOT_FOUND", "Registro de costo no encontrado.");
        }
        audit.record(AuditAction.SERVICE_COST_DELETED, "SERVICE_COST", id.toString(), "eliminado");
    }

    // ------------------------------------------------------------ Demanda

    /** Patrones de actividad del negocio: cuándo y para qué servicios se pide más ayuda (hora de Lima). */
    @PreAuthorize("hasAuthority('strategy:manage')")
    public DemandView demand(Integer days) {
        int range = days == null ? 90 : Math.max(7, Math.min(365, days));
        var where = " FROM tickets t WHERE t.created_at > now() - make_interval(days => ?)";
        var total = jdbc.queryForObject("SELECT count(*)" + where, Long.class, range);
        var byService = jdbc.query("SELECT s.name, count(*) FROM tickets t JOIN catalog_services s ON s.id = t.service_id"
                + " WHERE t.created_at > now() - make_interval(days => ?) GROUP BY s.name ORDER BY 2 DESC", (rs, i) -> new Bucket(rs.getString(1), rs.getLong(2)), range);
        var weekday = new long[7];
        jdbc.query("SELECT extract(dow FROM t.created_at AT TIME ZONE 'America/Lima')::int, count(*)" + where + " GROUP BY 1",
                rs -> { weekday[rs.getInt(1)] = rs.getLong(2); }, range);
        var hour = new long[24];
        jdbc.query("SELECT extract(hour FROM t.created_at AT TIME ZONE 'America/Lima')::int, count(*)" + where + " GROUP BY 1",
                rs -> { hour[rs.getInt(1)] = rs.getLong(2); }, range);
        var byWeek = jdbc.query("SELECT to_char(date_trunc('week', t.created_at AT TIME ZONE 'America/Lima'), 'DD/MM'), count(*)" + where
                + " GROUP BY date_trunc('week', t.created_at AT TIME ZONE 'America/Lima') ORDER BY date_trunc('week', t.created_at AT TIME ZONE 'America/Lima')",
                (rs, i) -> new Bucket(rs.getString(1), rs.getLong(2)), range);
        var weekdays = new java.util.ArrayList<Bucket>();
        for (int d : new int[] {1, 2, 3, 4, 5, 6, 0}) weekdays.add(new Bucket(DAYS[d], weekday[d]));
        var hours = new java.util.ArrayList<Bucket>();
        for (int h = 7; h <= 21; h++) hours.add(new Bucket("%02d:00".formatted(h), hour[h]));
        var peakDay = total == 0 ? null : weekdays.stream().max(java.util.Comparator.comparingLong(Bucket::count)).orElseThrow().label();
        var peakHour = total == 0 ? null : hours.stream().max(java.util.Comparator.comparingLong(Bucket::count)).orElseThrow().label();
        return new DemandView(range, total, byService, weekdays, hours, byWeek, peakDay, peakHour);
    }

    // ------------------------------------------------------------ Satisfacción

    @PreAuthorize("hasAuthority('surveys:answer') and #userId == authentication.principal.id")
    public List<PendingSurvey> pendingSurveys(UUID userId) {
        return jdbc.query("""
                SELECT t.id, t.code, t.title, s.name, t.resolved_at FROM tickets t JOIN catalog_services s ON s.id = t.service_id
                WHERE t.requester_id = ? AND t.status = 'RESOLVED' AND NOT EXISTS (SELECT 1 FROM satisfaction_surveys v WHERE v.ticket_id = t.id)
                ORDER BY t.resolved_at DESC
                """, (rs, i) -> new PendingSurvey(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                instant(rs.getTimestamp(5))), userId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('surveys:answer') and #userId == authentication.principal.id")
    public void answer(SurveyRequest body, UUID userId) {
        var ticket = jdbc.queryForList("SELECT status FROM tickets WHERE id = ? AND requester_id = ?", String.class, body.ticketId(), userId);
        if (ticket.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "TICKET_NOT_FOUND", "Ticket no encontrado.");
        if (!"RESOLVED".equals(ticket.getFirst())) {
            throw new ApiException(HttpStatus.CONFLICT, "TICKET_NOT_RESOLVED", "Solo se califica un ticket resuelto.");
        }
        try {
            jdbc.update("INSERT INTO satisfaction_surveys (ticket_id, rating, comment, answered_by, answered_at) VALUES (?, ?, ?, ?, ?)",
                    body.ticketId(), body.rating(), blank(body.comment()), userId, now());
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "SURVEY_ANSWERED", "Ya calificaste este ticket.");
        }
        audit.record(AuditAction.SURVEY_ANSWERED, "TICKET", body.ticketId().toString(), "nota=" + body.rating());
    }

    @PreAuthorize("hasAuthority('strategy:manage')")
    public SatisfactionView satisfaction() {
        var counts = new long[6];
        jdbc.query("SELECT rating, count(*) FROM satisfaction_surveys GROUP BY rating", rs -> { counts[rs.getInt(1)] = rs.getLong(2); });
        long answered = 0, sum = 0, satisfied = 0;
        var byRating = new java.util.ArrayList<Bucket>();
        for (int r = 5; r >= 1; r--) {
            answered += counts[r];
            sum += counts[r] * r;
            if (r >= 4) satisfied += counts[r];
            byRating.add(new Bucket(r + " ★", counts[r]));
        }
        var latest = jdbc.query("""
                SELECT t.code, s.name, v.rating, v.comment, v.answered_at FROM satisfaction_surveys v JOIN tickets t ON t.id = v.ticket_id
                JOIN catalog_services s ON s.id = t.service_id ORDER BY v.answered_at DESC LIMIT 20
                """, (rs, i) -> new SurveyView(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getString(4), instant(rs.getTimestamp(5))));
        return new SatisfactionView(answered,
                answered == 0 ? null : BigDecimal.valueOf(sum).divide(BigDecimal.valueOf(answered), 2, RoundingMode.HALF_UP),
                answered == 0 ? null : BigDecimal.valueOf(satisfied * 100).divide(BigDecimal.valueOf(answered), 1, RoundingMode.HALF_UP),
                byRating, latest);
    }

    // ------------------------------------------------------------ Apoyo

    private static Timestamp now() { return Timestamp.from(Instant.now()); }
    private static Instant instant(Timestamp value) { return value == null ? null : value.toInstant(); }
    private static String blank(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? null : auth.getName();
    }
}
