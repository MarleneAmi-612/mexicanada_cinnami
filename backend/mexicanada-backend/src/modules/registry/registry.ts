import { badRequest, conflict } from '../../lib/errors.js';
import { manifestSchema, type WidgetManifest } from './manifest.js';
import { MANIFESTS } from './manifests.js';

/** Catálogo centralizado de widgets. Se valida al arrancar: un manifest roto impide iniciar. */
export class WidgetRegistry {
  private readonly byId = new Map<string, WidgetManifest>();

  constructor(manifests: WidgetManifest[] = MANIFESTS) {
    for (const raw of manifests) {
      const m = manifestSchema.parse(raw);
      if (this.byId.has(m.id)) throw new Error(`Widget duplicado en el catálogo: ${m.id}`);
      this.byId.set(m.id, m);
    }
    for (const m of this.byId.values()) {
      for (const dep of m.requires) {
        if (!this.byId.has(dep)) throw new Error(`El widget "${m.id}" requiere "${dep}", que no existe en el catálogo`);
      }
    }
    this.assertAcyclic();
  }

  list(): WidgetManifest[] {
    return [...this.byId.values()];
  }

  get(id: string): WidgetManifest | undefined {
    return this.byId.get(id);
  }

  require(id: string): WidgetManifest {
    const m = this.byId.get(id);
    if (!m) throw badRequest(`El módulo "${id}" no existe en el catálogo`);
    return m;
  }

  /** Cierre de dependencias de `ids`, en orden de instalación (primero las dependencias). */
  closure(ids: string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const visit = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      for (const dep of this.require(id).requires) visit(dep);
      out.push(id);
    };
    ids.forEach(visit);
    return out;
  }

  /** Dependencias que le faltan a `ids` para poder instalarse, dado lo ya instalado. */
  missingDependencies(ids: string[], installed: Set<string>): Record<string, string[]> {
    const selected = new Set(ids);
    const missing: Record<string, string[]> = {};
    for (const id of ids) {
      const need = this.require(id).requires.filter((d) => !installed.has(d) && !selected.has(d));
      if (need.length) missing[id] = need;
    }
    return missing;
  }

  /** Módulos activos que dependen de `id` (RN-012: no se puede retirar si alguien lo necesita). */
  dependentsOf(id: string, active: Set<string>): string[] {
    return this.list()
      .filter((m) => active.has(m.id) && m.requires.includes(id))
      .map((m) => m.id);
  }

  /** Valida y completa la configuración de un widget contra los ajustes de su manifest. */
  buildConfig(id: string, input: Record<string, unknown> = {}): Record<string, string | number | boolean> {
    const m = this.require(id);
    const out: Record<string, string | number | boolean> = {};
    for (const s of m.settings) {
      const v = input[s.key] ?? s.default;
      if (typeof v !== s.type) throw badRequest(`El ajuste "${s.key}" debe ser de tipo ${s.type}`);
      out[s.key] = v as string | number | boolean;
    }
    const unknownKeys = Object.keys(input).filter((k) => !m.settings.some((s) => s.key === k));
    if (unknownKeys.length) throw conflict(`Ajustes desconocidos para "${id}": ${unknownKeys.join(', ')}`);
    return out;
  }

  private assertAcyclic() {
    const state = new Map<string, 1 | 2>();
    const visit = (id: string, path: string[]) => {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) throw new Error(`Dependencia circular: ${[...path, id].join(' -> ')}`);
      state.set(id, 1);
      for (const d of this.byId.get(id)!.requires) visit(d, [...path, id]);
      state.set(id, 2);
    };
    for (const id of this.byId.keys()) visit(id, []);
  }
}
