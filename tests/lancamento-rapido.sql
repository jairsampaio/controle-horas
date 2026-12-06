\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE servicos_prestados (
  id uuid PRIMARY KEY,
  data date NOT NULL,
  hora_inicial time NOT NULL,
  hora_final time NOT NULL,
  horas numeric(10,2) NOT NULL,
  valor_hora numeric(10,2),
  qtd_horas numeric(5,2) GENERATED ALWAYS AS
    (EXTRACT(epoch FROM (hora_final - hora_inicial)) / 3600) STORED,
  valor_total numeric(10,2) GENERATED ALWAYS AS
    ((EXTRACT(epoch FROM (hora_final - hora_inicial)) / 3600) * valor_hora) STORED
);

INSERT INTO pg_temp.servicos_prestados (id, data, hora_inicial, hora_final, horas, valor_hora) VALUES
  ('00000000-0000-4000-8000-000000000001', '2026-07-31', '09:00:00', '17:00:00', 8, 100.50),
  ('00000000-0000-4000-8000-000000000002', '2026-08-03', '09:00:00', '13:15:00', 4.25, 100.50),
  ('00000000-0000-4000-8000-000000000003', '2026-08-04', '09:00:00', '09:00:36', 0.01, 100.50),
  ('00000000-0000-4000-8000-000000000004', '2026-08-05', '09:00:00', '09:00:36', 0.01, NULL);

DO $test$
BEGIN
  IF EXISTS (SELECT FROM pg_temp.servicos_prestados WHERE horas IS DISTINCT FROM qtd_horas) THEN
    RAISE EXCEPTION 'Hours differ from the stored duration';
  END IF;

  IF (SELECT array_agg(valor_total ORDER BY data) FROM pg_temp.servicos_prestados)
    IS DISTINCT FROM ARRAY[804.00, 427.13, 1.01, NULL]::numeric[] THEN
    RAISE EXCEPTION 'Unexpected amounts or rounding';
  END IF;

  BEGIN
    INSERT INTO pg_temp.servicos_prestados (id, data, hora_inicial, hora_final, horas) VALUES
      ('00000000-0000-4000-8000-000000000005', '2026-08-06', '09:00:00', '13:00:00', 4),
      ('00000000-0000-4000-8000-000000000006', '2026-08-07', '09:00:00', '13:00:00', NULL);
    RAISE EXCEPTION 'Invalid batch accepted';
  EXCEPTION WHEN not_null_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO pg_temp.servicos_prestados (id, data, hora_inicial, hora_final, horas) VALUES
      ('00000000-0000-4000-8000-000000000007', '2026-08-06', '09:00:00', '13:00:00', 4),
      ('00000000-0000-4000-8000-000000000001', '2026-07-31', '09:00:00', '17:00:00', 8);
    RAISE EXCEPTION 'Duplicate batch accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  IF (SELECT count(*) FROM pg_temp.servicos_prestados) <> 4 THEN
    RAISE EXCEPTION 'Failed batch persisted a partial row';
  END IF;
END
$test$;

ROLLBACK;
SELECT 'A12 duration, billing and atomicity verified with synthetic data.' AS result;
