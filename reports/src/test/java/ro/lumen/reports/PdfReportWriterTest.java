// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.openpdf.text.pdf.PdfReader;
import org.openpdf.text.pdf.parser.PdfTextExtractor;

class PdfReportWriterTest {

    private final PdfReportWriter writer = new PdfReportWriter("");

    static TestReport sample() {
        var q1 = new TestReport.Question("Ce mănâncă o capră?", List.of("Iarbă și frunze", "Pește", "Carne", "Nisip"), 0,
                "Textul spune că se hrănește cu iarbă și frunze.", new TestReport.Source("capra.pdf", 1));
        var q2 = new TestReport.Question("Unde trăiește capra?", List.of("În apă", "Pe munte și la fermă", "În deșert", "Sub pământ"), 1,
                "", null);
        var first = new TestReport.Attempt(Arrays.asList(0, 2), 1, 2, 50, "2026-12-07T09:10:18.968124Z");
        var second = new TestReport.Attempt(Arrays.asList(0, null), 1, 2, 50, "2026-12-08T10:00:00Z");
        return new TestReport("Test 3", "mediu", "2026-12-07T09:00:00Z", List.of("capra.pdf"), List.of(q1, q2), List.of(first, second));
    }

    private static String text(byte[] pdf) throws Exception {
        var reader = new PdfReader(pdf);
        var extractor = new PdfTextExtractor(reader);
        var sb = new StringBuilder();
        for (int p = 1; p <= reader.getNumberOfPages(); p++) sb.append(extractor.getTextFromPage(p)).append('\n');
        reader.close();
        return sb.toString();
    }

    @Test
    void writesAPdfWithTheQuestionsScoresAndCopyright() throws Exception {
        byte[] pdf = writer.write(sample());
        assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");
        String text = text(pdf);
        assertThat(text).contains("Test 3", "Mediu", "capra.pdf", "50 / 100", "Daniel George Ureche", "Pagina 1");
        assertThat(text).contains("Nu ai răspuns la această întrebare.");
    }

    @Test
    void keepsRomanianLettersWhenAUnicodeFontIsInstalled() throws Exception {
        org.junit.jupiter.api.Assumptions.assumeTrue(writer.hasUnicodeFont(), "no Unicode font on this machine");
        assertThat(text(writer.write(sample()))).contains("Ce mănâncă o capră?", "Explicație", "frunze");
    }

    @Test
    void aTestNeverTakenStillGetsAReport() throws Exception {
        var s = sample();
        var fresh = new TestReport(s.title(), "greu", s.createdAt(), List.of(), s.questions(), List.of());
        String text = text(writer.write(fresh));
        assertThat(text).contains("Greu", "toate documentele", "nu a fost rezolvat");
    }

    @Test
    void showsDatesInRomanianLocalTime() {
        assertThat(PdfReportWriter.date("2026-12-08T10:00:00Z")).isEqualTo("8 dec. 2026, 12:00");
        assertThat(PdfReportWriter.date("nu e o dată")).isEqualTo("nu e o dată");
        assertThat(PdfReportWriter.date(null)).isEqualTo("–");
    }

    @Test
    void namesTheLevels() {
        assertThat(PdfReportWriter.level("usor")).isEqualTo("Ușor");
        assertThat(PdfReportWriter.level("altceva")).isEqualTo("altceva");
    }
}
