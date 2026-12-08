// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ReportController {

    private final PdfReportWriter writer;

    public ReportController(PdfReportWriter writer) {
        this.writer = writer;
    }

    /** The PDF report of one test. */
    @PostMapping(value = "/reports/test", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> testReport(@RequestBody TestReport report) {
        if (report.questions().isEmpty()) {
            return ResponseEntity.unprocessableContent().build();
        }
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).body(writer.write(report));
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok");
    }
}
