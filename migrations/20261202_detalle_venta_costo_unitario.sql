-- Guarda el costo unitario (en la misma unidad de precio_venta) al momento de la venta.
-- Permite que los reportes no dependan del costo actual del catálogo, evitando
-- que cambios posteriores de configuración (p. ej. venta exclusiva por caja)
-- recalculen ventas antiguas con un multiplicador incorrecto y generen
-- ganancias negativas espurias.
ALTER TABLE detalle_venta
    ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(10,2);
