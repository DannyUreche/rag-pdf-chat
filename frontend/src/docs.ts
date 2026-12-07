// The PDF library: what is uploaded, what is ready, and short names for a set of documents.
import { state } from "./state";
import type { Doc } from "./types";

/** The documents that finished indexing and can be asked about. */
export const readyDocs = (): Doc[] => state.docsCache.filter((d) => d.status === "completed");

export const docName = (id: string): string | undefined => state.docsCache.find((d) => d.id === id)?.filename;

/** A short label for the documents a chat or test uses: one name, "name +2", or every document. */
export function docSummary(ids: string[] | null | undefined): { pdf: boolean; text: string } {
  if (!ids || !ids.length) return { pdf: false, text: "Toate documentele" };
  const names = ids.map(docName).filter((n): n is string => !!n);
  if (!names.length) return { pdf: true, text: "document șters" };
  return { pdf: true, text: names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}` };
}
