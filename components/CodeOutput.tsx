"use client";

import { useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { LANGUAGE_SYNTAX_MAP } from "@/lib/config";
import { Copy, Check, ChevronDown, ChevronUp } from "lucide-react";

type Props = {
  code: string;
  explanation: string;
  setupInstructions: string;
  language: string;
};

export default function CodeOutput({ code, explanation, setupInstructions, language }: Props) {
  const [copied, setCopied] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const syntax = LANGUAGE_SYNTAX_MAP[language] || "typescript";

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Explanation */}
      <div className="bg-indigo-950 border border-indigo-800 rounded-lg p-4">
        <p className="text-indigo-200 text-sm leading-relaxed">{explanation}</p>
      </div>

      {/* Code block */}
      <div className="relative rounded-xl overflow-hidden border border-gray-700">
        <div className="flex items-center justify-between px-4 py-2 bg-gray-800 border-b border-gray-700">
          <span className="text-xs text-gray-400 uppercase tracking-wider font-mono">{language}</span>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
          >
            {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
            {copied ? "Copied!" : "Copy code"}
          </button>
        </div>
        <SyntaxHighlighter
          language={syntax}
          style={vscDarkPlus}
          customStyle={{ margin: 0, borderRadius: 0, fontSize: "13px", maxHeight: "480px" }}
          showLineNumbers
        >
          {code}
        </SyntaxHighlighter>
      </div>

      {/* Setup instructions collapsible */}
      <div className="border border-gray-700 rounded-lg overflow-hidden">
        <button
          onClick={() => setShowSetup(!showSetup)}
          className="w-full flex items-center justify-between px-4 py-3 bg-gray-800 text-sm text-gray-300 hover:text-white transition-colors"
        >
          <span className="font-medium">Setup Instructions</span>
          {showSetup ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {showSetup && (
          <div className="p-4 bg-gray-900 text-sm text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
            {setupInstructions}
          </div>
        )}
      </div>
    </div>
  );
}
