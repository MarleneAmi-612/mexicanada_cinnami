import type { RecommendInput, RecommendOutput, Recommender } from './recommender.js';

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ');

/** Recomendador determinista (sin red): sirve como respaldo del LLM y para desarrollo/pruebas. */
export class RulesRecommender implements Recommender {
  async recommend({ text, catalog, context }: RecommendInput): Promise<RecommendOutput> {
    const haystack = ` ${normalize([...context.history, text].join(' '))} `;
    const hits: { id: string; word: string; score: number }[] = [];
    for (const w of catalog) {
      const matched = w.keywords.map(normalize).filter((k) => k && haystack.includes(` ${k} `));
      if (matched.length) hits.push({ id: w.id, word: matched[0]!, score: matched.length });
    }
    hits.sort((a, b) => b.score - a.score);

    if (hits.length === 0) {
      return {
        summary: 'Todavía no tengo claro qué necesitas.',
        recommendations: [],
        clarifyingQuestion: '¿Qué vendes o qué te gustaría controlar? Por ejemplo: "vendo tamales y quiero cobrar con QR".',
      };
    }
    const byId = new Map(catalog.map((c) => [c.id, c]));
    return {
      summary: 'Por lo que cuentas, te armaría un espacio a tu medida con estos módulos.',
      recommendations: hits.map((h) => ({
        widgetId: h.id,
        reason: `${byId.get(h.id)!.pitch} Lo sugiero porque mencionaste "${h.word}".`,
      })),
    };
  }
}
