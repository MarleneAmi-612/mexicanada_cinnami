import type { Env } from '../../config/env.js';
import { FallbackRecommender, GeminiRecommender, LlmRecommender } from './llm-recommender.js';
import type { Recommender } from './recommender.js';
import { RulesRecommender } from './rules-recommender.js';

export interface BuiltRecommender {
  recommender: Recommender;
  /** Texto para el log de arranque: qué motor quedó activo. */
  label: string;
  /** Avisos de configuración (por ejemplo, pidieron IA pero falta la clave). */
  warnings: string[];
}

/** Elige el motor del asistente. Si falta la clave del proveedor, queda en reglas y lo dice claro. */
export function buildRecommender(env: Env, onLlmError: (e: unknown) => void = () => undefined): BuiltRecommender {
  const rules = new RulesRecommender();
  if (env.ASSISTANT_MODE !== 'llm') return { recommender: rules, label: 'reglas', warnings: [] };

  const key = env.LLM_PROVIDER === 'gemini' ? env.GEMINI_API_KEY : env.ANTHROPIC_API_KEY;
  if (!key) {
    const keyName = env.LLM_PROVIDER === 'gemini' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY';
    return {
      recommender: rules,
      label: 'reglas',
      warnings: [`ASSISTANT_MODE=llm pero falta ${keyName}: el asistente usará reglas de palabras clave.`],
    };
  }
  const primary =
    env.LLM_PROVIDER === 'gemini'
      ? new GeminiRecommender({ apiKey: key, model: env.GEMINI_MODEL })
      : new LlmRecommender({ apiKey: key, model: env.ANTHROPIC_MODEL });
  const model = env.LLM_PROVIDER === 'gemini' ? env.GEMINI_MODEL : env.ANTHROPIC_MODEL;
  return {
    recommender: new FallbackRecommender(primary, rules, onLlmError),
    label: `${env.LLM_PROVIDER} (${model}) con reglas de respaldo`,
    warnings: [],
  };
}
