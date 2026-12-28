-- NOM3a · LABORAL · los importes con los que se calcula la retención del IRPF de la nómina, de 2026 y 2027 (spec: /mnt/project-files/laboral/NOM_especificacion.md).
--
--   · SOLO AÑADE filas a lab_regla. No cambia ninguna tabla, función ni fila que ya exista. Ninguna nómina las lee todavía: lo hará NOM3b.
--   · Cada año se cierra el 31/12: en enero no vale lo de diciembre. Si falta un valor, el lector (_shared/nomina/reglas.ts) dice cuál y no calcula.
--   · De 2025 y antes no hay: esos meses siguen con la retención que confirma una persona.
--
-- De dónde sale cada cifra (leída el 28/12/2026): del algoritmo que publica la Agencia Tributaria para cada año, y cotejada con el Reglamento del IRPF (arts. 81 a 87).
-- Los textos están en docs/conta/fuentes/textos (aeat-retenciones-*, rd-439-2007, ley-35-2006).
--   · En 2026 hubo dos algoritmos, hasta el 9 de septiembre y desde el 10. Solo cambia La Palma, que pasa a tratarse como Ceuta y Melilla.
--   · En 2027 cambia una cosa: la cuota baja hasta 1.033,58 € a quien cobra menos de 23.171,89 € (Real Decreto-ley 38/2026, convalidado, BOE-A-2026-25021).
--   · La Palma en 2027 va sin contrastar: el algoritmo la nombra, pero la ley (disposición adicional 57ª) solo llega hasta 2026. Aquí manda la ley: sin rebaja, y sale «Provisional».
-- Los tipos y los factores van en tanto por ciento (43 es el 43 %; 175 es multiplicar por 1,75).
-- Vuelta atrás: supabase/vuelta-atras/20261228T1000_i69ew8_nom3a_retencion.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_regla') is null then
    raise exception 'NOM3a necesita antes la ALT1a (20261227T0800): falta la tabla public.lab_regla.';
  end if;
end $$;

