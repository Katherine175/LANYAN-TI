package pe.edu.unp.lanyan.knowledge;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.edu.unp.lanyan.audit.application.AuditService;
import pe.edu.unp.lanyan.audit.domain.AuditAction;
import pe.edu.unp.lanyan.shared.application.ApiException;

/** Gestión del conocimiento: borrador, publicación, retiro y valoración de artículos. */
@Service
@Transactional(readOnly = true)
public class KnowledgeService {
    public record ArticleView(UUID id, String code, String title, String summary, String content, UUID serviceId, String serviceName,
            UUID problemId, String problemCode, String audience, String status, int views, int helpful, int notHelpful, Boolean myVote,
            String author, Instant updatedAt, Instant publishedAt, long version) { }

    public record SaveArticleRequest(@NotBlank @Size(max = 160) String title, @NotBlank @Size(max = 300) String summary,
            @NotBlank @Size(max = 8000) String content, UUID serviceId, @NotNull @Pattern(regexp = "ALL|STAFF") String audience, Long version) { }

    private final JdbcTemplate jdbc;
    private final AuditService audit;

    public KnowledgeService(JdbcTemplate jdbc, AuditService audit) { this.jdbc = jdbc; this.audit = audit; }

    /** El personal de TI ve también borradores y retirados; los demás, solo lo publicado para todos. */
    public List<ArticleView> list(UUID userId) {
        var where = canManage() ? "" : " WHERE a.status = 'PUBLISHED' AND a.audience = 'ALL'";
        return jdbc.query(SELECT + where + " ORDER BY a.status = 'PUBLISHED' DESC, a.views DESC, a.updated_at DESC",
                (rs, i) -> map(rs), userId);
    }

