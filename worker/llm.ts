// Il "cervello" che scrive e parla. È dietro un'unica funzione (llmJSON), così il modello si cambia
// con l'impostazione LLM_PROVIDER / LLM_MODEL senza toccare il resto dell'app.
// Oggi: Gemini (gratis). Per aggiungere Claude via API basta scrivere un'altra funzione come `gemini` qui sotto.
import type { Env } from './types';
import type { Meter } from './db';
import { clip } from './util';

export interface LLMReq {
  system: string;
  messages: { role: 'user' | 'assistant'; text: string }[];
  schema: Record<string, unknown>; // JSON Schema della risposta
  temperature?: number;
  maxTokens?: number;
}

export async function llmJSON<T>(env: Env, meter: Meter, req: LLMReq): Promise<T> {
  const provider = (env.LLM_PROVIDER || 'gemini').toLowerCase();
  if (provider !== 'gemini') throw new Error(`Modello "${provider}" non ancora collegato: per ora c'è solo gemini`);
  const text = await gemini(env, meter, req);
  try {
    return JSON.parse(text) as T;
  } catch {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(text.slice(a, b + 1)) as T;
    throw new Error('Il modello non ha risposto in formato valido');
  }
}

// Gemini vuole i tipi in maiuscolo (OBJECT, STRING…)
function toGemini(s: any): any {
  if (Array.isArray(s)) return s.map(toGemini);
  if (!s || typeof s !== 'object') return s;
  const o: any = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'type' && typeof v === 'string') o.type = v.toUpperCase();
    else if (k === 'properties') o.properties = Object.fromEntries(Object.entries(v as object).map(([n, x]) => [n, toGemini(x)]));
    else if (k === 'items') o.items = toGemini(v);
    else o[k] = v;
  }
  return o;
}

async function gemini(env: Env, meter: Meter, req: LLMReq): Promise<string> {
  if (!env.GEMINI_API_KEY) throw new Error('Manca la chiave Gemini');
  const models = [env.LLM_MODEL || 'gemini-3.5-flash-lite', env.LLM_FALLBACK_MODEL].filter(Boolean) as string[];
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: req.system }] },
    contents: req.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
    generationConfig: { temperature: req.temperature ?? 0.4, maxOutputTokens: req.maxTokens ?? 8192, responseMimeType: 'application/json', responseSchema: toGemini(req.schema) },
  });
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const model = models[Math.min(attempt === 2 ? 1 : 0, models.length - 1)];
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body,
      signal: AbortSignal.timeout(90000),
    });
    meter.add('gemini');
    if (r.ok) {
      const j: any = await r.json();
      const text = (j.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join('');
      if (text) return text;
      last = 'risposta vuota (' + (j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || '?') + ')';
    } else {
      last = `Gemini ${r.status}: ${clip(await r.text(), 200)}`;
      if (![429, 500, 502, 503, 504].includes(r.status)) break;
    }
    await new Promise((res) => setTimeout(res, 2500 * (attempt + 1)));
  }
  throw new Error(last || 'Gemini non risponde');
}
