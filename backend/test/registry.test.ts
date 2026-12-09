import { describe, expect, it } from 'vitest';
import { WidgetRegistry } from '../src/modules/registry/registry.js';
import type { WidgetManifest } from '../src/modules/registry/manifest.js';

const base = (id: string, requires: string[] = []): WidgetManifest => ({
  id, version: '1.0.0', name: id, category: 'ventas', pitch: 'x', description: 'x', keywords: [], requires, permissions: [], settings: [],
  ui: { component: 'X', route: '/x', icon: 'x' },
});

describe('Widget Registry', () => {
  it('ordena la instalación: primero las dependencias', () => {
    const r = new WidgetRegistry();
    expect(r.closure(['resumen'])).toEqual(['inventario', 'ventas', 'resumen']);
    expect(r.closure(['cobros', 'clientes'])).toEqual(['inventario', 'ventas', 'cobros', 'clientes']);
  });

  it('detecta dependencias faltantes y dependientes activos', () => {
    const r = new WidgetRegistry();
    expect(r.missingDependencies(['cobros'], new Set())).toEqual({ cobros: ['ventas'] });
    expect(r.missingDependencies(['cobros'], new Set(['ventas']))).toEqual({});
    expect(r.dependentsOf('ventas', new Set(['ventas', 'cobros', 'resumen'])).sort()).toEqual(['cobros', 'resumen']);
  });

  it('rechaza catálogos rotos al arrancar (ciclos, dependencias inexistentes, duplicados)', () => {
    expect(() => new WidgetRegistry([base('a', ['b']), base('b', ['a'])])).toThrow(/circular/);
    expect(() => new WidgetRegistry([base('a', ['fantasma'])])).toThrow(/no existe/);
    expect(() => new WidgetRegistry([base('a'), base('a')])).toThrow(/duplicado/);
  });

  it('valida la configuración contra los ajustes del manifest', () => {
    const r = new WidgetRegistry();
    expect(r.buildConfig('inventario')).toEqual({ lowStockThreshold: 5 });
    expect(() => r.buildConfig('inventario', { lowStockThreshold: 'mucho' })).toThrow();
    expect(() => r.buildConfig('inventario', { otra: 1 })).toThrow();
  });
});
