-- 20261224_gastos_mixtos.sql
-- Permite gastos mixtos: una parte en Efectivo y otra parte en Nequi.

ALTER TABLE gastos
  ADD COLUMN IF NOT EXISTS monto_efectivo NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS monto_nequi NUMERIC(12,2);

UPDATE gastos
SET monto_efectivo = CASE WHEN medio_pago = 'Nequi' THEN 0 ELSE monto END,
    monto_nequi = CASE WHEN medio_pago = 'Nequi' THEN monto ELSE 0 END
WHERE monto_efectivo IS NULL OR monto_nequi IS NULL;

UPDATE gastos
SET monto_efectivo = 0
WHERE monto_efectivo IS NULL;

UPDATE gastos
SET monto_nequi = 0
WHERE monto_nequi IS NULL;

ALTER TABLE gastos
  ALTER COLUMN monto_efectivo SET DEFAULT 0,
  ALTER COLUMN monto_nequi SET DEFAULT 0,
  ALTER COLUMN monto_efectivo SET NOT NULL,
  ALTER COLUMN monto_nequi SET NOT NULL;

ALTER TABLE gastos DROP CONSTRAINT IF EXISTS gastos_medio_pago_check;

ALTER TABLE gastos
  ADD CONSTRAINT gastos_medio_pago_check
  CHECK (medio_pago IN ('Efectivo', 'Nequi', 'Mixto'));
