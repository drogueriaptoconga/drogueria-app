-- 20261231_entradas_medio_pago.sql
-- Registra con qué medio de pago se pagó cada compra de mercancía (entradas_stock).
-- Las columnas quedan NULL en el histórico para no alterar saldos ya cuadrados:
-- solo las entradas nuevas con medio_pago informado descuentan de Efectivo/Nequi.

ALTER TABLE entradas_stock
  ADD COLUMN IF NOT EXISTS medio_pago VARCHAR(20),
  ADD COLUMN IF NOT EXISTS monto_efectivo NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS monto_nequi NUMERIC(12,2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'entradas_stock_medio_pago_check'
  ) THEN
    ALTER TABLE entradas_stock
      ADD CONSTRAINT entradas_stock_medio_pago_check
      CHECK (medio_pago IS NULL OR medio_pago IN ('Efectivo', 'Nequi', 'Mixto'));
  END IF;
END $$;
