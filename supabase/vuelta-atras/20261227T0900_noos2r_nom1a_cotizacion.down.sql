-- supabase/vuelta-atras/20261227T0900_noos2r_nom1a_cotizacion.down.sql
-- Vuelta atrás de la NOM1a: quita de lab_regla las filas que puso, y ninguna más. La tabla y las reglas de la ALT1a se quedan.
-- Las reconoce por la clave, el día en que se consultaron y su fecha de inicio: una fila corregida después, con otro «consultado», no se quita.
set local lock_timeout = '10s';
delete from public.lab_regla where consultado = date '2026-12-27' and desde in ('2023-01-01', '2024-01-01', '2025-01-01', '2026-01-01', '2027-01-01') and clave in (
  'tope_max_mes', 'tope_max_dia', 'tope_min_mes', 'tope_min_hora', 'base_min_mes', 'base_min_dia', 'base_min_hora', 'comunes', 'equidad', 'desempleo',
  'garantia_salarial', 'formacion', 'horas_extra', 'solidaridad', 'solidaridad_hasta', 'contrato_corto', 'formativo', 'accidentes',
  'salario_minimo_mes', 'salario_minimo_dia', 'salario_minimo_anio');
