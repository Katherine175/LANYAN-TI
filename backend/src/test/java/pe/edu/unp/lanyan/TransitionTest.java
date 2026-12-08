package pe.edu.unp.lanyan;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class TransitionTest extends ApiTestSupport {

    String rfc(String type, String title) {
        return """
                {"title":"%s","description":"Actualizar el aula virtual","reason":"Parche de seguridad","changeType":"%s","serviceId":"%s",
                 "implementationPlan":"Instalar el parche en horario sin clases","rollbackPlan":"Restaurar la copia previa","testPlan":"Ingresar con un docente"}
                """.formatted(title, type, serviceId("Plataforma virtual"));
    }

    @Test
    void aNormalChangeIsAssessedApprovedByTheCabScheduledImplementedAndReviewed() throws Exception {
        try (var tech = as(TECH); var admin = as(ADMIN)) {
            var created = tech.post("/api/v1/transition/changes", rfc("NORMAL", "Parche Moodle"));
            assertThat(created.statusCode()).isEqualTo(201);
            String id = read(created, "$.id");
            assertThat(read(created, "$.code").toString()).startsWith("CHG-");
            assertThat(read(created, "$.status").toString()).isEqualTo("REGISTERED");

            var assessed = tech.post("/api/v1/transition/changes/" + id + "/assess", "{\"risk\":\"MEDIUM\",\"impactAssessment\":\"Aula fuera 20 min\"}");
            assertThat(read(assessed, "$.status").toString()).isEqualTo("ASSESSED");
            assertThat(tech.post("/api/v1/transition/changes/" + id + "/decision", "{\"approved\":true}").statusCode()).isEqualTo(403);
            assertThat(admin.post("/api/v1/transition/changes/" + id + "/decision", "{\"approved\":false}").statusCode()).isEqualTo(400);
            assertThat(read(admin.post("/api/v1/transition/changes/" + id + "/decision", "{\"approved\":true,\"note\":\"Ok\"}"), "$.status").toString()).isEqualTo("APPROVED");

            var start = Instant.now().plus(Duration.ofDays(1));
            var scheduled = tech.post("/api/v1/transition/changes/" + id + "/schedule", "{\"start\":\"" + start + "\",\"end\":\"" + start.plus(Duration.ofHours(1)) + "\"}");
            assertThat(read(scheduled, "$.status").toString()).isEqualTo("SCHEDULED");
            assertThat(read(tech.post("/api/v1/transition/changes/" + id + "/implement", "{\"successful\":true,\"note\":\"Sin novedades\"}"), "$.status").toString()).isEqualTo("IMPLEMENTED");
            assertThat(tech.post("/api/v1/transition/changes/" + id + "/implement", "{\"successful\":true,\"note\":\"x\"}").statusCode()).isEqualTo(409);
            assertThat(read(tech.post("/api/v1/transition/changes/" + id + "/review", "{\"review\":\"Objetivo logrado\"}"), "$.status").toString()).isEqualTo("CLOSED");
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_events WHERE action LIKE 'CHANGE_%'", Long.class)).isGreaterThanOrEqualTo(5);
    }

    @Test
    void aStandardChangeIsPreApprovedAndAReleaseDeploysOnlyAfterItsTestsPass() throws Exception {
        try (var tech = as(TECH)) {
            var change = tech.post("/api/v1/transition/changes", rfc("STANDARD", "Reinicio programado"));
            assertThat(read(change, "$.status").toString()).isEqualTo("APPROVED");
            assertThat(read(change, "$.risk").toString()).isEqualTo("LOW");
            String changeId = read(change, "$.id");
            assertThat(tech.post("/api/v1/transition/changes/" + changeId + "/assess", "{\"risk\":\"LOW\",\"impactAssessment\":\"x\"}").statusCode()).isEqualTo(409);

            var release = tech.post("/api/v1/transition/releases", """
                    {"name":"Aula virtual","versionLabel":"4.4.1","serviceId":"%s","changeIds":["%s"]}
                    """.formatted(serviceId("Plataforma virtual"), changeId));
            assertThat(release.statusCode()).isEqualTo(201);
            String releaseId = read(release, "$.id");
            assertThat(tech.post("/api/v1/transition/releases/" + releaseId + "/deploy", null).statusCode()).isEqualTo(409);

            var withTest = tech.post("/api/v1/transition/releases/" + releaseId + "/tests", "{\"name\":\"Ingreso de 50 usuarios\",\"testType\":\"PERFORMANCE\"}");
            assertThat(read(withTest, "$.status").toString()).isEqualTo("TESTING");
            String testId = read(withTest, "$.tests[0].id");
            var failed = tech.put("/api/v1/transition/releases/" + releaseId + "/tests/" + testId, "{\"result\":\"FAILED\",\"observation\":\"Lento\"}");
            assertThat(read(failed, "$.status").toString()).isEqualTo("TESTING");
            var passed = tech.put("/api/v1/transition/releases/" + releaseId + "/tests/" + testId, "{\"result\":\"PASSED\"}");
            assertThat(read(passed, "$.status").toString()).isEqualTo("READY");

            assertThat(read(tech.post("/api/v1/transition/releases/" + releaseId + "/deploy", null), "$.status").toString()).isEqualTo("DEPLOYED");
            assertThat(jdbc.queryForObject("SELECT status FROM changes WHERE id = ?::uuid", String.class, changeId)).isEqualTo("IMPLEMENTED");
            assertThat(read(tech.post("/api/v1/transition/releases/" + releaseId + "/rollback", "{\"reason\":\"Error al calificar\"}"), "$.status").toString()).isEqualTo("ROLLED_BACK");
            assertThat(jdbc.queryForObject("SELECT status FROM changes WHERE id = ?::uuid", String.class, changeId)).isEqualTo("FAILED");
        }
    }

    @Test
    void theCmdbKeepsItemsAndTheirRelationsAndIsOnlyForItStaff() throws Exception {
        try (var tech = as(TECH); var student = as(STUDENT)) {
            var list = tech.get("/api/v1/transition/cmdb");
            assertThat(JsonPath(list, "$[*].name")).contains("Router principal", "Moodle (aula virtual)");
            var created = tech.post("/api/v1/transition/cmdb", "{\"name\":\"Switch del laboratorio 3\",\"ciType\":\"NETWORK\",\"status\":\"IN_USE\",\"cost\":850}");
            assertThat(created.statusCode()).isEqualTo(201);
            String id = read(created, "$.id");
            String router = jdbc.queryForObject("SELECT id::text FROM configuration_items WHERE name = 'Router principal'", String.class);
            var related = tech.post("/api/v1/transition/cmdb/" + id + "/relations", "{\"childId\":\"" + router + "\",\"relation\":\"CONNECTS_TO\"}");
            assertThat(JsonPath(related, "$.relations[*].name")).containsExactly("Router principal");
            assertThat(tech.post("/api/v1/transition/cmdb/" + id + "/relations", "{\"childId\":\"" + router + "\",\"relation\":\"CONNECTS_TO\"}").statusCode()).isEqualTo(409);
            var stale = tech.put("/api/v1/transition/cmdb/" + id, "{\"name\":\"Switch\",\"ciType\":\"NETWORK\",\"status\":\"MAINTENANCE\",\"version\":99}");
            assertThat(stale.statusCode()).isEqualTo(409);
            assertThat(student.get("/api/v1/transition/cmdb").statusCode()).isEqualTo(403);
            assertThat(student.get("/api/v1/transition/changes").statusCode()).isEqualTo(403);
        }
    }

    private static List<String> JsonPath(java.net.http.HttpResponse<String> response, String path) { return read(response, path); }
}
