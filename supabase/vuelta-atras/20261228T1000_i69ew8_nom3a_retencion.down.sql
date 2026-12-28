-- supabase/vuelta-atras/20261228T1000_i69ew8_nom3a_retencion.down.sql
-- Vuelta atrás de la NOM3a: quita de lab_regla las filas que puso, y ninguna más.
-- Las reconoce por la clave, el día en que se consultaron y su fecha de inicio: una fila corregida después, con otro «consultado», no se quita.
set local lock_timeout = '10s';
delete from public.lab_regla where consultado = date '2026-12-28' and desde in ('2026-01-01', '2026-09-10', '2027-01-01') and clave in (
  'irpf_escala_hasta', 'irpf_escala_tipo', 'irpf_sin_retencion', 'irpf_gastos', 'irpf_trabajo_hasta', 'irpf_trabajo_cuantia', 'irpf_trabajo_baja', 'irpf_reduccion', 'irpf_minimo',
  'irpf_salario_minimo_hasta', 'irpf_salario_minimo_entera', 'irpf_salario_minimo_cuantia', 'irpf_salario_minimo_baja', 'irpf_techo_hasta', 'irpf_techo_tipo',
  'irpf_vivienda_hasta', 'irpf_vivienda_tipo', 'irpf_tipo_minimo', 'irpf_tipo_maximo', 'irpf_territorio');
