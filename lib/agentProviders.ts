export type Message = { role: "system" | "user" | "assistant"; content: string };

export type ProviderConfig = {
  id:        string;
  name:      string;
  apiKey?:   string;
  baseUrl?:  string;
  model:     string;
};

export type ProviderEntry = {
  id:              string;
  name:            string;
  description:     string;
  requiresKey:     boolean;
  defaultBaseUrl?: string;
  models:          string[];
};

// ── Catalogue ─────────────────────────────────────────────────────────────────
export const PROVIDER_CATALOGUE: ProviderEntry[] = [
  {
    id: "ollama", name: "Ollama (Local)", description: "Run models locally — private, no API key needed",
    requiresKey: false, defaultBaseUrl: "http://localhost:11434",
    models: ["qwen2.5-coder:7b", "llama3.1:8b", "codellama", "llama3.2:3b", "mistral:7b-instruct", "deepseek-coder:6.7b"],
  },
  {
    id: "groq", name: "Groq (Fast · Free tier)", description: "Ultra-fast inference on open-source models — free API key at console.groq.com",
    requiresKey: true,
    models: ["llama-3.3-70b-versatile", "llama3-8b-8192", "mixtral-8x7b-32768", "gemma2-9b-it", "llama-3.1-8b-instant"],
  },
  {
    id: "together", name: "Together AI", description: "Open-source models as a service — free credits at api.together.xyz",
    requiresKey: true,
    models: ["Qwen/Qwen2.5-Coder-32B-Instruct", "meta-llama/Llama-3.3-70B-Instruct-Turbo", "mistralai/Mixtral-8x7B-Instruct-v0.1", "deepseek-ai/DeepSeek-V3"],
  },
  {
    id: "lmstudio", name: "LM Studio (Local)", description: "Local OpenAI-compatible server — download from lmstudio.ai",
    requiresKey: false, defaultBaseUrl: "http://localhost:1234/v1",
    models: ["local-model"],
  },
  {
    id: "huggingface", name: "Hugging Face", description: "Open-source models via HF Inference API — free tier at huggingface.co",
    requiresKey: true,
    models: ["Qwen/Qwen2.5-Coder-7B-Instruct", "meta-llama/Llama-3.1-8B-Instruct", "microsoft/phi-4"],
  },
];

// ── OpenAI-compatible streaming ───────────────────────────────────────────────
async function streamOpenAICompat(
  baseUrl:  string,
  apiKey:   string,
  model:    string,
  messages: Message[],
  onToken:  (t: string) => void,
): Promise<string> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method:  "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.2, max_tokens: 4096 }),
  });
  if (!res.ok) throw new Error(`${baseUrl} → ${res.status}: ${await res.text()}`);

  const reader  = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "", full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") continue;
      try {
        const d = JSON.parse(data);
        const t = d.choices?.[0]?.delta?.content ?? "";
        if (t) { full += t; onToken(t); }
      } catch { /* skip */ }
    }
  }
  return full;
}

// ── Ollama streaming ──────────────────────────────────────────────────────────
async function streamOllama(
  baseUrl:  string,
  model:    string,
  messages: Message[],
  onToken:  (t: string) => void,
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/chat`, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model, messages, stream: true,
      options: { temperature: 0.2, num_predict: 4096, num_thread: 8 },
    }),
  });
  if (!res.ok) throw new Error(`Ollama → ${res.status}: ${await res.text()}`);

  const reader  = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = "", full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const d = JSON.parse(line);
        const t = d.message?.content ?? "";
        if (t) { full += t; onToken(t); }
      } catch { /* skip */ }
    }
  }
  return full;
}

// ── Public API ────────────────────────────────────────────────────────────────
export async function callProvider(
  config:   ProviderConfig,
  messages: Message[],
  onToken:  (t: string) => void,
): Promise<string> {
  switch (config.id) {
    case "ollama":
      return streamOllama(config.baseUrl || "http://localhost:11434", config.model, messages, onToken);
    case "groq":
      return streamOpenAICompat("https://api.groq.com/openai/v1", config.apiKey!, config.model, messages, onToken);
    case "together":
      return streamOpenAICompat("https://api.together.xyz/v1", config.apiKey!, config.model, messages, onToken);
    case "lmstudio":
      return streamOpenAICompat(config.baseUrl || "http://localhost:1234/v1", "", config.model, messages, onToken);
    case "huggingface":
      return streamOpenAICompat("https://api-inference.huggingface.co/v1", config.apiKey!, config.model, messages, onToken);
    default:
      throw new Error(`Unknown provider: ${config.id}`);
  }
}
