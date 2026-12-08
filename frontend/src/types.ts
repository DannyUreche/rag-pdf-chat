// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
// The shapes the API sends back; they mirror the Pydantic models in app/schemas.py.
// Dates arrive as ISO strings.

export type DocStatus = "pending" | "processing" | "completed" | "failed";

export interface Doc {
  id: string;
  filename: string;
  status: DocStatus;
  error_message?: string | null;
  num_pages?: number | null;
  num_chunks?: number | null;
  created_at: string;
  updated_at?: string | null;
}

export interface UploadResult { document_id: string; filename: string; task_id: string; status: DocStatus; message: string }

/** A passage the answer was built from. */
export interface Source {
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number | null;
  chunk_index: number;
  text: string;
  score: number; // cosine similarity, 1 = identical
}

export interface ChatTurn { role: "user" | "assistant"; content: string }

export interface Project {
  id: string;
  name: string;
  description?: string | null;
  instructions?: string | null;
  document_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  document_ids?: string[] | null; // null = every document
  pinned: boolean;
  unread: boolean;
  archived: boolean;
  section?: string | null;
  project_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Message { id: string; role: ChatTurn["role"]; content: string; sources?: Source[] | null; created_at: string }
export interface ConversationDetail extends Conversation { messages: Message[] }

/** The parts of a PDF page to highlight; rects are [x0, y0, x1, y1] relative to the page (0..1). */
export interface PageHighlights { page: number; page_count: number; width: number; height: number; rects: number[][] }

export type Difficulty = "usor" | "mediu" | "greu";
export interface StudySource { document_id: string; filename: string; page_number: number | null }
export interface QuizQuestion { question: string; options: string[]; answer: number; explanation: string; source?: StudySource | null }

export interface Attempt { id: string; answers: (number | null)[]; correct: number; total: number; score: number; created_at: string }
export interface AttemptResult extends Attempt { wrong: number[] }

export interface TestSummary {
  id: string;
  number: number;
  title: string;
  difficulty: Difficulty;
  num_questions: number;
  document_ids?: string[] | null;
  created_at: string;
  attempts: number;
  best_score: number | null;
  last_score: number | null;
}
export interface TestDetail extends TestSummary { questions: QuizQuestion[]; history: Attempt[] }

export interface User { id: string; email: string; created_at: string }
