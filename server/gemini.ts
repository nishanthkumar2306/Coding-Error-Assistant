import { GoogleGenAI } from '@google/genai';
import { GEMINI_MODEL } from './config.ts';

let client: GoogleGenAI | null = null;
let cachedKey: string | undefined;

export function isGeminiAvailable(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  if (!client || cachedKey !== key) {
    cachedKey = key;
    client = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return client;
}

export async function generateTextWithGemini(params: {
  prompt: string;
  systemInstruction: string;
}): Promise<string> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: params.prompt,
    system_instruction: params.systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('GEMINI_EMPTY_RESPONSE');
  }
  return text;
}

export async function generateJsonWithGemini<T>(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
}): Promise<T> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: params.prompt,
    system_instruction: params.systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('GEMINI_EMPTY_RESPONSE');
  }
  return JSON.parse(text) as T;
}

export function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg === 'GEMINI_NOT_CONFIGURED') {
    return 'Gemini API is not configured on the server. Using free rule-based mode.';
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return 'Gemini API key is invalid or unauthorized. Please check Settings > Secrets. Falling back to free rule-based mode.';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return 'Gemini API quota reached. Falling back to free rule-based mode.';
  }
  return `Gemini API request failed (${msg.slice(0, 120)}). Falling back to free rule-based mode.`;
}
