-- NOM1a · LABORAL · tipos, topes y salario mínimo de 2023 a 2027 (spec: /mnt/project-files/laboral/NOM_especificacion.md).
--
--   · SOLO AÑADE filas a lab_regla, la tabla que crea la ALT1a (20261227T0800). Sin ella, se para y lo dice.
--   · No cambia ninguna tabla, función ni fila que ya exista. Nada las lee todavía: el motor de la nómina (NOM2) será el primero.
--   · Cada año se cierra el 31/12: en enero no vale lo de diciembre. Si falta un valor, el lector (_shared/nomina/reglas.ts) dice cuál y no calcula.
--
-- De dónde sale cada cifra (leída el 27/12/2026) y qué significa su estado:
--   publicado       leída en el BOE. Los textos están en docs/conta/fuentes/textos (orden-cotizacion-*, smi-*, rdl-3-2026, rdl-46-2026, rdl-2-2023); las tablas
--                   (bases por grupo, mínimas por hora y tarifa de accidentes), que esos textos no recogen, en los PDF del BOE.
--   proyecto        leída en el proyecto de Orden de cotización de 2027 (Ministerio de Inclusión). La Orden no está publicada.
--   sin_contrastar  vista solo en una fuente que no es oficial. Son dos cosas: de 2027, las mínimas por hora de cada grupo y las cuotas de los
--                   formativos (el proyecto se cortaba antes de los arts. 39 y 46); y las cifras de la tarifa de accidentes por CNAE-2009, tomadas de una
--                   mutua (la redacción es la que estuvo vigente de 2019 a 2025, la del Real Decreto-ley 28/2018).
-- Todo lo que no es «publicado» hace que la nómina salga «Provisional».
-- Los tipos van en tanto por ciento (4.70 es el 4,70 %). «empresa» y «trabajador» es quien paga.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0900_noos2r_nom1a_cotizacion.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_regla') is null then
    raise exception 'NOM1a necesita antes la ALT1a (20261227T0800): falta la tabla public.lab_regla.';
  end if;
end $$;

