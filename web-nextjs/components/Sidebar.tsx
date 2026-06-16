"use client";

import { Plus, MessageSquare, Trash2 } from "lucide-react";

export type Conversation = {
  id: string;
  title: string;
  createdAt: number;
};

type Props = {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
};

export default function Sidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
}: Props) {
  return (
    <aside className="w-64 shrink-0 border-r border-ink-700 bg-ink-900 flex flex-col h-screen">
      <div className="p-3 border-b border-ink-700">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-md bg-brand flex items-center justify-center font-bold text-white">
            G
          </div>
          <div>
            <div className="font-semibold text-sm">Groq Code</div>
            <div className="text-xs text-gray-400">Companion</div>
          </div>
        </div>
        <button
          onClick={onNew}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-brand hover:bg-brand-dark text-white text-sm font-medium transition"
        >
          <Plus size={16} /> New session
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
        {conversations.length === 0 && (
          <div className="text-xs text-gray-500 px-2 py-3">
            No sessions yet. Start a new one.
          </div>
        )}
        {conversations.map((c) => (
          <div
            key={c.id}
            className={`group flex items-center gap-2 px-2 py-2 rounded-md cursor-pointer text-sm mb-1 ${
              c.id === activeId
                ? "bg-ink-700 text-white"
                : "text-gray-300 hover:bg-ink-800"
            }`}
            onClick={() => onSelect(c.id)}
          >
            <MessageSquare size={14} className="shrink-0 text-gray-400" />
            <div className="flex-1 truncate">{c.title}</div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(c.id);
              }}
              className="opacity-0 group-hover:opacity-100 text-gray-500 hover:text-red-400 transition"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="p-3 border-t border-ink-700 text-[11px] text-gray-500">
        History is stored locally in your browser.
      </div>
    </aside>
  );
}