with v(clave, ambito, unidad, articulo, v26, v27) as (values
  -- La escala: hasta dónde llega cada tramo y su tipo. El sexto no tiene techo.
  ('irpf_escala_hasta', '{"tramo": 1}'::jsonb, 'eur', 'Reglamento, art. 85.1', 12450.00, 12450.00),
  ('irpf_escala_hasta', '{"tramo": 2}', 'eur', 'Reglamento, art. 85.1', 20200.00, 20200.00),
  ('irpf_escala_hasta', '{"tramo": 3}', 'eur', 'Reglamento, art. 85.1', 35200.00, 35200.00),
  ('irpf_escala_hasta', '{"tramo": 4}', 'eur', 'Reglamento, art. 85.1', 60000.00, 60000.00),
  ('irpf_escala_hasta', '{"tramo": 5}', 'eur', 'Reglamento, art. 85.1', 300000.00, 300000.00),
  ('irpf_escala_tipo',  '{"tramo": 1}', 'pct', 'Reglamento, art. 85.1', 19, 19),
  ('irpf_escala_tipo',  '{"tramo": 2}', 'pct', 'Reglamento, art. 85.1', 24, 24),
  ('irpf_escala_tipo',  '{"tramo": 3}', 'pct', 'Reglamento, art. 85.1', 30, 30),
  ('irpf_escala_tipo',  '{"tramo": 4}', 'pct', 'Reglamento, art. 85.1', 37, 37),
  ('irpf_escala_tipo',  '{"tramo": 5}', 'pct', 'Reglamento, art. 85.1', 45, 45),
  ('irpf_escala_tipo',  '{"tramo": 6}', 'pct', 'Reglamento, art. 85.1', 47, 47),
  -- Hasta cuánto se cobra sin retención. «situacion» es la del modelo 145; «hijos» 2 es dos o más. La situación 1 exige un hijo.
  ('irpf_sin_retencion', '{"situacion": 1, "hijos": 1}', 'eur_anio', 'Reglamento, art. 81', 17644.00, 17644.00),
  ('irpf_sin_retencion', '{"situacion": 1, "hijos": 2}', 'eur_anio', 'Reglamento, art. 81', 18694.00, 18694.00),
  ('irpf_sin_retencion', '{"situacion": 2, "hijos": 0}', 'eur_anio', 'Reglamento, art. 81', 17197.00, 17197.00),
  ('irpf_sin_retencion', '{"situacion": 2, "hijos": 1}', 'eur_anio', 'Reglamento, art. 81', 18130.00, 18130.00),
  ('irpf_sin_retencion', '{"situacion": 2, "hijos": 2}', 'eur_anio', 'Reglamento, art. 81', 19262.00, 19262.00),
  ('irpf_sin_retencion', '{"situacion": 3, "hijos": 0}', 'eur_anio', 'Reglamento, art. 81', 15876.00, 15876.00),
  ('irpf_sin_retencion', '{"situacion": 3, "hijos": 1}', 'eur_anio', 'Reglamento, art. 81', 16342.00, 16342.00),
  ('irpf_sin_retencion', '{"situacion": 3, "hijos": 2}', 'eur_anio', 'Reglamento, art. 81', 16867.00, 16867.00),
  -- Los otros gastos
  ('irpf_gastos', '{"por": "todos"}',           'eur_anio', 'Ley 35/2006, art. 19.2.f)', 2000.00, 2000.00),
  ('irpf_gastos', '{"por": "mudanza"}',         'eur_anio', 'Ley 35/2006, art. 19.2.f)', 2000.00, 2000.00),
  ('irpf_gastos', '{"por": "discapacidad_33"}', 'eur_anio', 'Ley 35/2006, art. 19.2.f)', 3500.00, 3500.00),
  ('irpf_gastos', '{"por": "discapacidad_65"}', 'eur_anio', 'Ley 35/2006, art. 19.2.f)', 7750.00, 7750.00),
  -- La reducción por rendimientos del trabajo: tres tramos. En el 2 y el 3, la cuantía menos «baja» por lo que pasa del tramo anterior.
  ('irpf_trabajo_hasta',   '{"tramo": 1}', 'eur_anio', 'Reglamento, art. 83.3.d)', 14852.00, 14852.00),
  ('irpf_trabajo_hasta',   '{"tramo": 2}', 'eur_anio', 'Reglamento, art. 83.3.d)', 17673.52, 17673.52),
  ('irpf_trabajo_hasta',   '{"tramo": 3}', 'eur_anio', 'Reglamento, art. 83.3.d)', 19747.50, 19747.50),
  ('irpf_trabajo_cuantia', '{"tramo": 1}', 'eur_anio', 'Reglamento, art. 83.3.d)', 7302.00, 7302.00),
  ('irpf_trabajo_cuantia', '{"tramo": 2}', 'eur_anio', 'Reglamento, art. 83.3.d)', 7302.00, 7302.00),
  ('irpf_trabajo_cuantia', '{"tramo": 3}', 'eur_anio', 'Reglamento, art. 83.3.d)', 2364.34, 2364.34),
  ('irpf_trabajo_baja',    '{"tramo": 2}', 'pct', 'Reglamento, art. 83.3.d)', 175, 175),
  ('irpf_trabajo_baja',    '{"tramo": 3}', 'pct', 'Reglamento, art. 83.3.d)', 114, 114),
  -- Las demás reducciones
  ('irpf_reduccion', '{"por": "pensionista"}',  'eur_anio', 'Reglamento, arts. 81.2 y 83.3.e)', 600.00, 600.00),
  ('irpf_reduccion', '{"por": "desempleo"}',    'eur_anio', 'Reglamento, arts. 81.2 y 83.3.e)', 1200.00, 1200.00),
  ('irpf_reduccion', '{"por": "tres_hijos"}',   'eur_anio', 'Reglamento, art. 83.3.e)', 600.00, 600.00),
  -- El mínimo personal y familiar. «hijo_4» es el cuarto y cada uno de los siguientes.
  ('irpf_minimo', '{"de": "contribuyente"}',   'eur_anio', 'Ley 35/2006, art. 57', 5550.00, 5550.00),
  ('irpf_minimo', '{"de": "desde_65"}',        'eur_anio', 'Ley 35/2006, art. 57', 1150.00, 1150.00),
  ('irpf_minimo', '{"de": "desde_75"}',        'eur_anio', 'Ley 35/2006, art. 57', 1400.00, 1400.00),
  ('irpf_minimo', '{"de": "hijo_1"}',          'eur_anio', 'Ley 35/2006, art. 58', 2400.00, 2400.00),
  ('irpf_minimo', '{"de": "hijo_2"}',          'eur_anio', 'Ley 35/2006, art. 58', 2700.00, 2700.00),
  ('irpf_minimo', '{"de": "hijo_3"}',          'eur_anio', 'Ley 35/2006, art. 58', 4000.00, 4000.00),
  ('irpf_minimo', '{"de": "hijo_4"}',          'eur_anio', 'Ley 35/2006, art. 58', 4500.00, 4500.00),
  ('irpf_minimo', '{"de": "hijo_menor_3"}',    'eur_anio', 'Ley 35/2006, art. 58', 2800.00, 2800.00),
  ('irpf_minimo', '{"de": "mayor"}',           'eur_anio', 'Ley 35/2006, art. 59', 1150.00, 1150.00),
  ('irpf_minimo', '{"de": "mayor_desde_75"}',  'eur_anio', 'Ley 35/2006, art. 59', 1400.00, 1400.00),
  ('irpf_minimo', '{"de": "discapacidad_33"}', 'eur_anio', 'Ley 35/2006, art. 60', 3000.00, 3000.00),
  ('irpf_minimo', '{"de": "discapacidad_65"}', 'eur_anio', 'Ley 35/2006, art. 60', 9000.00, 9000.00),
  ('irpf_minimo', '{"de": "ayuda"}',           'eur_anio', 'Ley 35/2006, art. 60', 3000.00, 3000.00),
  ('irpf_minimo', '{"de": "alimentos"}',       'eur_anio', 'Reglamento, art. 85.2', 1980.00, 1980.00),
  -- La rebaja de quien cobra cerca del salario mínimo. En 2026 no existe: hasta 0 €.
  ('irpf_salario_minimo_hasta',   '{}', 'eur_anio', 'Reglamento, art. 85.3 (Real Decreto-ley 38/2026)', 0, 23171.89),
  ('irpf_salario_minimo_entera',  '{}', 'eur_anio', 'Reglamento, art. 85.3 (Real Decreto-ley 38/2026)', null, 18004.00),
  ('irpf_salario_minimo_cuantia', '{}', 'eur_anio', 'Reglamento, art. 85.3 (Real Decreto-ley 38/2026)', null, 1033.58),
  ('irpf_salario_minimo_baja',    '{}', 'pct',      'Reglamento, art. 85.3 (Real Decreto-ley 38/2026)', null, 20),
  -- El techo de la cuota y la deducción por vivienda
  ('irpf_techo_hasta',    '{}', 'eur_anio', 'Reglamento, art. 85 (85.3 en 2026, 85.4 en 2027)', 35200.00, 35200.00),
  ('irpf_techo_tipo',     '{}', 'pct',      'Reglamento, art. 85 (85.3 en 2026, 85.4 en 2027)', 43, 43),
  ('irpf_vivienda_hasta', '{}', 'eur_anio', 'Reglamento, art. 86.1', 33007.20, 33007.20),
  ('irpf_vivienda_tipo',  '{}', 'pct',      'Reglamento, art. 86.1', 2, 2),
  -- Los tipos que no se pueden pasar. «reducido» es Ceuta, Melilla y, cuando toca, La Palma.
  ('irpf_tipo_minimo', '{"contrato": "menos_de_un_anio", "territorio": "general"}',  'pct', 'Reglamento, art. 86.2', 2, 2),
  ('irpf_tipo_minimo', '{"contrato": "menos_de_un_anio", "territorio": "reducido"}', 'pct', 'Reglamento, art. 86.2', 0.80, 0.80),
  ('irpf_tipo_minimo', '{"contrato": "especial", "territorio": "general"}',          'pct', 'Reglamento, art. 86.2', 15, 15),
  ('irpf_tipo_minimo', '{"contrato": "especial", "territorio": "reducido"}',         'pct', 'Reglamento, art. 86.2', 6, 6),
  ('irpf_tipo_maximo', '{"territorio": "general"}',  'pct', 'Reglamento, art. 87.5', 47, 47),
  ('irpf_tipo_maximo', '{"territorio": "reducido"}', 'pct', 'Reglamento, art. 87.5', 19, 19),
  -- Qué parte de la cuota se retiene a quien vive y trabaja allí
  ('irpf_territorio', '{"donde": "ceuta_melilla"}', 'pct', 'Reglamento, art. 80.2; Ley 35/2006, art. 68.4', 40, 40)
),
filas as (
  select v.clave, v.ambito, a.valor, v.unidad, a.desde, a.hasta, a.anio, v.articulo, 'publicado' as estado
    from v cross join lateral (values (2026, v.v26, date '2026-01-01', date '2026-12-31'), (2027, v.v27, date '2027-01-01', date '2027-12-31')) a(anio, valor, desde, hasta)
   where a.valor is not null
  union all
  select 'irpf_territorio', '{"donde": "la_palma"}'::jsonb, p.valor, 'pct', p.desde, p.hasta, extract(year from p.desde)::int, 'Ley 35/2006, disposición adicional 57ª', p.estado
    from (values (100, date '2026-01-01', date '2026-09-09', 'publicado'), (40, date '2026-09-10', date '2026-12-31', 'publicado'), (100, date '2027-01-01', date '2027-12-31', 'sin_contrastar')) p(valor, desde, hasta, estado)
)
insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
select f.clave, f.ambito, f.valor, f.unidad, f.desde, f.hasta, 'Algoritmo de retenciones de ' || f.anio || ' (Agencia Tributaria)', f.articulo,
       case f.anio when 2027 then 'https://sede.agenciatributaria.gob.es/static_files/Sede/Programas_ayuda/Retenciones/2027/ALGORITMO_2027.pdf'
                   else case when f.desde >= date '2026-09-10' then 'https://sede.agenciatributaria.gob.es/static_files/Sede/Programas_ayuda/Retenciones/2026/Algoritmo%20Retenciones-2026_10sept.pdf'
                             else 'https://sede.agenciatributaria.gob.es/static_files/Sede/Programas_ayuda/Retenciones/2026/ALGORITMO_2026.pdf' end end,
       date '2026-12-28', f.estado
  from filas f
 where not exists (select 1 from public.lab_regla r where r.clave = f.clave and r.ambito = f.ambito and r.desde = f.desde);
