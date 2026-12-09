import { z } from 'zod';

export interface CatalogEntry {
  id: string;
  name: string;
  category: string;
  pitch: string;
  description: string;
  keywords: string[];
}

export interface RecommendInput {
  /** Lo que el usuario escribió (o dictó: el frontend manda el texto transcrito). */
  text: string;
  catalog: CatalogEntry[];
  context: { workspaceKind: 'personal' | 'comercial'; installedIds: string[]; history: string[] };
}

export const recommendOutputSchema = z.object({
  summary: z.string().max(600),
  recommendations: z.array(z.object({ widgetId: z.string(), reason: z.string().max(300) })).max(10),
  clarifyingQuestion: z.string().max(300).optional(),
});
export type RecommendOutput = z.infer<typeof recommendOutputSchema>;

/**
 * La IA solo ve el catálogo y el texto del usuario: no tiene acceso a la base de datos
 * ni puede instalar nada. Lo que devuelve se valida contra el Registry antes de usarse.
 */
export interface Recommender {
  recommend(input: RecommendInput): Promise<RecommendOutput>;
}
