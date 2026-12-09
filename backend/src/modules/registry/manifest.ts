import { z } from 'zod';

const setting = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  label: z.string(),
  type: z.enum(['number', 'boolean', 'string']),
  default: z.union([z.number(), z.boolean(), z.string()]),
});

/** Contrato estándar de todo módulo (widget). El frontend renderiza a partir de `ui`. */
export const manifestSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: z.string(),
  category: z.enum(['inventario', 'ventas', 'cobros', 'clientes', 'finanzas']),
  /** Explicación corta, en lenguaje de calle, de para qué sirve. */
  pitch: z.string(),
  description: z.string(),
  /** Palabras que ayudan al recomendador a ubicar el módulo. */
  keywords: z.array(z.string()),
  requires: z.array(z.string()),
  permissions: z.array(z.string()),
  settings: z.array(setting),
  ui: z.object({ component: z.string(), route: z.string(), icon: z.string() }),
});

export type WidgetManifest = z.infer<typeof manifestSchema>;
export type WidgetSetting = z.infer<typeof setting>;
