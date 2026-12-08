// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
package ro.lumen.reports;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** A small service the Python API calls to turn a saved test into a PDF report. */
@SpringBootApplication
public class ReportsApplication {
    public static void main(String[] args) {
        SpringApplication.run(ReportsApplication.class, args);
    }
}
