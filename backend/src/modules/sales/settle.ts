import type { Queryable } from '../../db/index.js';
import { AppError } from '../../lib/errors.js';

/**
 * Descuenta del inventario lo vendido. Debe llamarse DENTRO de la transacción que cierra la venta.
 * El índice único inventory_sale_once_idx garantiza en la base que no se descuente dos veces.
 *
 * enforce = true  (efectivo, fiado): la mercancía sale ahora; si no alcanza, se rechaza todo.
 * enforce = false (CoDi): el dinero YA llegó, no se puede "rechazar"; se registra el faltante para revisarlo.
 *
 * Las líneas sin producto (cobros libres) no tocan el inventario.
 * Los productos se bloquean en orden fijo (por id) para que dos ventas simultáneas no se interbloqueen.
 */
export async function deductInventory(
  q: Queryable,
  p: { workspaceId: string; saleId: string; enforce: boolean },
): Promise<string[]> {
  const { rows } = await q.query<{ product_id: string; qty: number; name: string }>(
    `SELECT product_id, sum(qty)::int AS qty, min(name_snapshot) AS name
     FROM sale_items WHERE sale_id = $1 AND product_id IS NOT NULL GROUP BY product_id ORDER BY product_id`,
    [p.saleId],
  );
  const shortfall: string[] = [];
  for (const it of rows) {
    const cur = await q.query<{ stock: number }>('SELECT stock FROM products WHERE id = $1 FOR UPDATE', [it.product_id]);
    const stock = cur.rows[0]?.stock ?? 0;
    if (p.enforce && stock < it.qty) {
      throw new AppError(409, 'insufficient_stock', `No alcanza el inventario de "${it.name}": quedan ${stock} y la venta pide ${it.qty}`, {
        productId: it.product_id, stock, requested: it.qty,
      });
    }
    await q.query(
      `INSERT INTO inventory_movements (workspace_id, product_id, delta, reason, sale_id) VALUES ($1, $2, $3, 'sale', $4)`,
      [p.workspaceId, it.product_id, -it.qty, p.saleId],
    );
    await q.query('UPDATE products SET stock = stock - $2, updated_at = now() WHERE id = $1', [it.product_id, it.qty]);
    if (stock - it.qty < 0) shortfall.push(it.product_id);
  }
  return shortfall;
}
