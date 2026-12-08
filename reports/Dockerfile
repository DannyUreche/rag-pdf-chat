# syntax=docker/dockerfile:1
# Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
# Lumen reports: a Spring Boot service that turns a saved test into a PDF.

# 1) Build and test with Maven (the DejaVu fonts let the tests check the Romanian letters)
FROM maven:3.9-eclipse-temurin-25 AS build
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY pom.xml ./
COPY src ./src
# the Maven cache survives between builds, so only new dependencies are downloaded
RUN --mount=type=cache,target=/root/.m2 mvn -q -B package

# 2) Run on a small JRE
FROM eclipse-temurin:25-jre-alpine
RUN apk add --no-cache font-dejavu
WORKDIR /app
COPY --from=build /src/target/lumen-reports.jar ./
ENV REPORTS_FONT=/usr/share/fonts/dejavu/DejaVuSans.ttf \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC -XX:TieredStopAtLevel=1"
EXPOSE 8080
USER nobody
ENTRYPOINT ["java", "-jar", "lumen-reports.jar"]
