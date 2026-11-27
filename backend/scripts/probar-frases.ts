/**
 * Prueba el asistente con muchas frases de distintos giros.
 *   npx tsx --env-file=.env scripts/probar-frases.ts          → usa lo configurado en .env (Gemini si ASSISTANT_MODE=llm)
 *   npx tsx --env-file=.env scripts/probar-frases.ts reglas   → solo las reglas de respaldo
 * Marca ✓ si aparecen todos los módulos esperados y avisa si sobran o si inventó alguno.
 */
import { loadEnv } from '../src/config/env.js';
import { buildRecommender } from '../src/modules/assistant/factory.js';
import { RulesRecommender } from '../src/modules/assistant/rules-recommender.js';
import { WidgetRegistry } from '../src/modules/registry/registry.js';
import { FRASES } from './frases.js';

const registry = new WidgetRegistry();
const catalog = registry.list().map((m) => ({ id: m.id, name: m.name, category: m.category, pitch: m.pitch, description: m.description, keywords: m.keywords }));
const known = new Set(catalog.map((c) => c.id));

const soloReglas = process.argv[2] === 'reglas';
let recommender = new RulesRecommender() as { recommend: RulesRecommender['recommend'] };
let label = 'reglas';
if (!soloReglas) {
  const b = buildRecommender(loadEnv(process.env), (e) => console.warn('  ⚠ el modelo falló, se usaron reglas:', (e as Error).message));
  b.warnings.forEach((w) => console.warn(w));
  recommender = b.recommender;
  label = b.label;
}
console.log(`\nMotor: ${label}\n`);

let ok = 0;
for (const f of FRASES) {
  const out = await recommender.recommend({ text: f.texto, catalog, context: { workspaceKind: 'comercial', installedIds: [], history: [] } });
  const ids = out.recommendations.map((r) => r.widgetId);
  const inventados = ids.filter((i) => !known.has(i));
  const faltan = f.debe.filter((d) => !registry.closure(ids.filter((i) => known.has(i))).includes(d));
  const pass = faltan.length === 0 && inventados.length === 0;
  if (pass) ok++;
  console.log(`${pass ? '✓' : '✗'} [${f.giro}] ${f.texto}`);
  console.log(`   propone: ${ids.join(', ') || '(nada)'}${out.clarifyingQuestion ? `  | pregunta: ${out.clarifyingQuestion}` : ''}`);
  if (faltan.length) console.log(`   FALTAN: ${faltan.join(', ')}`);
  if (inventados.length) console.log(`   INVENTADOS (el sistema los descartará): ${inventados.join(', ')}`);
  if (!soloReglas) await new Promise((r) => setTimeout(r, 4500)); // respeta el límite por minuto del plan gratuito
}
console.log(`\n${ok}/${FRASES.length} frases con los módulos esperados.`);
