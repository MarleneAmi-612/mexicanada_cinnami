-- Cobros libres: una línea de venta puede no ser un producto del inventario (p. ej. "Servicio de entrega").
ALTER TABLE sale_items ALTER COLUMN product_id DROP NOT NULL;
