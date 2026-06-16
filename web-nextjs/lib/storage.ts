/**
 * LocalStorage-backed conversation history.
 * Stored under "gcc.history.v1".
 */
import type { Conversation } from "@/components/Sidebar";

export type Message = {
  role: "user" | "assistant";
  content: string;
  ts: number;
};

export type ConversationData = Conversation & {
  messages: Message[];
  mode?: string;
  language?: string;
};

const KEY = "gcc.history.v1";

export function loadAll(): ConversationData[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as ConversationData[];
  } catch {
    return [];
  }
}

export function saveAll(data: ConversationData[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function newConversation(): ConversationData {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return {
    id,
    title: "New session",
    createdAt: Date.now(),
    messages: [],
  };
}

export function deriveTitle(firstUserMessage: string): string {
  const trimmed = firstUserMessage.trim().replace(/\s+/g, " ");
  return trimmed.length > 48 ? trimmed.slice(0, 45) + "…" : trimmed || "New session";
}
