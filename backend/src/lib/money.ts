/** Todo el dinero se guarda en centavos (enteros) para evitar errores de punto flotante. */

export function pesosToCents(pesos: number): number {
  return Math.round(pesos * 100);
}

export function centsToPesos(cents: number): number {
  return cents / 100;
}

/** pey maneja pesos con decimales; comparamos siempre en centavos. */
export function sameAmount(pesos: number, cents: number): boolean {
  return pesosToCents(pesos) === cents;
}
