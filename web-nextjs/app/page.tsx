"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Sidebar from "@/components/Sidebar";
import Markdown from "@/components/Markdown";
import CodeEditor from "@/components/CodeEditor";
import {
  loadAll,
  saveAll,
  newConversation,
  deriveTitle,
  type ConversationData,
  type Message,
} from "@/lib/storage";
import { Send, Loader2, Code2, Bug, Eye, Wrench, BookOpen, Square } from "lucide-react";

type Mode = "generate" | "debug" | "review" | "refactor" | "explain";

const MODES: { id: Mode; label: string; icon: any; hint: string }[] = [
  { id: "generate", label: "Generate", icon: Code2, hint: "Write new code from a spec" },
  { id: "debug", label: "Debug", icon: Bug, hint: "Find & fix bugs in code" },
  { id: "review", label: "Review", icon: Eye, hint: "Audit code quality & security" },
  { id: "refactor", label: "Refactor", icon: Wrench, hint: "Improve structure & clarity" },
  { id: "explain", label: "Explain", icon: BookOpen, hint: "Walk through code step-by-step" },
];

const LANGUAGES = [
  "typescript", "javascript", "python", "go", "rust", "java",
  "cpp", "csharp", "sql", "bash", "html", "css",
];

export default function Page() {
  const [conversations, setConversations] = useState<ConversationData[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("generate");
  const [language, setLanguage] = useState<string>("typescript");
  const [code, setCode] = useState<string>("");
  const [input, setInput] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [streamingText, setStreamingText] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const all = loadAll();
    setConversations(all);
    if (all.length > 0) {
      setActiveId(all[0].id);
      setMode((all[0].mode as Mode) || "generate");
      setLanguage(all[0].language || "typescript");
    } else {
      const c = newConversation();
      setConversations([c]);
      setActiveId(c.id);
    }
  }, []);

  useEffect(() => {
    if (conversations.length > 0) saveAll(conversations);
  }, [conversations]);

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [active?.messages.length, loading, streamingText]);

  const updateActive = (patch: Partial<ConversationData>) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, ...patch } : c))
    );
  };

  const handleNew = () => {
    abortRef.current?.abort();
    const c = newConversation();
    setConversations((prev) => [c, ...prev]);
    setActiveId(c.id);
    setInput("");
    setCode("");
    setError(null);
    setStreamingText("");
  };

  const handleSelect = (id: string) => {
    abortRef.current?.abort();
    setActiveId(id);
    const c = conversations.find((x) => x.id === id);
    if (c) {
      setMode((c.mode as Mode) || "generate");
      setLanguage(c.language || "typescript");
    }
    setError(null);
    setStreamingText("");
  };

  const handleDelete = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (id === activeId) setActiveId(next[0]?.id ?? null);
      if (next.length === 0) {
        const c = newConversation();
        setActiveId(c.id);
        return [c];
      }
      return next;
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSend = async () => {
    if (!active || loading) return;
    const trimmed = input.trim();
    if (!trimmed && !code.trim()) return;

    setError(null);
    setStreamingText("");

    const userMsg: Message = {
      role: "user",
      content: trimmed || `(${mode} the provided ${language} code)`,
      ts: Date.now(),
    };

    const nextMessages = [...active.messages, userMsg];
    const titleNeeded = active.messages.length === 0;

    updateActive({
      messages: nextMessages,
      mode,
      language,
      title: titleNeeded ? deriveTitle(userMsg.content) : active.title,
    });
    setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = "";

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
          mode,
          code: code.trim() || undefined,
          language,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Split by SSE event delimiter
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const evt of events) {
          const lines = evt.split("\n");
          let eventType = "message";
          let data = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventType = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (!data) continue;
          try {
            const parsed = JSON.parse(data);
            if (eventType === "delta" && parsed.t) {
              accumulated += parsed.t;
              setStreamingText(accumulated);
            } else if (eventType === "error") {
              throw new Error(parsed.error || "Stream error");
            }
          } catch (e) {
            // skip unparseable
          }
        }
      }

      const assistantMsg: Message = {
        role: "assistant",
        content: accumulated || "(No response generated.)",
        ts: Date.now(),
      };
      updateActive({ messages: [...nextMessages, assistantMsg] });
    } catch (e: any) {
      if (e?.name === "AbortError") {
        // Save partial response if user stopped
        if (accumulated) {
          const assistantMsg: Message = {
            role: "assistant",
            content: accumulated + "\n\n_(stopped)_",
            ts: Date.now(),
          };
          updateActive({ messages: [...nextMessages, assistantMsg] });
        }
      } else {
        setError(e?.message || "Something went wrong");
      }
    } finally {
      setLoading(false);
      setStreamingText("");
      abortRef.current = null;
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex h-screen">
      <Sidebar
        conversations={conversations.map(({ id, title, createdAt }) => ({
          id, title, createdAt,
        }))}
        activeId={activeId}
        onSelect={handleSelect}
        onNew={handleNew}
        onDelete={handleDelete}
      />

      <main className="flex-1 flex flex-col h-screen">
        <header className="border-b border-ink-700 bg-ink-900 px-5 py-3 flex items-center justify-between">
          <div>
            <h1 className="font-semibold text-base">
              {active?.title || "Groq Code Companion"}
            </h1>
            <p className="text-xs text-gray-400">
              Professional coding assistant • Powered by Groq • Streaming
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="bg-ink-800 border border-ink-700 rounded-md px-2 py-1 text-xs"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
        </header>

        <div className="border-b border-ink-700 bg-ink-900 px-5 py-2 flex items-center gap-1 overflow-x-auto scrollbar-thin">
          {MODES.map((m) => {
            const Icon = m.icon;
            const isActive = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                title={m.hint}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap ${
                  isActive ? "bg-brand text-white" : "bg-ink-800 text-gray-300 hover:bg-ink-700"
                }`}
              >
                <Icon size={14} />
                {m.label}
              </button>
            );
          })}
          <div className="ml-2 text-[11px] text-gray-500 hidden md:block">
            {MODES.find((m) => m.id === mode)?.hint}
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-4">
          {!active || active.messages.length === 0 ? (
            <EmptyState mode={mode} />
          ) : (
            active.messages.map((m, i) => <MessageBubble key={i} message={m} />)
          )}
          {loading && streamingText && (
            <div className="flex justify-start">
              <div className="max-w-[85%] rounded-lg px-4 py-3 bg-ink-800 border border-ink-700">
                <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">
                  Groq Code Companion <span className="text-brand-light">• streaming</span>
                </div>
                <Markdown content={streamingText} />
              </div>
            </div>
          )}
          {loading && !streamingText && (
            <div className="flex items-center gap-2 text-gray-400 text-sm">
              <Loader2 size={14} className="animate-spin" />
              Connecting to Groq…
            </div>
          )}
          {error && (
            <div className="text-sm text-red-400 bg-red-950/30 border border-red-900 rounded-md px-3 py-2">
              {error}
            </div>
          )}
        </div>

        <div className="border-t border-ink-700 bg-ink-900 p-4">
          <div className="mb-2 text-xs text-gray-400 flex items-center justify-between">
            <span>Code context ({language}) — optional, attaches to your prompt</span>
            <button onClick={() => setCode("")} className="text-gray-500 hover:text-gray-300">
              Clear
            </button>
          </div>
          <CodeEditor value={code} language={language} onChange={setCode} />
          <div className="mt-3 flex items-end gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              rows={2}
              placeholder={`Describe your ${mode} task… (Ctrl/Cmd+Enter to send)`}
              className="flex-1 resize-none bg-ink-800 border border-ink-700 rounded-md px-3 py-2 text-sm outline-none focus:border-brand"
            />
            {loading ? (
              <button
                onClick={handleStop}
                className="px-4 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-sm font-medium flex items-center gap-2"
              >
                <Square size={14} /> Stop
              </button>
            ) : (
              <button
                onClick={handleSend}
                className="px-4 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-sm font-medium flex items-center gap-2"
              >
                <Send size={14} /> Send
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-lg px-4 py-3 ${
        isUser ? "bg-brand/20 border border-brand/40" : "bg-ink-800 border border-ink-700"
      }`}>
        <div className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">
          {isUser ? "You" : "Groq Code Companion"}
        </div>
        {isUser ? (
          <div className="text-sm whitespace-pre-wrap">{message.content}</div>
        ) : (
          <Markdown content={message.content} />
        )}
      </div>
    </div>
  );
}

function EmptyState({ mode }: { mode: Mode }) {
  const examples: Record<Mode, string[]> = {
    generate: [
      "Write a TypeScript debounce function with generics and cancel support",
      "Create a FastAPI endpoint that uploads files to S3 with progress tracking",
    ],
    debug: [
      "Paste a stack trace + the failing function in the code panel",
      "Why does this React useEffect run twice on mount?",
    ],
    review: [
      "Audit this Express route for SQL injection and input validation issues",
      "Review the code panel for SOLID violations and naming problems",
    ],
    refactor: [
      "Refactor this class into a functional composition pattern",
      "Break this 200-line function into smaller, testable units",
    ],
    explain: [
      "Walk me through this async generator step by step",
      "Explain what each line of this regex does",
    ],
  };

  return (
    <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 py-12">
      <div className="w-12 h-12 rounded-lg bg-brand/20 border border-brand/40 flex items-center justify-center mb-3">
        <Code2 size={22} className="text-brand-light" />
      </div>
      <h2 className="text-lg font-semibold text-gray-200 mb-1">Ready to {mode} code</h2>
      <p className="text-sm mb-4 max-w-md">
        Paste code in the editor below for context, then describe your task. Switch task modes above to optimize the assistant's behavior.
      </p>
      <div className="space-y-1.5 text-xs text-gray-500">
        {examples[mode].map((e, i) => (
          <div key={i} className="bg-ink-800 border border-ink-700 rounded px-3 py-1.5">{e}</div>
        ))}
      </div>
    </div>
  );
}
