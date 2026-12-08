package pe.edu.unp.lanyan;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

/** Diseño, estrategia, mejora continua y reportes, con datos FICTICIOS. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ManagementModulesTest extends ApiTestSupport {

    @Test
    void suppliersAreEvaluatedOncePerPeriodAndOnlyTheHeadOfItRegistersThem() throws Exception {
        try (var admin = as(ADMIN); var tech = as(TECH); var student = as(STUDENT)) {
            assertThat(ApiTestSupport.<List<String>>read(tech.get("/api/v1/design/suppliers"), "$[*].name")).contains("Proveedor de Internet (ficticio)");
            var body = """
                    {"name":"Licencias FICTICIAS","supplied":"Antivirus","contractStart":"2026-01-01","contractEnd":"%s","annualCost":1200}
                    """;
            assertThat(tech.post("/api/v1/design/suppliers", body.formatted("2026-12-31")).statusCode()).isEqualTo(403);
            assertThat(admin.post("/api/v1/design/suppliers", body.formatted("2025-12-31")).statusCode()).isEqualTo(400);
            var created = admin.post("/api/v1/design/suppliers", body.formatted("2027-06-30"));
            assertThat(created.statusCode()).isEqualTo(201);
            String id = read(created, "$.id");
            var evaluation = "{\"period\":\"2026-S2\",\"quality\":5,\"punctuality\":4,\"support\":3}";
            assertThat(read(admin.post("/api/v1/design/suppliers/" + id + "/evaluations", evaluation), "$.score").toString()).isEqualTo("4.0");
            assertThat(admin.post("/api/v1/design/suppliers/" + id + "/evaluations", evaluation).statusCode()).isEqualTo(409);
            assertThat(student.get("/api/v1/design/suppliers").statusCode()).isEqualTo(403);
        }
    }

    @Test
    void capacityWarnsFromTheThresholdAndContinuityTestsAreComparedWithTheRto() throws Exception {
        try (var tech = as(TECH)) {
            String id = jdbc.queryForObject("SELECT id::text FROM capacity_resources WHERE name = 'Ancho de banda de internet'", String.class);
            assertThat(read(tech.post("/api/v1/design/capacity/" + id + "/readings", "{\"usage\":300}"), "$.level").toString()).isEqualTo("OK");
            assertThat(read(tech.post("/api/v1/design/capacity/" + id + "/readings", "{\"usage\":420}"), "$.level").toString()).isEqualTo("WARNING");
            var saturated = tech.post("/api/v1/design/capacity/" + id + "/readings", "{\"usage\":500}");
            assertThat(read(saturated, "$.level").toString()).isEqualTo("SATURATED");
            assertThat(ApiTestSupport.<List<Object>>read(saturated, "$.readings")).hasSizeGreaterThanOrEqualTo(3);

            String plan = jdbc.queryForObject("""
                    SELECT p.id::text FROM continuity_plans p JOIN catalog_services s ON s.id = p.service_id WHERE s.name = 'Matrícula'
                    """, String.class);
            var test = "{\"testedOn\":\"%s\",\"scenario\":\"Caída del servidor\",\"result\":\"PASSED\",\"recoveryMinutes\":%d}";
            var fast = tech.post("/api/v1/design/continuity/" + plan + "/tests", test.formatted(LocalDate.now(), 180));
            assertThat(ApiTestSupport.<Boolean>read(fast, "$.tests[0].withinRto")).isTrue();
            var slow = tech.post("/api/v1/design/continuity/" + plan + "/tests", test.formatted(LocalDate.now(), 300));
            assertThat(ApiTestSupport.<Boolean>read(slow, "$.tests[0].withinRto")).isFalse();
            assertThat(tech.post("/api/v1/design/continuity/" + plan + "/tests", test.formatted(LocalDate.now().plusDays(2), 10)).statusCode()).isEqualTo(400);
        }
    }

    @Test
    void anApprovedProposalEntersTheCatalogAsDraftAndCostsAreSplitPerService() throws Exception {
        try (var admin = as(ADMIN); var tech = as(TECH)) {
            var proposal = tech.post("/api/v1/strategy/proposals", """
                    {"name":"Préstamo de laptops FICTICIO","description":"Préstamo por horas","businessCase":"Estudiantes sin equipo","expectedUsers":300,"estimatedCost":15000}
                    """);
            assertThat(proposal.statusCode()).isEqualTo(201);
            String id = read(proposal, "$.id");
            assertThat(tech.post("/api/v1/strategy/proposals/" + id + "/decision", "{\"approved\":true}").statusCode()).isEqualTo(403);
            String category = jdbc.queryForObject("SELECT id::text FROM catalog_categories WHERE name = 'Soporte'", String.class);
            var approved = admin.post("/api/v1/strategy/proposals/" + id + "/decision", "{\"approved\":true,\"categoryId\":\"" + category + "\"}");
            assertThat(read(approved, "$.status").toString()).isEqualTo("APPROVED");
            assertThat(jdbc.queryForObject("SELECT lifecycle_status FROM catalog_services WHERE name = 'Préstamo de laptops FICTICIO'", String.class)).isEqualTo("DRAFT");
            assertThat(admin.post("/api/v1/strategy/proposals/" + id + "/decision", "{\"approved\":false,\"note\":\"x\"}").statusCode()).isEqualTo(409);

            var month = YearMonth.now().toString();
            var cost = tech.post("/api/v1/strategy/costs", "{\"serviceId\":\"%s\",\"period\":\"%s\",\"category\":\"HARDWARE\",\"amount\":500}"
                    .formatted(serviceId("Proyectores"), month));
            assertThat(cost.statusCode()).isEqualTo(201);
            var finance = tech.get("/api/v1/strategy/finance?period=" + month);
            assertThat(ApiTestSupport.<List<String>>read(finance, "$.byService[*].serviceName")).contains("Proyectores");
            assertThat(tech.send("DELETE", "/api/v1/strategy/costs/" + read(cost, "$.id"), null).statusCode()).isEqualTo(204);
            assertThat(tech.get("/api/v1/strategy/demand?days=30").statusCode()).isEqualTo(200);
        }
    }

    @Test
    void theRequesterRatesAResolvedTicketOnceAndTheTicketCanMoveBetweenSupportGroups() throws Exception {
        try (var tech = as(TECH); var student = as(STUDENT)) {
            String ticket = read(student.post("/api/v1/tickets", "{\"serviceId\":\"%s\",\"title\":\"Wi-Fi lento FICTICIO\"}"
                    .formatted(serviceId("Internet y Wi-Fi"))), "$.id");
            assertThat(student.post("/api/v1/strategy/surveys", "{\"ticketId\":\"" + ticket + "\",\"rating\":5}").statusCode()).isEqualTo(409);
            assertThat(student.send("PUT", "/api/v1/tickets/" + ticket + "/group", "{\"group\":\"TECHNICAL\"}").statusCode()).isEqualTo(403);
            assertThat(read(tech.put("/api/v1/tickets/" + ticket + "/group", "{\"group\":\"TECHNICAL\"}"), "$.supportGroup").toString()).isEqualTo("TECHNICAL");
            tech.put("/api/v1/tickets/" + ticket + "/status", "{\"status\":\"RESOLVED\"}");

            assertThat(ApiTestSupport.<List<String>>read(student.get("/api/v1/strategy/surveys/pending"), "$[*].ticketId")).contains(ticket);
            assertThat(student.post("/api/v1/strategy/surveys", "{\"ticketId\":\"" + ticket + "\",\"rating\":4,\"comment\":\"Bien\"}").statusCode()).isEqualTo(201);
            assertThat(student.post("/api/v1/strategy/surveys", "{\"ticketId\":\"" + ticket + "\",\"rating\":1}").statusCode()).isEqualTo(409);
            assertThat(ApiTestSupport.<Integer>read(student.get("/api/v1/tickets/" + ticket), "$.satisfaction")).isEqualTo(4);
            assertThat(student.get("/api/v1/strategy/satisfaction").statusCode()).isEqualTo(403);
            assertThat(ApiTestSupport.<Integer>read(tech.get("/api/v1/strategy/satisfaction"), "$.answered")).isGreaterThanOrEqualTo(1);

            var report = tech.get("/api/v1/reports/summary?days=30");
            assertThat(report.statusCode()).isEqualTo(200);
            assertThat(ApiTestSupport.<Integer>read(report, "$.tickets")).isGreaterThanOrEqualTo(1);
            assertThat(student.get("/api/v1/reports/summary").statusCode()).isEqualTo(403);
        }
    }

    @Test
    void anImprovementWalksTheSevenStepsBeforeClosing() throws Exception {
        try (var tech = as(TECH); var student = as(STUDENT)) {
            var created = tech.post("/api/v1/improvement/initiatives", """
                    {"title":"Bajar el tiempo de resolución del Wi-Fi","origin":"SLA","metric":"Horas promedio de resolución","baseline":10,"target":6,
                     "vision":"Resolver las fallas de Wi-Fi en menos de 6 horas"}
                    """);
            assertThat(created.statusCode()).isEqualTo(201);
            String id = read(created, "$.id");
            assertThat(read(created, "$.pdca").toString()).isEqualTo("PLAN");
            assertThat(tech.post("/api/v1/improvement/initiatives/" + id + "/close", "{\"result\":\"x\",\"finalValue\":5,\"version\":0}").statusCode()).isEqualTo(409);
            var current = created;
            for (int step = 1; step < 7; step++) {
                long version = ApiTestSupport.<Integer>read(current, "$.version");
                current = tech.post("/api/v1/improvement/initiatives/" + id + "/advance", "{\"note\":\"Paso %d hecho\",\"version\":%d}".formatted(step, version));
                assertThat(current.statusCode()).isEqualTo(200);
            }
            assertThat(read(current, "$.pdca").toString()).isEqualTo("ACT");
            long version = ApiTestSupport.<Integer>read(current, "$.version");
            var closed = tech.post("/api/v1/improvement/initiatives/" + id + "/close", "{\"result\":\"Se creó un turno de guardia\",\"finalValue\":5,\"version\":%d}".formatted(version));
            assertThat(read(closed, "$.status").toString()).isEqualTo("CLOSED");
            assertThat(ApiTestSupport.<Boolean>read(closed, "$.targetReached")).isTrue();
            assertThat(student.get("/api/v1/improvement/initiatives").statusCode()).isEqualTo(403);
        }
    }
}
