"use client";

import dynamic from "next/dynamic";

const Monaco = dynamic(() => import("@monaco-editor/react"), { ssr: false });

type Props = {
  value: string;
  language: string;
  onChange: (v: string) => void;
};

export default function CodeEditor({ value, language, onChange }: Props) {
  return (
    <div className="border border-ink-700 rounded-md overflow-hidden">
      <Monaco
        height="280px"
        theme="vs-dark"
        language={language}
        value={value}
        onChange={(v) => onChange(v ?? "")}
        options={{
          fontSize: 13,
          fontFamily: "JetBrains Mono, Fira Code, Menlo, monospace",
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          tabSize: 2,
          wordWrap: "on",
          automaticLayout: true,
        }}
      />
    </div>
  );
}
