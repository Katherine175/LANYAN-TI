package pe.edu.unp.lanyan;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class KnowledgeTest extends ApiTestSupport {

    @Test
    void draftsAreHiddenUntilPublishedThenReadAndRatedOncePerPerson() throws Exception {
        try (var tech = as(TECH); var student = as(STUDENT)) {
            var created = tech.post("/api/v1/knowledge/articles", """
                    {"title":"Recuperar la contraseña del aula","summary":"Pasos para volver a entrar","content":"Paso 1\\nPaso 2","audience":"ALL"}
                    """);
            assertThat(created.statusCode()).isEqualTo(201);
            String id = read(created, "$.id");
            assertThat(read(created, "$.status").toString()).isEqualTo("DRAFT");
            assertThat(this.<List<String>>read(student.get("/api/v1/knowledge/articles"), "$[*].id")).doesNotContain(id);
            assertThat(student.get("/api/v1/knowledge/articles/" + id).statusCode()).isEqualTo(404);
            assertThat(student.post("/api/v1/knowledge/articles", "{\"title\":\"x\",\"summary\":\"x\",\"content\":\"x\",\"audience\":\"ALL\"}").statusCode()).isEqualTo(403);

            assertThat(read(tech.post("/api/v1/knowledge/articles/" + id + "/publish", null), "$.status").toString()).isEqualTo("PUBLISHED");
            assertThat(tech.post("/api/v1/knowledge/articles/" + id + "/publish", null).statusCode()).isEqualTo(409);
            assertThat(this.<Integer>read(student.get("/api/v1/knowledge/articles/" + id), "$.views")).isEqualTo(1);

            student.post("/api/v1/knowledge/articles/" + id + "/vote", "{\"helpful\":false}");
            var voted = student.post("/api/v1/knowledge/articles/" + id + "/vote", "{\"helpful\":true}");
            assertThat(this.<Integer>read(voted, "$.helpful")).isEqualTo(1);
            assertThat(this.<Integer>read(voted, "$.notHelpful")).isEqualTo(0);
            assertThat(this.<Boolean>read(voted, "$.myVote")).isTrue();

            assertThat(read(tech.post("/api/v1/knowledge/articles/" + id + "/retire", null), "$.status").toString()).isEqualTo("RETIRED");
            assertThat(student.get("/api/v1/knowledge/articles/" + id).statusCode()).isEqualTo(404);
        }
    }

    @Test
    void staffOnlyArticlesAreNotShownToRequesters() throws Exception {
        try (var tech = as(TECH); var student = as(STUDENT)) {
            String id = read(tech.post("/api/v1/knowledge/articles", """
                    {"title":"Reinicio del servidor","summary":"Solo TI","content":"Ejecutar el script","audience":"STAFF"}
                    """), "$.id");
            tech.post("/api/v1/knowledge/articles/" + id + "/publish", null);
            assertThat(this.<List<String>>read(student.get("/api/v1/knowledge/articles"), "$[*].id")).doesNotContain(id);
            assertThat(this.<List<String>>read(tech.get("/api/v1/knowledge/articles"), "$[*].id")).contains(id);
        }
    }
}
