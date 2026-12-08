// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import java.util.List;

/**
 * A saved test as the Python API sends it (the same fields as its TestDetail, in snake_case),
 * plus the names of the PDFs it was generated from.
 */
public record TestReport(
        String title,
        String difficulty,
        String createdAt,
        List<String> documents,
        List<Question> questions,
        List<Attempt> history) {

    public TestReport {
        documents = documents == null ? List.of() : List.copyOf(documents);
        questions = questions == null ? List.of() : List.copyOf(questions);
        history = history == null ? List.of() : List.copyOf(history);
    }

    /** One multiple-choice question; {@code answer} is the index of the right option. */
    public record Question(String question, List<String> options, int answer, String explanation, Source source) {
        public Question {
            options = options == null ? List.of() : List.copyOf(options);
        }
    }

    /** Where in the PDFs the question came from. */
    public record Source(String filename, Integer pageNumber) { }

    /** One time the test was taken. {@code answers} holds the chosen option per question, null when skipped. */
    public record Attempt(List<Integer> answers, int correct, int total, int score, String createdAt) {
        public Attempt {
            answers = answers == null ? List.of() : java.util.Collections.unmodifiableList(new java.util.ArrayList<>(answers));
        }
    }

    /** The most recent attempt, if the test was taken at all. */
    public Attempt lastAttempt() {
        return history.isEmpty() ? null : history.getLast();
    }
}
