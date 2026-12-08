// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ReportControllerTest {

    @LocalServerPort
    int port;

    private final HttpClient http = HttpClient.newHttpClient();

    private HttpResponse<byte[]> post(String json) throws Exception {
        var req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/reports/test"))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json)).build();
        return http.send(req, HttpResponse.BodyHandlers.ofByteArray());
    }

    @Test
    void turnsTheApisSnakeCaseJsonIntoAPdf() throws Exception {
        String json = """
            {"title": "Test 1", "difficulty": "usor", "created_at": "2026-12-08T09:00:00Z", "documents": ["capra.pdf"],
             "questions": [{"question": "Ce mănâncă o capră?", "options": ["Iarbă", "Pește", "Carne", "Nisip"], "answer": 0,
                            "explanation": "Iarbă.", "source": {"filename": "capra.pdf", "page_number": 3}}],
             "history": [{"answers": [1], "correct": 0, "total": 1, "score": 0, "created_at": "2026-12-08T09:05:00Z"}],
             "id": "ignored", "number": 1}
            """;
        var res = post(json);
        assertThat(res.statusCode()).isEqualTo(200);
        assertThat(res.headers().firstValue("Content-Type")).hasValueSatisfying(t -> assertThat(t).startsWith("application/pdf"));
        assertThat(new String(res.body(), 0, 5)).isEqualTo("%PDF-");
    }

    @Test
    void refusesATestWithoutQuestions() throws Exception {
        assertThat(post("{\"title\": \"Gol\", \"questions\": []}").statusCode()).isEqualTo(422);
    }

    @Test
    void answersHealthChecks() throws Exception {
        var req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/health")).build();
        assertThat(http.send(req, HttpResponse.BodyHandlers.ofString()).body()).contains("ok");
    }
}
