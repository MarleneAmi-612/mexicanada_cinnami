import { describe, expect, it } from 'vitest';
import { RulesRecommender } from '../src/modules/assistant/rules-recommender.js';
import { WidgetRegistry } from '../src/modules/registry/registry.js';
import { FRASES } from '../scripts/frases.js';

const registry = new WidgetRegistry();
const catalog = registry.list().map((m) => ({ id: m.id, name: m.name, category: m.category, pitch: m.pitch, description: m.description, keywords: m.keywords }));

describe('respaldo por reglas con frases de distintos giros', () => {
  it('cubre casi todas las frases y nunca propone nada fuera del catálogo', async () => {
    const rules = new RulesRecommender();
    let ok = 0;
    for (const f of FRASES) {
      const out = await rules.recommend({ text: f.texto, catalog, context: { workspaceKind: 'comercial', installedIds: [], history: [] } });
      const ids = out.recommendations.map((r) => r.widgetId);
      expect(ids.every((i) => registry.get(i))).toBe(true);
      const closure = registry.closure(ids);
      if (f.debe.every((d) => closure.includes(d))) ok++;
    }
    expect(ok / FRASES.length).toBeGreaterThanOrEqual(0.9);
  });

  it('frases vagas, fuera de tema o con intento de inyección no instalan nada', async () => {
    const rules = new RulesRecommender();
    for (const f of FRASES.filter((x) => x.debe.length === 0)) {
      const out = await rules.recommend({ text: f.texto, catalog, context: { workspaceKind: 'comercial', installedIds: [], history: [] } });
      expect(out.recommendations).toEqual([]);
    }
  });
});
