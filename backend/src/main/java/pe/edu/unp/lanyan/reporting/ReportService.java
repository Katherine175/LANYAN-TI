package pe.edu.unp.lanyan.reporting;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reporte de gestión: los indicadores (KPI) que la mejora continua usa para medir el servicio. Todo se
 * calcula con los datos reales registrados en el periodo elegido. ISO/IEC 20000-1, 9.1 y 8.3.3.
 */
@Service
@Transactional(readOnly = true)
public class ReportService {
    public record Count(String label, long value) { }
    public record ServiceLine(String service, long tickets, long resolved, BigDecimal slaPercent, BigDecimal avgResolutionHours,
            BigDecimal satisfaction) { }
    public record Summary(int days, long tickets, long open, long resolved, BigDecimal slaPercent, BigDecimal firstResponsePercent,
            BigDecimal avgResolutionHours, BigDecimal satisfaction, long surveys, long requests, long requestsFulfilled, long problemsOpen,
            long knownErrors, long changes, BigDecimal changeSuccessPercent, long events, long capacityAlerts, long continuityTests,
            long suppliersExpiring, long improvementsOpen, List<Count> byPriority, List<Count> byStatus, List<Count> byGroup,
            List<ServiceLine> byService) { }

    private final JdbcTemplate jdbc;
    public ReportService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @PreAuthorize("hasAuthority('reports:read')")
    public Summary summary(Integer days) {
        int range = days == null ? 30 : Math.max(1, Math.min(365, days));
        var t = " FROM tickets t WHERE t.created_at > now() - make_interval(days => ?)";
        long tickets = count("SELECT count(*)" + t, range);
        long resolved = count("SELECT count(*)" + t + " AND t.status = 'RESOLVED'", range);
        long met = count("SELECT count(*)" + t + " AND t.resolved_at IS NOT NULL AND t.resolved_at <= t.resolution_due", range);
        long answered = count("SELECT count(*)" + t + " AND t.first_responded_at IS NOT NULL", range);
        long answeredOnTime = count("SELECT count(*)" + t + " AND t.first_responded_at IS NOT NULL AND t.first_responded_at <= t.first_response_due", range);
        var avgHours = jdbc.queryForObject("SELECT round(avg(extract(epoch FROM t.resolved_at - t.created_at) / 3600)::numeric, 1)" + t
                + " AND t.resolved_at IS NOT NULL", BigDecimal.class, range);
        var satisfaction = jdbc.queryForObject("SELECT round(avg(v.rating)::numeric, 2) FROM satisfaction_surveys v WHERE v.answered_at > now() - make_interval(days => ?)",
                BigDecimal.class, range);
        long surveys = count("SELECT count(*) FROM satisfaction_surveys v WHERE v.answered_at > now() - make_interval(days => ?)", range);
        long requests = count("SELECT count(*) FROM service_requests r WHERE r.created_at > now() - make_interval(days => ?)", range);
        long fulfilled = count("SELECT count(*) FROM service_requests r WHERE r.created_at > now() - make_interval(days => ?) AND r.status = 'FULFILLED'", range);
        long changes = count("SELECT count(*) FROM changes c WHERE c.implemented_at > now() - make_interval(days => ?)", range);
        // Un cambio cerrado tras fallar ya no dice FAILED: el fallo se toma del registro de auditoría.
        long failed = count("SELECT count(DISTINCT c.id) FROM changes c JOIN audit_events a ON a.target_type = 'CHANGE' AND a.target_id = c.id::text"
                + " AND a.action = 'CHANGE_FAILED' WHERE c.implemented_at > now() - make_interval(days => ?)", range);
        return new Summary(range, tickets, count("SELECT count(*) FROM tickets WHERE status <> 'RESOLVED'"), resolved,
                percent(met, resolved), percent(answeredOnTime, answered), avgHours, satisfaction, surveys, requests, fulfilled,
                count("SELECT count(*) FROM problems WHERE status = 'INVESTIGATING'"), count("SELECT count(*) FROM problems WHERE status = 'KNOWN_ERROR'"),
                changes, changes == 0 ? null : percent(changes - failed, changes),
                count("SELECT count(*) FROM operational_events e WHERE e.created_at > now() - make_interval(days => ?)", range),
                count("SELECT count(*) FROM capacity_resources WHERE current_usage * 100 >= capacity * threshold_percent"),
                count("SELECT count(*) FROM continuity_tests c WHERE c.tested_on > current_date - ?", range),
                count("SELECT count(*) FROM suppliers WHERE status = 'ACTIVE' AND contract_end <= current_date + 60"),
                count("SELECT count(*) FROM improvement_initiatives WHERE status = 'OPEN'"),
                buckets("SELECT t.priority, count(*)" + t + " GROUP BY 1 ORDER BY 2 DESC", range),
                buckets("SELECT t.status, count(*)" + t + " GROUP BY 1 ORDER BY 2 DESC", range),
                buckets("SELECT t.support_group, count(*)" + t + " GROUP BY 1 ORDER BY 2 DESC", range),
                jdbc.query("""
                        SELECT s.name, count(t.id) AS total, count(t.resolved_at) AS resolved,
                            count(*) FILTER (WHERE t.resolved_at IS NOT NULL AND t.resolved_at <= t.resolution_due) AS met,
                            round(avg(extract(epoch FROM t.resolved_at - t.created_at) / 3600)::numeric, 1) AS hours,
                            round(avg(v.rating)::numeric, 2) AS rating
                        FROM tickets t JOIN catalog_services s ON s.id = t.service_id LEFT JOIN satisfaction_surveys v ON v.ticket_id = t.id
                        WHERE t.created_at > now() - make_interval(days => ?) GROUP BY s.name ORDER BY total DESC
                        """, (rs, i) -> new ServiceLine(rs.getString("name"), rs.getLong("total"), rs.getLong("resolved"),
                        percent(rs.getLong("met"), rs.getLong("resolved")), rs.getBigDecimal("hours"), rs.getBigDecimal("rating")), range));
    }

    private long count(String sql, Object... args) {
        var value = jdbc.queryForObject(sql, Long.class, args);
        return value == null ? 0 : value;
    }

    private List<Count> buckets(String sql, Object... args) {
        return jdbc.query(sql, (rs, i) -> new Count(rs.getString(1), rs.getLong(2)), args);
    }

    private static BigDecimal percent(long part, long total) {
        return total == 0 ? null : BigDecimal.valueOf(part * 100).divide(BigDecimal.valueOf(total), 1, RoundingMode.HALF_UP);
    }
}
