-- 20261231_ingresos_caja.sql
-- Libro independiente de dinero que entra en el modulo de Gastos (Efectivo / Nequi).
-- Cada registro se suma a los saldos sin modificar ventas, compras ni gastos existentes.

CREATE TABLE IF NOT EXISTS ingresos_caja (
  id SERIAL PRIMARY KEY,
  fecha_ingreso DATE NOT NULL DEFAULT CURRENT_DATE,
  monto_efectivo NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monto_efectivo >= 0),
  monto_nequi NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monto_nequi >= 0),
  concepto TEXT,
  usuario_id INTEGER,
  fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ingresos_caja_monto_positivo CHECK (monto_efectivo > 0 OR monto_nequi > 0)
);

CREATE INDEX IF NOT EXISTS ingresos_caja_fecha_ingreso_idx ON ingresos_caja (fecha_ingreso DESC, id DESC);
