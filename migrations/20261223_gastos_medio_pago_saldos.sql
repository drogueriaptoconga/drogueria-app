-- 20261223_gastos_medio_pago_saldos.sql
-- Agrega medio de pago a gastos y tabla de saldos iniciales por medio.

ALTER TABLE gastos
  ADD COLUMN IF NOT EXISTS medio_pago VARCHAR(20) NOT NULL DEFAULT 'Efectivo';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'gastos_medio_pago_check'
  ) THEN
    ALTER TABLE gastos
      ADD CONSTRAINT gastos_medio_pago_check
      CHECK (medio_pago IN ('Efectivo', 'Nequi'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS saldos_medios_pago (
  id SERIAL PRIMARY KEY,
  medio VARCHAR(20) NOT NULL UNIQUE CHECK (medio IN ('Efectivo', 'Nequi')),
  saldo_inicial NUMERIC(12,2) NOT NULL DEFAULT 0,
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO saldos_medios_pago (medio, saldo_inicial)
VALUES ('Efectivo', 0), ('Nequi', 0)
ON CONFLICT (medio) DO NOTHING;
