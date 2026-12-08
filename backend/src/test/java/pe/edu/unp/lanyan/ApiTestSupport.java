package pe.edu.unp.lanyan;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Set;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;
import pe.edu.unp.lanyan.identity.domain.RoleName;
import pe.edu.unp.lanyan.identity.domain.UserAccount;
import pe.edu.unp.lanyan.identity.infrastructure.RoleRepository;
import pe.edu.unp.lanyan.identity.infrastructure.UserAccountRepository;

/** Base de las pruebas de los módulos de gestión: tres personas FICTICIAS (admin, técnico y estudiante). */
abstract class ApiTestSupport {
    static final String PASSWORD = "Fictitious-Module-Test42!";
    static final String ADMIN = "adm-mod@unp.edu.pe", TECH = "tec-mod@unp.edu.pe", STUDENT = "est-mod@unp.edu.pe";

    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");
    static { postgres.start(); }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("lanyan.auth.login-limit", () -> "1000");
    }

    @Autowired Environment environment;
    @Autowired UserAccountRepository users;
    @Autowired RoleRepository roles;
    @Autowired PasswordEncoder passwords;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void people() {
        if (users.findAll().stream().anyMatch(u -> ADMIN.equals(u.getEmail()))) return;
        var hash = passwords.encode(PASSWORD);
        users.saveAndFlush(new UserAccount("Admin FICTICIO", ADMIN, hash, roles.findAllByNameIn(Set.of(RoleName.ROLE_ADMIN))));
        users.saveAndFlush(new UserAccount("Técnico FICTICIO", TECH, hash, roles.findAllByNameIn(Set.of(RoleName.ROLE_TECHNICIAN))));
        users.saveAndFlush(new UserAccount("Estudiante FICTICIO", STUDENT, hash, roles.findAllByNameIn(Set.of(RoleName.ROLE_STUDENT))));
    }

    String serviceId(String name) { return jdbc.queryForObject("SELECT id::text FROM catalog_services WHERE name = ?", String.class, name); }

    static <T> T read(HttpResponse<String> response, String path) { return JsonPath.read(response.body(), path); }

    Client as(String email) throws Exception {
        var client = new Client();
        client.login(email);
        return client;
    }

    final class Client implements AutoCloseable {
        final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        final HttpClient http = HttpClient.newBuilder().cookieHandler(cookies).connectTimeout(Duration.ofSeconds(10)).build();
        String token;
        String header = "X-CSRF-TOKEN";

        HttpResponse<String> get(String path) throws Exception { return send("GET", path, null); }
        HttpResponse<String> post(String path, String json) throws Exception { return send("POST", path, json); }
        HttpResponse<String> put(String path, String json) throws Exception { return send("PUT", path, json); }

        void csrf() throws Exception {
            var response = get("/api/v1/auth/csrf");
            assertThat(response.statusCode()).isEqualTo(200);
            token = JsonPath.read(response.body(), "$.token");
            header = JsonPath.read(response.body(), "$.headerName");
        }

        void login(String email) throws Exception {
            csrf();
            var response = post("/api/v1/auth/login", "{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}");
            assertThat(response.statusCode()).isEqualTo(200);
            csrf();
        }

        HttpResponse<String> send(String method, String path, String json) throws Exception {
            var request = HttpRequest.newBuilder(URI.create("http://localhost:" + environment.getRequiredProperty("local.server.port") + path))
                    .timeout(Duration.ofSeconds(30)).header("Accept", "application/json");
            if (token != null) request.header(header, token);
            request.method(method, json == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json));
            if (json != null) request.header("Content-Type", "application/json");
            return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
        }

        @Override public void close() { http.close(); }
    }
}
