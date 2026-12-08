// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import java.util.Arrays;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Writes one throw-away report as soon as the service is up. The first PDF otherwise pays for loading
 * the PDF classes, the font and the JIT warm-up, which takes several seconds on a small machine.
 */
@Component
class Warmup {

    private static final Logger log = LoggerFactory.getLogger(Warmup.class);
    private final PdfReportWriter writer;

    Warmup(PdfReportWriter writer) {
        this.writer = writer;
    }

    @EventListener(ApplicationReadyEvent.class)
    void warmUp() {
        long t0 = System.nanoTime();
        var q = new TestReport.Question("Încălzire: ce face serviciul?", List.of("Rapoarte", "Nimic", "Altceva", "—"), 0,
                "Generează rapoarte PDF.", new TestReport.Source("exemplu.pdf", 1));
        var a = new TestReport.Attempt(Arrays.asList(0), 1, 1, 100, "2026-01-01T00:00:00Z");
        for (int i = 0; i < 3; i++) {
            writer.write(new TestReport("Test 0", "mediu", "2026-01-01T00:00:00Z", List.of("exemplu.pdf"), List.of(q, q, q), List.of(a)));
        }
        log.info("Reports warmed up in {} ms (Unicode font: {})", (System.nanoTime() - t0) / 1_000_000, writer.hasUnicodeFont());
    }
}