    @Transactional
    public ArticleView read(UUID id, UUID userId) {
        var article = find(id, userId);
        if ("PUBLISHED".equals(article.status())) jdbc.update("UPDATE knowledge_articles SET views = views + 1 WHERE id = ?", id);
        return find(id, userId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('knowledge:manage')")
    public ArticleView create(SaveArticleRequest body, UUID userId) {
        return insert(body.title(), body.summary(), body.content(), body.serviceId(), null, body.audience(), userId);
    }

    /** Un error conocido se documenta como artículo para que el Service Desk reutilice la solución. */
    @Transactional
    @PreAuthorize("hasAuthority('knowledge:manage')")
    public ArticleView fromProblem(UUID problemId, UUID userId) {
        var rows = jdbc.queryForList("SELECT code, title, service_id, status, root_cause, workaround, permanent_solution FROM problems WHERE id = ?", problemId);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "PROBLEM_NOT_FOUND", "Problema no encontrado.");
        var p = rows.get(0);
        if ("INVESTIGATING".equals(p.get("status"))) {
            throw new ApiException(HttpStatus.CONFLICT, "PROBLEM_NOT_DOCUMENTED", "El problema aún no tiene causa ni solución documentadas.");
        }
        if (jdbc.queryForObject("SELECT count(*) FROM knowledge_articles WHERE problem_id = ? AND status <> 'RETIRED'", Long.class, problemId) > 0) {
            throw new ApiException(HttpStatus.CONFLICT, "ARTICLE_EXISTS", "Ese problema ya tiene un artículo.");
        }
        var content = "Causa: " + p.get("root_cause") + "\n\nSolución temporal: " + p.get("workaround")
                + (p.get("permanent_solution") == null ? "" : "\n\nSolución definitiva: " + p.get("permanent_solution"));
        var summary = "Error conocido " + p.get("code") + ": qué lo causa y cómo resolverlo.";
        return insert((String) p.get("title"), summary, content, (UUID) p.get("service_id"), problemId, "STAFF", userId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('knowledge:manage')")
    public ArticleView update(UUID id, SaveArticleRequest body, UUID userId) {
        if (body.version() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "VERSION_REQUIRED", "Falta la versión del artículo.");
        if (jdbc.update("""
                UPDATE knowledge_articles SET title = ?, summary = ?, content = ?, service_id = ?, audience = ?, updated_at = ?, version = version + 1
                WHERE id = ? AND version = ? AND status <> 'RETIRED'
                """, body.title().trim(), body.summary().trim(), body.content().trim(), body.serviceId(), body.audience(), now(), id, body.version()) == 0) {
            find(id, userId);
            throw new ApiException(HttpStatus.CONFLICT, "STALE_VERSION", "El artículo cambió o está retirado. Recarga la página.");
        }
        audit.record(AuditAction.ARTICLE_UPDATED, "ARTICLE", id.toString(), null);
        return find(id, userId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('knowledge:manage')")
    public ArticleView publish(UUID id, UUID userId) {
        if (jdbc.update("UPDATE knowledge_articles SET status = 'PUBLISHED', published_at = ?, updated_at = ?, version = version + 1 WHERE id = ? AND status = 'DRAFT'",
                now(), now(), id) == 0) throw transition(id, userId);
        audit.record(AuditAction.ARTICLE_PUBLISHED, "ARTICLE", id.toString(), null);
        return find(id, userId);
    }

    @Transactional
    @PreAuthorize("hasAuthority('knowledge:manage')")
    public ArticleView retire(UUID id, UUID userId) {
        if (jdbc.update("UPDATE knowledge_articles SET status = 'RETIRED', updated_at = ?, version = version + 1 WHERE id = ? AND status <> 'RETIRED'",
                now(), id) == 0) throw transition(id, userId);
        audit.record(AuditAction.ARTICLE_RETIRED, "ARTICLE", id.toString(), null);
        return find(id, userId);
    }

    @Transactional
    public ArticleView vote(UUID id, UUID userId, boolean helpful) {
        var article = find(id, userId);
        if (!"PUBLISHED".equals(article.status())) throw transition(id, userId);
        jdbc.update("""
                INSERT INTO knowledge_votes (article_id, user_id, helpful, voted_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (article_id, user_id) DO UPDATE SET helpful = EXCLUDED.helpful, voted_at = EXCLUDED.voted_at
                """, id, userId, helpful, now());
        return find(id, userId);
    }

    private ArticleView insert(String title, String summary, String content, UUID serviceId, UUID problemId, String audience, UUID userId) {
        var id = UUID.randomUUID();
        var code = "KB-%04d".formatted(jdbc.queryForObject("SELECT nextval('article_code_seq')", Long.class));
        jdbc.update("""
                INSERT INTO knowledge_articles (id, code, title, summary, content, service_id, problem_id, audience, author, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, code, title.trim(), summary.trim(), content.trim(), serviceId, problemId, audience, actor(), now(), now());
        audit.record(AuditAction.ARTICLE_CREATED, "ARTICLE", id.toString(), code);
        return find(id, userId);
    }

    private static final String SELECT = """
            SELECT a.*, s.name AS service_name, p.code AS problem_code,
                (SELECT count(*) FROM knowledge_votes v WHERE v.article_id = a.id AND v.helpful) AS helpful,
                (SELECT count(*) FROM knowledge_votes v WHERE v.article_id = a.id AND NOT v.helpful) AS not_helpful,
                (SELECT v.helpful FROM knowledge_votes v WHERE v.article_id = a.id AND v.user_id = ?) AS my_vote
            FROM knowledge_articles a LEFT JOIN catalog_services s ON s.id = a.service_id LEFT JOIN problems p ON p.id = a.problem_id
            """;

    private ArticleView find(UUID id, UUID userId) {
        var where = canManage() ? " WHERE a.id = ?" : " WHERE a.id = ? AND a.status = 'PUBLISHED' AND a.audience = 'ALL'";
        return jdbc.query(SELECT + where, (rs, i) -> map(rs), userId, id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "ARTICLE_NOT_FOUND", "Artículo no encontrado."));
    }

    private static ArticleView map(java.sql.ResultSet rs) throws java.sql.SQLException {
        var vote = rs.getObject("my_vote");
        return new ArticleView(rs.getObject("id", UUID.class), rs.getString("code"), rs.getString("title"), rs.getString("summary"),
                rs.getString("content"), rs.getObject("service_id", UUID.class), rs.getString("service_name"), rs.getObject("problem_id", UUID.class),
                rs.getString("problem_code"), rs.getString("audience"), rs.getString("status"), rs.getInt("views"), rs.getInt("helpful"),
                rs.getInt("not_helpful"), vote == null ? null : (Boolean) vote, rs.getString("author"), rs.getTimestamp("updated_at").toInstant(),
                rs.getTimestamp("published_at") == null ? null : rs.getTimestamp("published_at").toInstant(), rs.getLong("version"));
    }

    private ApiException transition(UUID id, UUID userId) {
        find(id, userId);
        return new ApiException(HttpStatus.CONFLICT, "INVALID_TRANSITION", "Esta acción no corresponde al estado del artículo.");
    }

    private static boolean canManage() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).anyMatch("knowledge:manage"::equals);
    }

    private static Timestamp now() { return Timestamp.from(Instant.now()); }

    private static String actor() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? null : auth.getName();
    }
}
