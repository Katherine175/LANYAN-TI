package pe.edu.unp.lanyan.transition.application;

import static pe.edu.unp.lanyan.transition.application.TransitionService.actor;
import static pe.edu.unp.lanyan.transition.application.TransitionService.blank;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.edu.unp.lanyan.audit.application.AuditService;
import pe.edu.unp.lanyan.audit.domain.AuditAction;
import pe.edu.unp.lanyan.shared.application.ApiException;
import pe.edu.unp.lanyan.transition.api.TransitionDtos.*;

/** Gestión de activos y configuración (CMDB). ISO/IEC 20000-1, 8.2.5 y 8.2.6. */
@Service
@Transactional(readOnly = true)
public class CmdbService {
    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public CmdbService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    @PreAuthorize("hasAuthority('transition:manage')")
    public List<CiView> items() {
        return jdbc.queryForList("SELECT id FROM configuration_items ORDER BY code", UUID.class).stream().map(this::find).toList();
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public CiView create(SaveCiRequest body) {
        var id = UUID.randomUUID();
        var code = "CI-%04d".formatted(jdbc.queryForObject("SELECT nextval('ci_code_seq')", Long.class));
        var now = Timestamp.from(Instant.now());
        jdbc.update("""
                INSERT INTO configuration_items (id, code, name, ci_type, status, service_id, location, owner, serial_number, acquired_on, cost, notes,
                    created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, body.name().trim(), body.ciType(), body.status(), body.serviceId(), blank(body.location()), blank(body.owner()),
                blank(body.serialNumber()), body.acquiredOn() == null ? null : Date.valueOf(body.acquiredOn()), body.cost(), blank(body.notes()),
                actor(), now, now);
        audit.record(AuditAction.CI_CREATED, "CI", id.toString(), code + " " + body.name().trim());
        return find(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public CiView update(UUID id, SaveCiRequest body) {
        if (body.version() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VERSION_REQUIRED", "Falta la versión del registro.");
        var updated = jdbc.update("""
                UPDATE configuration_items SET name = ?, ci_type = ?, status = ?, service_id = ?, location = ?, owner = ?, serial_number = ?,
                    acquired_on = ?, cost = ?, notes = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?
                """, body.name().trim(), body.ciType(), body.status(), body.serviceId(), blank(body.location()), blank(body.owner()),
                blank(body.serialNumber()), body.acquiredOn() == null ? null : Date.valueOf(body.acquiredOn()), body.cost(), blank(body.notes()),
                Timestamp.from(Instant.now()), id, body.version());
        if (updated == 0) {
            find(id);
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "Otra persona modificó este elemento. Recarga la lista.");
        }
        audit.record(AuditAction.CI_UPDATED, "CI", id.toString(), "estado=" + body.status());
        return find(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public CiView relate(UUID id, RelationRequest body) {
        find(id);
        find(body.childId());
        if (id.equals(body.childId())) throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RELATION", "Un elemento no se relaciona consigo mismo.");
        try {
            jdbc.update("INSERT INTO ci_relations (parent_id, child_id, relation) VALUES (?, ?, ?)", id, body.childId(), body.relation());
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "RELATION_EXISTS", "Esa relación ya existe.");
        }
        audit.record(AuditAction.CI_RELATION_ADDED, "CI", id.toString(), body.relation() + " " + body.childId());
        return find(id);
    }

    @Transactional
    @PreAuthorize("hasAuthority('transition:manage')")
    public CiView unrelate(UUID id, UUID childId) {
        if (jdbc.update("DELETE FROM ci_relations WHERE parent_id = ? AND child_id = ?", id, childId) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "RELATION_NOT_FOUND", "Relación no encontrada.");
        }
        audit.record(AuditAction.CI_RELATION_REMOVED, "CI", id.toString(), childId.toString());
        return find(id);
    }

    private CiView find(UUID id) {
        var relations = jdbc.query("""
                SELECT ci.id, ci.code, ci.name, r.relation, true AS outgoing FROM ci_relations r JOIN configuration_items ci ON ci.id = r.child_id WHERE r.parent_id = ?
                UNION ALL
                SELECT ci.id, ci.code, ci.name, r.relation, false FROM ci_relations r JOIN configuration_items ci ON ci.id = r.parent_id WHERE r.child_id = ?
                """, (rs, i) -> new RelationView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("name"), rs.getString("relation"),
                rs.getBoolean("outgoing")), id, id);
        var open = jdbc.queryForObject("SELECT count(*) FROM changes WHERE ci_id = ? AND status NOT IN ('CLOSED', 'REJECTED')", Integer.class, id);
        return jdbc.query("""
                SELECT ci.*, s.name AS service_name FROM configuration_items ci LEFT JOIN catalog_services s ON s.id = ci.service_id WHERE ci.id = ?
                """, (rs, i) -> new CiView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("name"), rs.getString("ci_type"),
                rs.getString("status"), rs.getObject("service_id", UUID.class), rs.getString("service_name"), rs.getString("location"),
                rs.getString("owner"), rs.getString("serial_number"), rs.getDate("acquired_on") == null ? null : rs.getDate("acquired_on").toLocalDate(),
                rs.getBigDecimal("cost"), rs.getString("notes"), rs.getLong("version"), relations, open), id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CI_NOT_FOUND", "Elemento de configuración no encontrado."));
    }
}
