// Copyright (c) 2026 Daniel George Ureche. All rights reserved. See LICENSE.
import type { ChatTurn, Conversation, Doc, DocStatus, Project, Source } from "./types";

/** What the app remembers while it runs. One shared object, so every module sees the same values. */
export const state = {
  /** Whether the login card is in log-in or create-account mode. */
  authMode: "login" as "login" | "register",
  /** The chat so far, sent with each question so follow-ups make sense. */
  history: [] as ChatTurn[],
  /** True while an answer is being written; blocks a second question. */
  busy: false,

  docsCache: [] as Doc[],
  /** Documents already shown once, so only new ones animate in. */
  seenDocs: new Set<string>(),
  /** The last status of each document, to notice when one finishes indexing. */
  lastStatus: new Map<string, DocStatus>(),
  /** The documents the next question searches; empty = all of them. */
  selected: new Set<string>(),
  pollTimer: undefined as ReturnType<typeof setTimeout> | undefined,

  currentConv: null as Conversation | null,
  convs: [] as Conversation[],
  showArchived: false,
  projects: [] as Project[],
  /** The project the sidebar shows; null = every conversation. */
  activeProject: null as string | null,
};

/** The sources behind each answer in the chat, kept with its message element. */
export const sourcesOf = new WeakMap<Element, Source[]>();