-- ═════════════════════════ 1 · Lo que cambia cada año ═════════════════════════
with orden(anio, norma, enlace) as (values
  (2023, 'Orden PCM/74/2023, modificada por la Orden PCM/313/2023', 'https://www.boe.es/buscar/act.php?id=BOE-A-2023-2472'),
  (2024, 'Orden PJC/51/2024, modificada por la Orden PJC/281/2024', 'https://www.boe.es/buscar/act.php?id=BOE-A-2024-1691'),
  (2025, 'Orden PJC/178/2025', 'https://www.boe.es/buscar/act.php?id=BOE-A-2025-3780'),
  (2026, 'Orden PJC/297/2026', 'https://www.boe.es/buscar/act.php?id=BOE-A-2026-7296'),
  (2027, 'Proyecto de Orden de cotización de 2027', 'https://participacion.inclusion.gob.es/participacion/downloadFile?blob=Texto+Orden+cotizacion+2027.pdf&amp=&norma=2026033')
),
-- art_a: artículo en las órdenes de 2023 y 2024 · art_b: en las de 2025, 2026 y el proyecto de 2027 · estado27: el del valor de 2027
v(clave, ambito, unidad, art_a, art_b, v23, v24, v25, v26, v27, estado27) as (values
  -- Topes y bases. tope_min_mes: el mínimo de accidentes es el salario mínimo más un sexto, y nunca menos que esto.
  ('tope_max_mes',   '{}'::jsonb,     'eur_mes', 'art. 2.1', 'art. 2.1', 4495.50, 4720.50, 4909.50, 5101.20, 5341.20, 'proyecto'),
  ('tope_max_dia',   '{}',            'eur_dia', 'art. 3',   'art. 3',   149.85,  157.35,  163.65,  170.04,  178.04,  'proyecto'),
  ('tope_min_mes',   '{}',            'eur_mes', 'art. 2.2', 'art. 2.2', 1260.00, 1323.00, 1381.20, 1424.40, 1500.30, 'proyecto'),
  ('base_min_mes',   '{"grupo": 1}',  'eur_mes', 'art. 3',   'art. 3',   1759.50, 1847.40, 1929.00, 1989.30, 2095.20, 'proyecto'),
  ('base_min_mes',   '{"grupo": 2}',  'eur_mes', 'art. 3',   'art. 3',   1459.20, 1532.10, 1599.60, 1649.70, 1737.60, 'proyecto'),
  ('base_min_mes',   '{"grupo": 3}',  'eur_mes', 'art. 3',   'art. 3',   1269.30, 1332.90, 1391.70, 1435.20, 1511.70, 'proyecto'),
  ('base_min_mes',   '{"grupo": 4}',  'eur_mes', 'art. 3',   'art. 3',   1260.00, 1323.00, 1381.20, 1424.40, 1500.30, 'proyecto'),
  ('base_min_mes',   '{"grupo": 5}',  'eur_mes', 'art. 3',   'art. 3',   1260.00, 1323.00, 1381.20, 1424.40, 1500.30, 'proyecto'),
  ('base_min_mes',   '{"grupo": 6}',  'eur_mes', 'art. 3',   'art. 3',   1260.00, 1323.00, 1381.20, 1424.40, 1500.30, 'proyecto'),
  ('base_min_mes',   '{"grupo": 7}',  'eur_mes', 'art. 3',   'art. 3',   1260.00, 1323.00, 1381.20, 1424.40, 1500.30, 'proyecto'),
  ('base_min_dia',   '{"grupo": 8}',  'eur_dia', 'art. 3',   'art. 3',   42.00,   44.10,   46.04,   47.48,   50.01,   'proyecto'),
  ('base_min_dia',   '{"grupo": 9}',  'eur_dia', 'art. 3',   'art. 3',   42.00,   44.10,   46.04,   47.48,   50.01,   'proyecto'),
  ('base_min_dia',   '{"grupo": 10}', 'eur_dia', 'art. 3',   'art. 3',   42.00,   44.10,   46.04,   47.48,   50.01,   'proyecto'),
  ('base_min_dia',   '{"grupo": 11}', 'eur_dia', 'art. 3',   'art. 3',   42.00,   44.10,   46.04,   47.48,   50.01,   'proyecto'),
  -- Jornada parcial: mínimo por hora trabajada. tope_min_hora es el de accidentes, desempleo, garantía salarial y formación.
  ('tope_min_hora',  '{}',            'eur_hora', 'art. 36.3', 'art. 38.3', 7.59,  7.97,  8.32,  8.58,  9.04, 'proyecto'),
  ('base_min_hora',  '{"grupo": 1}',  'eur_hora', 'art. 37.1', 'art. 39.1', 10.60, 11.13, 11.62, 11.98, 12.62, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 2}',  'eur_hora', 'art. 37.1', 'art. 39.1', 8.79,  9.23,  9.64,  9.94,  10.47, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 3}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.65,  8.03,  8.38,  8.65,  9.11, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 4}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 5}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 6}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 7}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 8}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 9}',  'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 10}', 'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  ('base_min_hora',  '{"grupo": 11}', 'eur_hora', 'art. 37.1', 'art. 39.1', 7.59,  7.97,  8.32,  8.58,  9.04, 'sin_contrastar'),
  -- Tipos
  ('comunes',        '{"paga": "empresa"}',    'pct', 'art. 4.a', 'art. 4.a', 23.60, 23.60, 23.60, 23.60, 23.60, 'proyecto'),
  ('comunes',        '{"paga": "trabajador"}', 'pct', 'art. 4.a', 'art. 4.a', 4.70,  4.70,  4.70,  4.70,  4.70, 'proyecto'),
  ('equidad',        '{"paga": "empresa"}',    'pct', 'art. 4.c', 'art. 16',  0.50,  0.58,  0.67,  0.75,  0.83, 'publicado'),
  ('equidad',        '{"paga": "trabajador"}', 'pct', 'art. 4.c', 'art. 16',  0.10,  0.12,  0.13,  0.15,  0.17, 'publicado'),
  -- Desempleo: «indefinido» es el tipo del punto 1º, que también vale para contratos temporales de sustitución, de relevo, formativos y de personas
  -- con discapacidad del 33 % o más. «temporal» es el del punto 2º: los demás de duración determinada. Quien calcula no puede mirar solo el nombre.
  ('desempleo',      '{"contrato": "indefinido", "paga": "empresa"}',    'pct', 'art. 31.2.a.1º', 'art. 33.2.a.1º', 5.50, 5.50, 5.50, 5.50, 5.50, 'proyecto'),
  ('desempleo',      '{"contrato": "indefinido", "paga": "trabajador"}', 'pct', 'art. 31.2.a.1º', 'art. 33.2.a.1º', 1.55, 1.55, 1.55, 1.55, 1.55, 'proyecto'),
  ('desempleo',      '{"contrato": "temporal", "paga": "empresa"}',      'pct', 'art. 31.2.a.2º', 'art. 33.2.a.2º', 6.70, 6.70, 6.70, 6.70, 6.70, 'proyecto'),
  ('desempleo',      '{"contrato": "temporal", "paga": "trabajador"}',   'pct', 'art. 31.2.a.2º', 'art. 33.2.a.2º', 1.60, 1.60, 1.60, 1.60, 1.60, 'proyecto'),
  ('garantia_salarial', '{"paga": "empresa"}',    'pct', 'art. 31.2.b', 'art. 33.2.b', 0.20, 0.20, 0.20, 0.20, 0.20, 'proyecto'),
  ('formacion',      '{"paga": "empresa"}',    'pct', 'art. 31.2.c', 'art. 33.2.c', 0.60, 0.60, 0.60, 0.60, 0.60, 'proyecto'),
  ('formacion',      '{"paga": "trabajador"}', 'pct', 'art. 31.2.c', 'art. 33.2.c', 0.10, 0.10, 0.10, 0.10, 0.10, 'proyecto'),
  ('horas_extra',    '{"tipo": "fuerza_mayor", "paga": "empresa"}',    'pct', 'art. 5', 'art. 5', 12.00, 12.00, 12.00, 12.00, 12.00, 'proyecto'),
  ('horas_extra',    '{"tipo": "fuerza_mayor", "paga": "trabajador"}', 'pct', 'art. 5', 'art. 5', 2.00,  2.00,  2.00,  2.00,  2.00, 'proyecto'),
  ('horas_extra',    '{"tipo": "resto", "paga": "empresa"}',           'pct', 'art. 5', 'art. 5', 23.60, 23.60, 23.60, 23.60, 23.60, 'proyecto'),
  ('horas_extra',    '{"tipo": "resto", "paga": "trabajador"}',        'pct', 'art. 5', 'art. 5', 4.70,  4.70,  4.70,  4.70,  4.70, 'proyecto'),
  -- Solidaridad: desde 2025, solo sobre lo que pasa del tope máximo. Los dos primeros tramos acaban en «hasta»; el tercero no tiene fin.
  ('solidaridad_hasta', '{"tramo": 1}', 'eur_mes', null, 'art. 17.1', null, null, 5400.45, 5611.32, 5875.32, 'proyecto'),
  ('solidaridad_hasta', '{"tramo": 2}', 'eur_mes', null, 'art. 17.1', null, null, 7364.25, 7651.80, 8011.80, 'proyecto'),
  ('solidaridad',    '{"tramo": 1, "paga": "empresa"}',    'pct', null, 'art. 17.1.a', null, null, 0.77, 0.96, 1.15, 'proyecto'),
  ('solidaridad',    '{"tramo": 1, "paga": "trabajador"}', 'pct', null, 'art. 17.1.a', null, null, 0.15, 0.19, 0.23, 'proyecto'),
  ('solidaridad',    '{"tramo": 2, "paga": "empresa"}',    'pct', null, 'art. 17.1.b', null, null, 0.83, 1.04, 1.25, 'proyecto'),
  ('solidaridad',    '{"tramo": 2, "paga": "trabajador"}', 'pct', null, 'art. 17.1.b', null, null, 0.17, 0.21, 0.25, 'proyecto'),
  ('solidaridad',    '{"tramo": 3, "paga": "empresa"}',    'pct', null, 'art. 17.1.c', null, null, 0.98, 1.22, 1.46, 'proyecto'),
  ('solidaridad',    '{"tramo": 3, "paga": "trabajador"}', 'pct', null, 'art. 17.1.c', null, null, 0.19, 0.24, 0.29, 'proyecto'),
  -- Contrato temporal de menos de 30 días: se paga una vez, al acabar. La paga la empresa.
  ('contrato_corto', '{"paga": "empresa"}', 'eur', 'art. 26.1', 'art. 28.1', 29.74, 31.22, 32.60, 33.62, 35.41, 'proyecto'),
  -- Contrato de formación en alternancia: cuota fija al mes si la base no pasa de la mínima. El desempleo y la equidad van con su tipo sobre la mínima.
  ('formativo',      '{"contingencia": "comunes", "paga": "empresa"}',           'eur_mes', 'art. 44', 'art. 46', 51.06, 53.61, 55.97, 57.72, 60.80, 'sin_contrastar'),
  ('formativo',      '{"contingencia": "comunes", "paga": "trabajador"}',        'eur_mes', 'art. 44', 'art. 46', 10.18, 10.69, 11.16, 11.51, 12.12, 'sin_contrastar'),
  ('formativo',      '{"contingencia": "accidentes", "paga": "empresa"}',        'eur_mes', 'art. 44', 'art. 46', 7.03,  7.38,  7.71,  7.95,  8.37, 'sin_contrastar'),
  ('formativo',      '{"contingencia": "garantia_salarial", "paga": "empresa"}', 'eur_mes', 'art. 44', 'art. 46', 3.88,  4.07,  4.25,  4.38,  4.61, 'sin_contrastar'),
  ('formativo',      '{"contingencia": "formacion", "paga": "empresa"}',         'eur_mes', 'art. 44', 'art. 46', 1.90,  2.00,  2.09,  2.16,  2.28, 'sin_contrastar'),
  ('formativo',      '{"contingencia": "formacion", "paga": "trabajador"}',      'eur_mes', 'art. 44', 'art. 46', 0.25,  0.26,  0.27,  0.28,  0.29, 'sin_contrastar')
),
anual as (
  select v.clave, v.ambito, x.valor, v.unidad, make_date(x.anio, 1, 1) desde, make_date(x.anio, 12, 31) hasta,
         case when x.anio = 2027 and v.clave = 'equidad' then 'Ley General de la Seguridad Social, en la redacción del Real Decreto-ley 2/2023' else o.norma end norma,
         case when x.anio = 2027 and v.clave = 'equidad' then 'disposición transitoria 43ª' when x.anio <= 2024 then v.art_a else v.art_b end articulo,
         case when x.anio = 2027 and v.clave = 'equidad' then 'https://www.boe.es/buscar/act.php?id=BOE-A-2023-6967' else o.enlace end enlace,
         case when x.anio = 2027 then v.estado27 else 'publicado' end estado
    from v
    cross join lateral (values (2023, v.v23), (2024, v.v24), (2025, v.v25), (2026, v.v26), (2027, v.v27)) x(anio, valor)
    join orden o on o.anio = x.anio
   where x.valor is not null
),
-- Salario mínimo: por 14 pagas (mes), por día, y lo mínimo que puede sumar el año
smi as (
  select s.clave, '{}'::jsonb ambito, s.valor, s.unidad, make_date(r.anio, 1, 1) desde, make_date(r.anio, 12, 31) hasta, r.norma, s.articulo,
         'https://www.boe.es/buscar/act.php?id=' || r.boe enlace, 'publicado' estado
    from (values
      (2023, 'Real Decreto 99/2023',   'BOE-A-2023-3982',  1080.00, 36.00, 15120.00),
      (2024, 'Real Decreto 145/2024',  'BOE-A-2024-2251',  1134.00, 37.80, 15876.00),
      (2025, 'Real Decreto 87/2025',   'BOE-A-2025-2576',  1184.00, 39.47, 16576.00),
      (2026, 'Real Decreto 126/2026',  'BOE-A-2026-3815',  1221.00, 40.70, 17094.00),
      (2027, 'Real Decreto 1013/2026', 'BOE-A-2026-24189', 1286.00, 42.87, 18004.00)
    ) r(anio, norma, boe, mes, dia, total)
    cross join lateral (values ('salario_minimo_mes', r.mes, 'eur_mes', 'art. 1'), ('salario_minimo_dia', r.dia, 'eur_dia', 'art. 1'),
                               ('salario_minimo_anio', r.total, 'eur_anio', 'art. 3.1')) s(clave, valor, unidad, articulo)
),
-- ═════════════════════════ 2 · Accidentes de trabajo, por actividad (código|incapacidad temporal|invalidez, muerte y supervivencia) ═════════════════════════
-- Manda el código más largo que encaje: para el 1071 vale el 107 y no el 10. Una letra detrás es un trabajo concreto dentro de esa actividad:
-- v y w, grupos segundo y tercero del Mar; y, interior de mina; x, carga y descarga; u, espectáculos taurinos.
-- Las letras sueltas son ocupaciones, y mandan sobre la actividad: a, oficina; b, representantes; d, oficios en obras e instalaciones;
-- f, camiones de más de 3,5 t; g, limpieza; h, vigilancia.
tarifa(version, filas) as (values
  ('2025', $t$
    01|1.50|1.10 0113|1.00|1.00 0119|1.00|1.00 0129|2.25|2.90 0130|1.15|1.10 014|1.80|1.50 0147|1.25|1.15 015|1.60|1.20 016|1.60|1.20 0163|1.50|1.15
    017|1.80|1.50 02|2.25|2.90 03|3.05|3.35 03v|2.10|2.00 03w|1.65|1.70 0322|3.05|3.20 0330|2.25|2.90 05|2.30|2.90 05y|3.45|3.70 06|2.30|2.90
    07|2.30|2.90 08|2.30|2.90 0811|3.45|3.70 09|2.30|2.90 10|1.60|1.60 101|2.00|1.90 102|1.80|1.50 106|1.70|1.60 107|1.05|0.90 108|1.05|0.90
    11|1.60|1.60 12|1.00|0.80 13|1.00|0.85 1391|0.80|0.70 14|0.80|0.70 1424|1.50|1.10 15|1.50|1.10 16|2.25|2.90 1624|2.10|2.00 1626|2.10|2.00
    1627|2.20|2.70 1628|2.10|2.00 17|1.00|1.05 171|2.00|1.50 18|1.00|1.00 19|1.45|1.90 20|1.60|1.40 204|1.50|1.20 206|1.50|1.20 21|1.30|1.10
    22|1.75|1.25 23|2.10|2.00 231|1.60|1.50 232|1.60|1.50 2331|1.60|1.50 234|1.60|1.50 237|2.75|3.35 24|2.00|1.85 25|2.00|1.85 26|1.50|1.10
    27|1.60|1.20 279|1.65|1.25 28|2.00|1.85 29|1.60|1.20 30|2.00|1.85 3091|1.60|1.20 3092|1.60|1.20 31|2.00|1.85 32|1.60|1.20 321|1.00|0.85
    322|1.00|0.85 33|2.00|1.85 3313|1.50|1.10 3314|1.60|1.20 35|1.80|1.50 36|2.10|1.60 37|2.10|1.60 38|2.10|1.60 39|2.10|1.60 41|3.35|3.35
    42|3.35|3.35 43|3.35|3.35 436|1.00|1.05 46|1.40|1.20 4618|1.00|1.05 4623|1.80|1.50 4624|1.80|1.50 4632|1.70|1.45 4638|1.60|1.40 4671|1.00|1.05
    4672|1.00|1.05 4673|1.70|1.20 4682|1.80|1.50 4683|1.80|1.50 4684|1.80|1.55 4687|1.80|1.55 4689|1.45|1.25 4690|1.80|1.55 47|0.95|0.70 473|1.00|0.85
    4781|1.00|1.05 4782|1.00|1.05 4783|1.70|1.20 49|1.80|1.50 494|2.00|1.70 50|2.00|1.85 51|1.90|1.70 52|1.80|1.50 52x|3.35|3.35 5221|1.00|1.10
    5232|1.00|0.85 53|1.00|0.75 5330|1.00|1.05 55|0.80|0.70 56|0.80|0.70 58|0.65|1.00 59|0.80|0.70 60|0.80|0.70 6039|0.80|0.85 61|0.80|0.70
    62|0.80|0.70 63|0.65|1.00 64|0.80|0.70 65|0.80|0.70 66|0.80|0.70 68|0.65|1.00 69|0.80|0.70 70|0.80|0.70 71|0.65|1.00 72|0.80|0.70 73|0.90|0.80
    7330|0.80|0.70 74|0.90|0.85 742|0.80|0.70 75|1.50|1.10 77|1.00|1.00 78|1.55|1.20 78x|3.35|3.35 781|0.95|1.00 79|0.80|0.70 80|1.40|2.20
    81|2.10|1.50 811|1.00|0.85 82|1.00|1.05 8220|0.80|0.70 8292|1.80|1.50 84|0.65|1.00 842|1.40|2.20 85|0.80|0.70 86|0.80|0.70 869|0.95|0.80
    87|0.80|0.70 88|0.80|0.70 90|0.80|0.70 91|0.80|0.70 914|1.75|1.20 92|0.80|0.70 93|1.70|1.30 93u|2.85|3.35 94|0.65|1.00 95|1.50|1.10 9524|2.00|1.85
    9531|2.45|2.00 9532|1.70|1.20 9540|1.00|1.05 96|0.85|0.70 9621|0.80|0.70 9622|0.80|0.70 9630|1.80|1.50 9699|1.50|1.10 97|0.80|0.70 99|1.20|1.15
    a|0.80|0.70 b|1.00|1.00 d|3.35|3.35 f|3.35|3.35 g|2.10|1.50 h|1.40|2.20
  $t$),
  ('2009', $t$
    01|1.50|1.10 0113|1.00|1.00 0119|1.00|1.00 0129|2.25|2.90 0130|1.15|1.10 014|1.80|1.50 0147|1.25|1.15 015|1.60|1.20 016|1.60|1.20 0164|1.15|1.10
    017|1.80|1.50 02|2.25|2.90 03|3.05|3.35 03v|2.10|2.00 03w|1.65|1.70 0322|3.05|3.20 05|2.30|2.90 05y|3.45|3.70 06|2.30|2.90 07|2.30|2.90
    08|2.30|2.90 0811|3.45|3.70 09|2.30|2.90 10|1.60|1.60 101|2.00|1.90 102|1.80|1.50 106|1.70|1.60 107|1.05|0.90 108|1.05|0.90 11|1.60|1.60
    12|1.00|0.80 13|1.00|0.85 1391|0.80|0.70 14|0.80|0.70 1411|1.50|1.10 1420|1.50|1.10 143|0.80|0.70 15|1.50|1.10 16|2.25|2.90 1624|2.10|2.00
    1629|2.10|2.00 17|1.00|1.05 171|2.00|1.50 18|1.00|1.00 19|1.45|1.90 20|1.60|1.40 204|1.50|1.20 206|1.50|1.20 21|1.30|1.10 22|1.75|1.25
    23|2.10|2.00 231|1.60|1.50 232|1.60|1.50 2331|1.60|1.50 234|1.60|1.50 237|2.75|3.35 24|2.00|1.85 25|2.00|1.85 26|1.50|1.10 27|1.60|1.20
    28|2.00|1.85 29|1.60|1.20 30|2.00|1.85 3091|1.60|1.20 3092|1.60|1.20 31|2.00|1.85 32|1.60|1.20 321|1.00|0.85 322|1.00|0.85 33|2.00|1.85
    3313|1.50|1.10 3314|1.60|1.20 35|1.80|1.50 36|2.10|1.60 37|2.10|1.60 38|2.10|1.60 39|2.10|1.60 41|3.35|3.35 411|0.85|0.80 42|3.35|3.35
    43|3.35|3.35 45|1.00|1.05 452|2.45|2.00 454|1.70|1.20 46|1.40|1.20 4623|1.80|1.50 4624|1.80|1.50 4632|1.80|1.50 4638|1.60|1.40 4672|1.80|1.50
    4673|1.80|1.50 4674|1.80|1.55 4677|1.80|1.55 4690|1.80|1.55 47|0.95|0.70 473|1.00|0.85 49|1.80|1.50 494|2.00|1.70 50|2.00|1.85 51|1.90|1.70
    52|1.80|1.50 52x|3.35|3.35 5221|1.00|1.10 53|1.00|0.75 55|0.80|0.70 56|0.80|0.70 58|0.65|1.00 59|0.80|0.70 60|0.80|0.70 61|0.80|0.70 62|0.80|0.70
    63|0.65|1.00 6391|0.80|0.70 64|0.80|0.70 65|0.80|0.70 66|0.80|0.70 68|0.65|1.00 69|0.80|0.70 70|0.80|0.70 71|0.65|1.00 72|0.80|0.70 73|0.90|0.80
    74|0.90|0.85 742|0.80|0.70 75|1.50|1.10 77|1.00|1.00 78|1.55|1.20 78x|3.35|3.35 781|0.95|1.00 79|0.80|0.70 80|1.40|2.20 81|2.10|1.50 811|1.00|0.85
    82|1.00|1.05 8220|0.80|0.70 8292|1.80|1.50 84|0.65|1.00 842|1.40|2.20 85|0.80|0.70 86|0.80|0.70 869|0.95|0.80 87|0.80|0.70 88|0.80|0.70
    90|0.80|0.70 91|0.80|0.70 9104|1.75|1.20 92|0.80|0.70 93|1.70|1.30 93u|2.85|3.35 94|0.65|1.00 95|1.50|1.10 9524|2.00|1.85 96|0.85|0.70
    9602|0.80|0.70 9603|1.80|1.50 9609|1.50|1.10 97|0.80|0.70 99|1.20|1.15
    a|0.80|0.70 b|1.00|1.00 d|3.35|3.35 f|3.35|3.35 g|2.10|1.50 h|1.40|2.20
  $t$)
),
accidentes as (
  select 'accidentes' clave,
         case when f.cod ~ '^[a-z]$' then jsonb_build_object('cnae_version', t.version, 'ocupacion', f.cod)
              when f.cod ~ '[a-z]$' then jsonb_build_object('cnae_version', t.version, 'cnae', left(f.cod, -1), 'trabajo', right(f.cod, 1))
              else jsonb_build_object('cnae_version', t.version, 'cnae', f.cod) end || jsonb_build_object('contingencia', c.contingencia) ambito,
         c.valor, 'pct' unidad,
         case t.version when '2025' then date '2026-01-01' else date '2023-01-01' end desde,
         case t.version when '2025' then null else date '2025-12-31' end hasta,
         case t.version when '2025' then 'Ley General de la Seguridad Social, tarifa de primas (Real Decreto-ley 3/2026)'
                        else 'Ley 42/2006, tarifa de primas (Real Decreto-ley 28/2018)' end norma,
         case t.version when '2025' then 'disposición adicional 61ª' else 'disposición adicional 4ª' end articulo,
         case t.version when '2025' then 'https://www.boe.es/buscar/act.php?id=BOE-A-2026-2548'
                        else 'https://www.boe.es/buscar/act.php?id=BOE-A-2018-17992' end enlace,
         case t.version when '2025' then 'publicado' else 'sin_contrastar' end estado
    from tarifa t
    cross join lateral regexp_split_to_table(btrim(t.filas, E' \n\t'), '\s+') l(linea)
    cross join lateral (select split_part(l.linea, '|', 1) cod, split_part(l.linea, '|', 2)::numeric it, split_part(l.linea, '|', 3)::numeric ims) f
    cross join lateral (values ('incapacidad_temporal', f.it), ('invalidez_y_muerte', f.ims)) c(contingencia, valor)
)
insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
select t.clave, t.ambito, t.valor, t.unidad, t.desde, t.hasta, t.norma, t.articulo, t.enlace, date '2026-12-27', t.estado
  from (select * from anual union all select * from smi union all select * from accidentes) t
 where not exists (select 1 from public.lab_regla r where r.clave = t.clave and r.ambito = t.ambito and r.desde = t.desde);
