/// <reference types="vitest/config" />
// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import { defineConfig } from "vite";

// The FastAPI backend serves the built files from app/static.
// In `npm run dev`, Vite serves the page and forwards API calls to the backend on port 8000.
const API = ["/auth", "/users", "/documents", "/search", "/chat", "/conversations", "/projects", "/study", "/speech", "/health", "/docs", "/openapi.json"];

export default defineConfig({
  build: {
    outDir: "../app/static",
    emptyOutDir: true,
    target: "es2022",
  },
  test: {
    environment: "happy-dom",
  },
  server: {
    port: 5173,
    proxy: Object.fromEntries(API.map((p) => [p, { target: "http://localhost:8000", changeOrigin: true }])),
  },
});
