// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Stream;

import org.openpdf.text.Chunk;
import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.PageSize;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Phrase;
import org.openpdf.text.Rectangle;
import org.openpdf.text.pdf.BaseFont;
import org.openpdf.text.pdf.ColumnText;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfPageEventHelper;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Lays out a test as an A4 PDF: a summary, the score history, then every question with the right answer. */
@Component
public class PdfReportWriter {

    static final String COPYRIGHT = "© 2026 Daniel George Ureche · Lumen";

    private static final Color INK = new Color(0x1f, 0x22, 0x2e);
    private static final Color MUTED = new Color(0x6b, 0x70, 0x80);
    private static final Color ACCENT = new Color(0x7c, 0x3a, 0xed);
    private static final Color GOOD = new Color(0x05, 0x96, 0x69);
    private static final Color BAD = new Color(0xdc, 0x26, 0x26);
    private static final Color LINE = new Color(0xe5, 0xe7, 0xeb);
    private static final Color SOFT = new Color(0xf5, 0xf3, 0xff);

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.forLanguageTag("ro"));
    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");

    /** Fonts tried in order; DejaVu has every Romanian letter. */
    private static final List<String> FONT_PATHS = List.of(
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", // Debian, Ubuntu
            "/usr/share/fonts/dejavu/DejaVuSans.ttf", // Alpine
            "C:/Windows/Fonts/arial.ttf");

    private final BaseFont regular;
    private final BaseFont bold;

    public PdfReportWriter(@Value("${reports.font:}") String fontPath) {
        String path = Stream.concat(Stream.of(fontPath), FONT_PATHS.stream())
                .filter(p -> p != null && !p.isBlank() && Files.isReadable(Path.of(p)))
                .findFirst().orElse(null);
        this.regular = font(path, BaseFont.HELVETICA);
        this.bold = font(path == null ? null : boldVariant(path), BaseFont.HELVETICA_BOLD);
    }

    /** True when a font with Romanian letters was found; without it ș and ț may not show. */
    boolean hasUnicodeFont() {
        return !regular.getPostscriptFontName().startsWith("Helvetica");
    }

    private static String boldVariant(String path) {
        String b = path.replace("DejaVuSans.ttf", "DejaVuSans-Bold.ttf").replace("arial.ttf", "arialbd.ttf");
        return Files.isReadable(Path.of(b)) ? b : path;
    }

    private static BaseFont font(String path, String fallback) {
        try {
            return path != null
                    ? BaseFont.createFont(path, BaseFont.IDENTITY_H, BaseFont.EMBEDDED)
                    : BaseFont.createFont(fallback, BaseFont.CP1250, BaseFont.NOT_EMBEDDED);
        } catch (IOException e) {
            throw new UncheckedIOException("Fontul pentru raport nu a putut fi încărcat: " + path, e);
        }
    }

    private Font f(boolean isBold, float size, Color color) {
        return new Font(isBold ? bold : regular, size, Font.NORMAL, color);
    }

    public byte[] write(TestReport report) {
        var out = new ByteArrayOutputStream();
        var doc = new Document(PageSize.A4, 48, 48, 54, 60);
        try {
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new Footer());
            doc.addTitle("Raport · " + report.title());
            doc.addAuthor("Daniel George Ureche");
            doc.addCreator("Lumen");
            doc.open();
            header(doc, report);
            summary(doc, report);
            history(doc, report);
            questions(doc, report);
            doc.close();
        } catch (DocumentException e) {
            throw new IllegalStateException("Raportul PDF nu a putut fi generat.", e);
        }
        return out.toByteArray();
    }

    private void header(Document doc, TestReport r) {
        doc.add(new Paragraph("LUMEN · RAPORT DE TEST", f(true, 9, ACCENT)));
        var title = new Paragraph(r.title() + " · " + level(r.difficulty()), f(true, 22, INK));
        title.setSpacingBefore(4);
        doc.add(title);
        String docs = r.documents().isEmpty() ? "toate documentele" : String.join(", ", r.documents());
        var meta = new Paragraph("Din: " + docs + "   ·   creat " + date(r.createdAt()) + "   ·   " + r.questions().size() + " întrebări", f(false, 9.5f, MUTED));
        meta.setSpacingBefore(4);
        meta.setSpacingAfter(14);
        doc.add(meta);
    }

    private void summary(Document doc, TestReport r) {
        var table = new PdfPTable(4);
        table.setWidthPercentage(100);
        table.setSpacingAfter(16);
        List<TestReport.Attempt> h = r.history();
        String best = h.isEmpty() ? "–" : String.valueOf(h.stream().mapToInt(TestReport.Attempt::score).max().orElse(0));
        String last = h.isEmpty() ? "–" : String.valueOf(r.lastAttempt().score());
        String avg = h.isEmpty() ? "–" : String.valueOf(Math.round(h.stream().mapToInt(TestReport.Attempt::score).average().orElse(0)));
        stat(table, "Încercări", String.valueOf(h.size()));
        stat(table, "Ultimul punctaj", last);
        stat(table, "Cel mai bun", best);
        stat(table, "Media", avg);
        doc.add(table);
    }

    private void stat(PdfPTable table, String label, String value) {
        var cell = new PdfPCell();
        cell.setBorderColor(LINE);
        cell.setBackgroundColor(SOFT);
        cell.setPadding(10);
        var v = new Paragraph(value, f(true, 18, INK));
        cell.addElement(v);
        cell.addElement(new Paragraph(label, f(false, 8.5f, MUTED)));
        table.addCell(cell);
    }

    private void history(Document doc, TestReport r) {
        if (r.history().isEmpty()) {
            doc.add(new Paragraph("Testul nu a fost rezolvat încă.", f(false, 10, MUTED)));
            return;
        }
        doc.add(section("Istoricul încercărilor"));
        var table = new PdfPTable(new float[] {1, 4, 2, 2});
        table.setWidthPercentage(100);
        table.setSpacingAfter(18);
        for (String h : List.of("#", "Data", "Corecte", "Punctaj")) {
            table.addCell(cell(h, f(true, 9, MUTED), Color.WHITE));
        }
        int n = 1;
        for (TestReport.Attempt a : r.history()) {
            table.addCell(cell(String.valueOf(n++), f(false, 10, INK), null));
            table.addCell(cell(date(a.createdAt()), f(false, 10, INK), null));
            table.addCell(cell(a.correct() + " din " + a.total(), f(false, 10, INK), null));
            table.addCell(cell(a.score() + " / 100", f(true, 10, a.score() >= 50 ? GOOD : BAD), null));
        }
        doc.add(table);
    }

    private void questions(Document doc, TestReport r) {
        TestReport.Attempt last = r.lastAttempt();
        doc.add(section(last == null ? "Întrebări și răspunsuri" : "Întrebări · cu răspunsurile de la ultima încercare"));
        int i = 0;
        for (TestReport.Question q : r.questions()) {
            Integer mine = last != null && i < last.answers().size() ? last.answers().get(i) : null;
            // one borderless cell per question, so a question never starts at the bottom of a page without its options
            var block = new PdfPCell();
            block.setBorder(Rectangle.NO_BORDER);
            block.setPadding(0);
            block.setPaddingTop(10);
            var p = new Paragraph();
            p.add(new Chunk((i + 1) + ". ", f(true, 11, ACCENT)));
            p.add(new Chunk(q.question(), f(true, 11, INK)));
            block.addElement(p);
            for (int j = 0; j < q.options().size(); j++) {
                boolean right = j == q.answer(), chosen = Objects.equals(mine, j);
                String mark = right ? "✓ " : chosen ? "✗ " : "   ";
                String note = right ? "  (corect)" : chosen ? "  (ales de tine)" : "";
                Color color = right ? GOOD : chosen ? BAD : INK;
                var o = new Paragraph(mark + "ABCD".charAt(Math.min(j, 3)) + ". " + q.options().get(j) + note, f(right || chosen, 10, color));
                o.setIndentationLeft(16);
                block.addElement(o);
            }
            if (last != null && mine == null) {
                var skipped = new Paragraph("Nu ai răspuns la această întrebare.", f(false, 9.5f, BAD));
                skipped.setIndentationLeft(16);
                block.addElement(skipped);
            }
            if (q.explanation() != null && !q.explanation().isBlank()) {
                var e = new Paragraph("Explicație: " + q.explanation(), f(false, 9.5f, MUTED));
                e.setIndentationLeft(16);
                e.setSpacingBefore(3);
                block.addElement(e);
            }
            if (q.source() != null && q.source().filename() != null) {
                String page = q.source().pageNumber() != null ? " · pag. " + q.source().pageNumber() : "";
                var s = new Paragraph("Sursa: " + q.source().filename() + page, f(false, 9, ACCENT));
                s.setIndentationLeft(16);
                block.addElement(s);
            }
            var wrapper = new PdfPTable(1);
            wrapper.setWidthPercentage(100);
            wrapper.setKeepTogether(true);
            wrapper.addCell(block);
            doc.add(wrapper);
            i++;
        }
    }

    private Paragraph section(String text) {
        var p = new Paragraph(text, f(true, 12.5f, INK));
        p.setSpacingBefore(6);
        p.setSpacingAfter(8);
        return p;
    }

    private static PdfPCell cell(String text, Font font, Color background) {
        var c = new PdfPCell(new Phrase(text, font));
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColor(LINE);
        c.setPaddingTop(6);
        c.setPaddingBottom(7);
        if (background != null) c.setBackgroundColor(background);
        return c;
    }

    static String level(String difficulty) {
        return switch (difficulty == null ? "" : difficulty) {
            case "usor" -> "Ușor";
            case "mediu" -> "Mediu";
            case "greu" -> "Greu";
            default -> difficulty == null ? "" : difficulty;
        };
    }

    /** An ISO date from the API, shown in Romanian and Bucharest time; anything unreadable is shown as it came. */
    static String date(String iso) {
        if (iso == null || iso.isBlank()) return "–";
        try {
            return OffsetDateTime.parse(iso).atZoneSameInstant(ZONE).format(DATE);
        } catch (DateTimeParseException e) {
            return iso;
        }
    }

    /** The copyright line and the page number at the bottom of every page. */
    private final class Footer extends PdfPageEventHelper {
        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            var cb = writer.getDirectContent();
            float y = document.bottom() - 28;
            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT, new Phrase(COPYRIGHT, f(false, 8, MUTED)), document.left(), y, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT, new Phrase("Pagina " + writer.getPageNumber(), f(false, 8, MUTED)), document.right(), y, 0);
        }
    }
}
