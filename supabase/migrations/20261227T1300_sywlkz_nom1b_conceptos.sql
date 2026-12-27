-- NOM1b · LABORAL · los conceptos de la nómina: qué cotiza, qué tributa y cómo se calcula cada uno (spec: /mnt/project-files/laboral/NOM_especificacion.md).
--
--   · AÑADE lab_concepto_base (el juego de base, global: es ley, no dato de nadie) y lab_concepto_version (lo que cada despacho cambia, con fecha), y
--     once filas a lab_regla: los límites exentos de dietas, kilometraje, comida, seguro médico e indemnización, y la retención fija de los atrasos.
--   · Pone a los conceptos que ya están en lab_concepto (traídos de Cegid) una primera propuesta: de qué concepto de base nacen. Lo dudoso, «por revisar».
--   · NO CAMBIA ninguna tabla, función ni fila que ya exista. Nadie los lee todavía: el motor de la nómina (NOM2) será el primero.
--
-- Cómo funciona:
--   · Un concepto propio nace de otro (de la base o propio) y hereda lo que no se diga en «cambios». En «cambios», una clave a null quita lo heredado.
--   · Rige la última versión que empieza ese día o antes. Un cambio es una versión nueva: lo anterior no se pisa.
--   · Un propio con el código de uno de base lo sustituye en ese despacho.
--   · Al guardar se comprueba todo lo que hay desde esa fecha: que la fórmula se entienda, que lo que nombra exista, que no haya ciclos y que no se reparta
--     dos veces por días. La fórmula se calcula en un solo sitio, supabase/functions/_shared/nomina/formulas.ts; aquí solo se comprueba que esté bien escrita.
--     Los dos lectores se prueban con la misma lista: tests/unit/nomina/formulas-casos.json.
--
-- De dónde sale cada tratamiento: columna «norma». Leídos el 27/12/2026: el Reglamento del IRPF y la Ley del IRPF (docs/conta/fuentes/textos) y la tabla de
-- conceptos retributivos de la Seguridad Social (CRA, tabla 84, https://www.seg-social.es/descarga/es/188863), que dice de cada uno si puede ir dentro o
-- fuera de la base. El art. 147 de la Ley General de la Seguridad Social y el 23 del RD 2064/1995, en resumen y no en el BOE. Lo que no está claro va «por revisar».
-- Vuelta atrás: supabase/vuelta-atras/20261227T1300_sywlkz_nom1b_conceptos.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_regla') is null then
    raise exception 'NOM1b necesita antes la ALT1a (20261227T0800): falta la tabla public.lab_regla.';
  end if;
end $$;

-- ═════════════════════════ 1 · Los límites exentos ═════════════════════════
insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
select v.clave, v.ambito::jsonb, v.valor, v.unidad, v.desde, v.hasta, v.norma, v.articulo, 'https://www.boe.es/buscar/act.php?id=' || v.boe, date '2026-12-27', 'publicado'
  from (values
  ('exento_dieta', '{"pais": "espana", "pernocta": true}',      53.34, 'eur_dia', date '2023-01-01', null::date, 'Reglamento del IRPF (RD 439/2007)', 'art. 9.A.3.a', 'BOE-A-2007-6820'),
  ('exento_dieta', '{"pais": "extranjero", "pernocta": true}',  91.35, 'eur_dia', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 9.A.3.a', 'BOE-A-2007-6820'),
  ('exento_dieta', '{"pais": "espana", "pernocta": false}',     26.67, 'eur_dia', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 9.A.3.a', 'BOE-A-2007-6820'),
  ('exento_dieta', '{"pais": "extranjero", "pernocta": false}', 48.08, 'eur_dia', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 9.A.3.a', 'BOE-A-2007-6820'),
  ('exento_kilometro', '{}', 0.19, 'eur', '2023-01-01', '2023-07-16', 'Reglamento del IRPF (RD 439/2007)', 'art. 9.A.2.b', 'BOE-A-2007-6820'),
  ('exento_kilometro', '{}', 0.26, 'eur', '2023-07-17', null, 'Orden HFP/792/2023', 'artículo único', 'BOE-A-2023-16461'),
  ('exento_comida',    '{}', 11,   'eur_dia', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 45.2', 'BOE-A-2007-6820'),
  -- 500 € por persona asegurada: el trabajador, su cónyuge y sus descendientes. Con discapacidad, 1.500.
  ('exento_seguro_medico', '{}', 500, 'eur_anio', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 46', 'BOE-A-2007-6820'),
  ('exento_seguro_medico', '{"discapacidad": true}', 1500, 'eur_anio', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 46', 'BOE-A-2007-6820'),
  -- El techo de la indemnización exenta en el IRPF. A la Seguridad Social solo le importa la cuantía legal, sin este techo.
  ('exento_indemnizacion', '{}', 180000, 'eur', '2023-01-01', null, 'Ley del IRPF (Ley 35/2006)', 'art. 7.e', 'BOE-A-2006-20764'),
  ('retencion_atrasos', '{}', 15, 'pct', '2023-01-01', null, 'Reglamento del IRPF (RD 439/2007)', 'art. 80.1.5.º', 'BOE-A-2007-6820')
) v(clave, ambito, valor, unidad, desde, hasta, norma, articulo, boe)
where not exists (select 1 from public.lab_regla r where r.clave = v.clave and r.ambito = v.ambito::jsonb and r.desde = v.desde);

-- ═════════════════════════ 2 · Las tablas ═════════════════════════
create table if not exists public.lab_concepto_base (
  codigo         text not null check (codigo ~ '^[a-z][a-z0-9_]{1,29}$'),
  desde          date not null default '2023-01-01',
  activo         boolean not null default true,
  nombre         text not null,
  clase          text not null,
  cotiza_cc      text not null,
  cotiza_at      text not null,
  tributa        text not null,
  exento_clave   text,
  exento_ambito  jsonb,
  exento_por     text,
  hora_extra     text,
  liquidacion    text not null default 'mes',
  en_extra       boolean not null default false,
  en_vacaciones  boolean not null default false,
  en_it          boolean not null default false,
  proporcional   text not null default 'nada',
  formula        text,
  cra            text,
  cuenta         text,
  orden          int not null,
  norma          text not null,
  nota           text,
  por_revisar    boolean not null default false,
  primary key (codigo, desde)
);
comment on table public.lab_concepto_base is 'NOM1b (27/12/2026). El juego de base de conceptos de nómina. Global: es ley, no dato de nadie. Rige la última fila que empieza ese día o antes. Solo se escribe por migración.';
comment on column public.lab_concepto_base.clase is 'salarial | no_salarial | prestacion | indemnizacion | especie | deduccion.';
comment on column public.lab_concepto_base.cotiza_cc is 'Contingencias comunes: si | no | exceso (solo lo que pasa del límite exento) | prorrata (no el mes que se paga: ya cotiza repartido entre los doce).';
comment on column public.lab_concepto_base.cotiza_at is 'Accidentes, desempleo, garantía salarial y formación: los mismos valores que cotiza_cc.';
comment on column public.lab_concepto_base.tributa is 'Si entra en la base de la retención de IRPF: si | no | exceso | atrasos (los de años anteriores: retención fija de lab_regla, no la de la persona).';
comment on column public.lab_concepto_base.exento_clave is 'La clave de lab_regla con el importe exento (con exento_ambito).';
comment on column public.lab_concepto_base.exento_por is 'De qué es ese importe: dia | unidad | persona_anio (cada persona asegurada, al año) | indemnizacion_legal (lo que la ley obliga a pagar; en el IRPF, además, con el techo de la regla).';
comment on column public.lab_concepto_base.hora_extra is 'Cotización adicional de las horas extra: resto | fuerza_mayor.';
comment on column public.lab_concepto_base.liquidacion is 'En qué liquidación de seguros sociales va: mes (L00) | tramitacion (L02) | atrasos (L03) | vacaciones (L13) | doce_anteriores (se reparte entre los doce meses anteriores).';
comment on column public.lab_concepto_base.en_extra is 'Forma parte de las pagas extra, si el convenio no dice otra cosa.';
comment on column public.lab_concepto_base.en_vacaciones is 'Se cobra también en vacaciones.';
comment on column public.lab_concepto_base.en_it is 'Cuenta para el complemento de una baja, si el convenio no dice otra cosa.';
comment on column public.lab_concepto_base.proporcional is 'Cómo se reparte en un mes incompleto: dias | horas | nada.';
comment on column public.lab_concepto_base.cra is 'Código oficial del concepto retributivo (CRA). No es el número que va delante en lab_concepto.codigo_red, que es el de Cegid.';
comment on column public.lab_concepto_base.cuenta is 'Cuenta contable de propuesta (Plan General de Contabilidad). Cada despacho pone la suya.';

create table if not exists public.lab_concepto_version (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references public.accounts(id) on delete cascade,
  codigo       text not null check (codigo ~ '^[A-Za-z0-9_]{1,30}$'),
  desde        date not null,
  activo       boolean not null default true,
  padre        text not null,
  padre_base   boolean not null,
  cambios      jsonb not null default '{}' check (jsonb_typeof(cambios) = 'object'),
  nota         text,
  por_revisar  boolean not null default false,
  guardado_por uuid,
  guardado_at  timestamptz not null default now(),
  unique (account_id, codigo, desde),
  foreign key (account_id, codigo) references public.lab_concepto (account_id, codigo) on delete cascade,
  check (padre_base or padre <> codigo)
);
comment on table public.lab_concepto_version is 'NOM1b (27/12/2026). Los conceptos de cada despacho: de cuál nacen y qué cambian, con fecha. Rige la última versión que empieza ese día o antes. Se escribe con lab_concepto_guardar y se lee con lab_concepto_en.';
comment on column public.lab_concepto_version.cambios is 'Solo lo que cambia respecto al padre, con los nombres de lab_concepto_base. Una clave a null quita lo heredado.';

alter table public.lab_concepto_base enable row level security;
revoke all on public.lab_concepto_base from anon, authenticated;
grant select on public.lab_concepto_base to authenticated;
drop policy if exists lab_concepto_base_leer on public.lab_concepto_base;
create policy lab_concepto_base_leer on public.lab_concepto_base for select to authenticated using (true);
-- Sin política a propósito: se lee por lab_concepto_en, que comprueba quién llama.
alter table public.lab_concepto_version enable row level security;
revoke all on public.lab_concepto_version from anon, authenticated;

-- ═════════════════════════ 3 · El juego de base ═════════════════════════
insert into public.lab_concepto_base (codigo, nombre, clase, cotiza_cc, cotiza_at, tributa, en_extra, en_vacaciones, en_it, proporcional, formula, cra, cuenta, orden, norma)
values
  -- Lo que se cobra por trabajar
  ('salario_base',           'Salario base',                          'salarial', 'si', 'si', 'si', true,  true,  true,  'dias', null, '0001', '640', 10, 'LGSS art. 147.1; CRA 0001'),
  ('antiguedad',             'Antigüedad',                            'salarial', 'si', 'si', 'si', true,  true,  true,  'dias', null, '0001', '640', 20, 'LGSS art. 147.1; CRA 0001'),
  ('plus_convenio',          'Plus de convenio',                      'salarial', 'si', 'si', 'si', false, true,  true,  'dias', null, '0001', '640', 30, 'LGSS art. 147.1; CRA 0001'),
  ('complemento_puesto',     'Complemento de puesto',                 'salarial', 'si', 'si', 'si', false, true,  true,  'dias', null, '0001', '640', 40, 'LGSS art. 147.1; CRA 0001'),
  ('mejora_voluntaria',      'Mejora voluntaria',                     'salarial', 'si', 'si', 'si', false, true,  true,  'dias', null, '0001', '640', 50, 'LGSS art. 147.1; CRA 0001'),
  ('comision',               'Comisión',                              'salarial', 'si', 'si', 'si', false, true,  false, 'nada', null, '0001', '640', 60, 'LGSS art. 147.1; CRA 0001'),
  ('incentivo',              'Incentivo',                             'salarial', 'si', 'si', 'si', false, true,  false, 'nada', null, '0001', '640', 70, 'LGSS art. 147.1; CRA 0001'),
  ('plus_variable',          'Plus por noches, festivos o días sueltos', 'salarial', 'si', 'si', 'si', false, true, false, 'nada', null, '0001', '640', 75, 'LGSS art. 147.1; CRA 0001'),
  ('horas_complementarias',  'Horas complementarias',                 'salarial', 'si', 'si', 'si', false, true,  false, 'nada', 'unidades * precio', '0057', '640', 80, 'LGSS art. 147.1; CRA 0057'),
  ('horas_extra',            'Horas extra',                           'salarial', 'no', 'si', 'si', false, false, false, 'nada', 'unidades * precio', '0002', '640', 90, 'LGSS art. 147.2; RD 2064/1995 arts. 23.2.E y 24; CRA 0002'),
  ('horas_extra_mayor',      'Horas extra por fuerza mayor',          'salarial', 'no', 'si', 'si', false, false, false, 'nada', 'unidades * precio', '0003', '640', 100, 'LGSS art. 147.2; RD 2064/1995 arts. 23.2.E y 24; CRA 0003'),
  ('prorrata_pagas',         'Parte proporcional de pagas extra',     'salarial', 'si', 'si', 'si', false, true,  true,  'dias', null, '0004', '640', 110, 'LGSS art. 147.1; CRA 0004'),
  ('paga_extra',             'Paga extra',                            'salarial', 'prorrata', 'prorrata', 'si', false, false, false, 'nada', null, '0004', '640', 120, 'LGSS art. 147.1: lo que se cobra más tarde que cada mes se reparte entre los doce; CRA 0004'),
  ('retribucion_anual',      'Beneficios o bonus anual',              'salarial', 'prorrata', 'prorrata', 'si', false, false, false, 'nada', null, '0005', '640', 130, 'LGSS art. 147.1: lo que se cobra más tarde que cada mes se reparte entre los doce; CRA 0005'),
  ('vacaciones_pendientes',  'Vacaciones no disfrutadas',             'salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0006', '640', 140, 'LGSS art. 147.1: liquidación y cotización complementarias; CRA 0006'),
  ('atrasos',                'Atrasos',                               'salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0008', '640', 150, 'LGSS art. 147.1; CRA 0008'),
  ('atrasos_convenio',       'Atrasos de convenio',                   'salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0009', '640', 155, 'LGSS art. 147.1; CRA 0009'),
  ('atrasos_anteriores',     'Atrasos de años anteriores',            'salarial', 'si', 'si', 'atrasos', false, false, false, 'nada', null, '0008', '640', 157, 'LGSS art. 147.1; RIRPF art. 80.1.5.º; CRA 0008'),
  ('salarios_tramitacion',   'Salarios de tramitación',               'salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0007', '640', 160, 'LGSS art. 147.1; CRA 0007'),
  -- Lo que compensa un gasto o tiene un fin social
  ('plus_transporte',        'Plus de transporte',                    'no_salarial', 'si', 'si', 'si', false, false, false, 'dias', null, '0032', '640', 200, 'CRA 0032: siempre dentro de la base'),
  ('quebranto_moneda',       'Quebranto de moneda',                   'no_salarial', 'si', 'si', 'si', false, false, false, 'dias', null, '0027', '640', 210, 'CRA 0027: siempre dentro de la base'),
  ('desgaste_herramientas',  'Desgaste de herramientas',              'no_salarial', 'si', 'si', 'si', false, false, false, 'dias', null, '0028', '640', 220, 'CRA 0028: siempre dentro de la base'),
  ('ayuda_social',           'Ayuda o premio de la empresa',          'no_salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0001', '649', 240, 'LGSS art. 147.1; CRA 0001'),
  ('matrimonio',             'Gratificación por matrimonio',          'no_salarial', 'si', 'si', 'si', false, false, false, 'nada', null, '0030', '649', 250, 'CRA 0030: siempre dentro de la base'),
  ('estancia',               'Gastos de estancia justificados',       'no_salarial', 'no', 'no', 'no', false, false, false, 'nada', null, '0042', '629', 260, 'RIRPF art. 9.A.3.a (importe justificado); LGSS art. 147.2; CRA 0042'),
  ('locomocion_justificada', 'Transporte público justificado',        'no_salarial', 'no', 'no', 'no', false, false, false, 'nada', null, '0049', '629', 270, 'RIRPF art. 9.A.2.a (con factura); LGSS art. 147.2; CRA 0049: siempre fuera'),
  ('formacion',              'Gastos de formación para el puesto',    'no_salarial', 'no', 'no', 'no', false, false, false, 'nada', null, '0035', '649', 280, 'LIRPF art. 42.2.a; LGSS art. 147.2; CRA 0035: siempre fuera'),
  -- Bajas médicas
  ('it_empresa',             'Baja médica a cargo de la empresa',     'prestacion', 'no', 'no', 'si', false, false, false, 'nada', null, null, '640', 300, 'LGSS arts. 147.2 y 173.1. Los días de baja cotizan por su base reguladora, no por lo que se paga'),
  ('it_prestacion',          'Prestación por baja médica',            'prestacion', 'no', 'no', 'si', false, false, false, 'nada', null, null, '471', 310, 'LGSS art. 147.2. La paga la empresa y la descuenta de los seguros sociales'),
  ('mejora_it',              'Complemento de baja médica',            'prestacion', 'no', 'no', 'si', false, false, false, 'nada', null, '0055', '640', 320, 'LGSS art. 147.2; CRA 0055: siempre fuera'),
  ('mejora_prestaciones',    'Mejora de otras prestaciones',          'prestacion', 'si', 'si', 'si', false, false, false, 'nada', null, '0056', '649', 330, 'CRA 0056: siempre dentro'),
  -- Descuentos: ni cotizan ni tributan, salen del líquido
  ('anticipo',               'Anticipo',                              'deduccion', 'no', 'no', 'no', false, false, false, 'nada', null, null, '460', 900, 'PGC, cuenta 460'),
  ('embargo',                'Embargo de salario',                    'deduccion', 'no', 'no', 'no', false, false, false, 'nada', null, null, null, 910, 'Lo que manda el juzgado o la administración'),
  ('prestamo_empresa',       'Devolución de un préstamo de la empresa', 'deduccion', 'no', 'no', 'no', false, false, false, 'nada', null, null, '544', 920, 'PGC, cuenta 544'),
  ('cuota_sindical',         'Cuota sindical',                        'deduccion', 'no', 'no', 'no', false, false, false, 'nada', null, null, null, 930, 'Descuento pedido por el trabajador'),
  ('otro_descuento',         'Otro descuento',                        'deduccion', 'no', 'no', 'no', false, false, false, 'nada', null, null, null, 990, 'Sale del líquido')
on conflict (codigo, desde) do nothing;
insert into public.lab_concepto_base (codigo, nombre, clase, cotiza_cc, cotiza_at, tributa, exento_clave, exento_ambito, exento_por, formula, cra, cuenta, orden, norma, nota, por_revisar)
values
  ('ropa_trabajo',           'Ropa de trabajo',                       'no_salarial', 'si', 'si', 'si', null, null, null, null, '0029', '649', 230, 'CRA 0029: admite dentro y fuera', 'Pagada en dinero cotiza. Si la empresa entrega la prenda, puede quedar fuera.', false),
  ('dieta_pernocta',         'Dieta durmiendo fuera, España',         'no_salarial', 'exceso', 'exceso', 'exceso', 'exento_dieta', '{"pais": "espana", "pernocta": true}',      'dia', 'unidades * precio', '0043', '629', 261, 'RIRPF art. 9.A.3.a; LGSS art. 147.2; CRA 0043', null, false),
  ('dieta_pernocta_fuera',   'Dieta durmiendo fuera, extranjero',     'no_salarial', 'exceso', 'exceso', 'exceso', 'exento_dieta', '{"pais": "extranjero", "pernocta": true}',  'dia', 'unidades * precio', '0044', '629', 262, 'RIRPF art. 9.A.3.a; LGSS art. 147.2; CRA 0044', null, false),
  ('dieta',                  'Dieta sin dormir fuera, España',        'no_salarial', 'exceso', 'exceso', 'exceso', 'exento_dieta', '{"pais": "espana", "pernocta": false}',     'dia', 'unidades * precio', '0045', '629', 263, 'RIRPF art. 9.A.3.a; LGSS art. 147.2; CRA 0045', null, false),
  ('dieta_fuera',            'Dieta sin dormir fuera, extranjero',    'no_salarial', 'exceso', 'exceso', 'exceso', 'exento_dieta', '{"pais": "extranjero", "pernocta": false}', 'dia', 'unidades * precio', '0046', '629', 264, 'RIRPF art. 9.A.3.a; LGSS art. 147.2; CRA 0046', null, false),
  ('kilometraje',            'Kilometraje con coche propio',          'no_salarial', 'exceso', 'exceso', 'exceso', 'exento_kilometro', '{}', 'unidad', 'unidades * precio', '0050', '629', 271, 'RIRPF art. 9.A.2.b y Orden HFP/792/2023; LGSS art. 147.2; CRA 0050', null, false),
  ('teletrabajo',            'Gastos de teletrabajo',                 'no_salarial', 'no', 'no', 'si', null, null, null, null, '0062', '640', 281, 'CRA 0062: siempre fuera de la base', 'En el IRPF depende: un importe fijo tributa; la devolución de un gasto justificado, no. Falta leer el criterio de Hacienda.', true),
  ('indemnizacion_despido',  'Indemnización por despido',             'indemnizacion', 'exceso', 'exceso', 'exceso', 'exento_indemnizacion', '{}', 'indemnizacion_legal', null, '0054', '641', 400, 'LIRPF art. 7.e; LGSS art. 147.2; CRA 0054', 'Lo que pasa de la cuantía legal se reparte para cotizar entre los doce meses anteriores. Falta leerlo en la norma.', true),
  ('indemnizacion_pactada',  'Indemnización por encima de la legal',  'indemnizacion', 'si', 'si', 'si', null, null, null, null, '0054', '641', 410, 'LIRPF art. 7.e (lo pactado no está exento); LGSS art. 147.2; CRA 0054', 'Se reparte para cotizar entre los doce meses anteriores. Falta leerlo en la norma.', true),
  ('indemnizacion_preaviso', 'Falta de preaviso',                     'indemnizacion', 'si', 'si', 'si', null, null, null, null, '0054', '641', 420, 'CRA 0054: la falta de preaviso va siempre dentro', null, false),
  ('indemnizacion_temporal', 'Indemnización por fin de contrato temporal', 'indemnizacion', 'exceso', 'exceso', 'si', 'exento_indemnizacion', '{}', 'indemnizacion_legal', null, '0054', '641', 430, 'Tributa: consulta V3581-13 de Hacienda; LGSS art. 147.2; CRA 0054', 'Que no cotice hasta la cuantía legal viene de una guía, no de la norma.', true),
  ('indemnizacion_traslado', 'Indemnización por traslado',            'indemnizacion', 'exceso', 'exceso', 'exceso', 'exento_indemnizacion', '{}', 'indemnizacion_legal', null, '0052', '641', 440, 'LGSS art. 147.2; RIRPF art. 9.B.2; CRA 0052', 'En el IRPF solo está exento el viaje y la mudanza.', true),
  ('indemnizacion_suspension', 'Indemnización por suspensión',        'indemnizacion', 'exceso', 'exceso', 'si', 'exento_indemnizacion', '{}', 'indemnizacion_legal', null, '0053', '641', 450, 'LGSS art. 147.2; CRA 0053', null, true),
  ('indemnizacion_fallecimiento', 'Indemnización por fallecimiento',  'indemnizacion', 'exceso', 'exceso', 'si', 'exento_indemnizacion', '{}', 'indemnizacion_legal', null, '0051', '641', 460, 'LGSS art. 147.2; CRA 0051', 'La cobran los herederos: puede no llevar retención.', true),
  -- En especie: se suman para cotizar y retener, y no se pagan en dinero
  ('especie',                'Salario en especie',                    'especie', 'si', 'si', 'si', null, null, null, null, '0013', '640', 500, 'LGSS art. 147.1; LIRPF art. 42; CRA 0013', null, false),
  ('manutencion_especie',    'Manutención en especie',                'especie', 'si', 'si', 'si', null, null, null, null, '0022', '640', 510, 'LGSS art. 147.1; LIRPF art. 42; CRA 0022: siempre dentro', null, false),
  ('vale_comida',            'Vale o tarjeta de comida',              'especie', 'si', 'si', 'exceso', 'exento_comida', '{}', 'dia', 'unidades * precio', '0022', '649', 520, 'LIRPF art. 42.3.a y RIRPF art. 45; CRA 0022: siempre dentro', null, false),
  ('vivienda',               'Vivienda',                              'especie', 'si', 'si', 'si', null, null, null, null, '0016', '640', 530, 'LGSS art. 147.1; LIRPF art. 43; CRA 0014 a 0016', 'Su valor y su código dependen de si es de la empresa y de si tiene valor catastral.', true),
  ('vehiculo',               'Vehículo',                              'especie', 'si', 'si', 'si', null, null, null, null, '0018', '640', 540, 'LGSS art. 147.1; LIRPF art. 43; CRA 0017 a 0020', 'Su valor y su código dependen de si es de la empresa y de si se entrega.', true),
  ('prestamo_interes',       'Préstamo con interés bajo',             'especie', 'si', 'si', 'si', null, null, null, null, '0021', '640', 550, 'LGSS art. 147.1; LIRPF art. 43; CRA 0021', null, false),
  ('seguro_medico',          'Seguro médico',                         'especie', 'si', 'si', 'exceso', 'exento_seguro_medico', '{}', 'persona_anio', null, '0039', '649', 560, 'LIRPF art. 42.3.c y RIRPF art. 46; CRA 0039: siempre dentro', 'El límite es por cada persona asegurada.', false),
  ('seguro_accidentes',      'Seguro de accidentes laborales',        'especie', 'si', 'si', 'no', null, null, null, null, '0038', '649', 570, 'LIRPF art. 42.2.b; CRA 0038: siempre dentro', null, false),
  ('guarderia',              'Guardería o cheque guardería',          'especie', 'si', 'si', 'no', null, null, null, null, '0025', '649', 580, 'LIRPF art. 42.3.b; CRA 0025: siempre dentro', null, false),
  ('plan_pensiones',         'Aportación de la empresa al plan de pensiones', 'especie', 'si', 'si', 'no', null, null, null, null, '0033', '643', 590, 'CRA 0033: siempre dentro', 'Es renta del trabajador, pero sin retención. Lo mira el paso del IRPF.', true)
on conflict (codigo, desde) do nothing;
update public.lab_concepto_base b set hora_extra = v.hora_extra, liquidacion = v.liquidacion
  from (values ('horas_extra', 'resto', 'mes'), ('horas_extra_mayor', 'fuerza_mayor', 'mes'), ('vacaciones_pendientes', null, 'vacaciones'), ('atrasos', null, 'atrasos'),
               ('atrasos_convenio', null, 'atrasos'), ('atrasos_anteriores', null, 'atrasos'), ('salarios_tramitacion', null, 'tramitacion'),
               ('indemnizacion_despido', null, 'doce_anteriores'), ('indemnizacion_pactada', null, 'doce_anteriores'), ('indemnizacion_temporal', null, 'doce_anteriores'),
               ('indemnizacion_traslado', null, 'doce_anteriores'), ('indemnizacion_suspension', null, 'doce_anteriores')) v(codigo, hora_extra, liquidacion)
 where b.codigo = v.codigo and b.desde = '2023-01-01' and (b.hora_extra, b.liquidacion) is distinct from (v.hora_extra, v.liquidacion);

-- ═════════════════════════ 4 · Comprobar una fórmula ═════════════════════════
-- Nulo si está bien escrita; si no, por qué. No calcula: cambia cada número y cada dato por una marca y va plegando operaciones hasta quedarse con una sola.
-- La gramática es la de formulas.ts: + - * / ( ), min, max, redondear, entero, si(a comparado con b; sí; no), si_hay([concepto]; si no), [concepto], datos con nombre, 5 % y coma decimal.
create or replace function public._lab_formula_error(p_formula text) returns text
language plpgsql immutable set search_path = public as $$
declare s text := p_formula; antes text; v_mal text;
begin
  if s is null then return null; end if;
  if btrim(s, ' ') = '' then return 'La fórmula está vacía.'; end if;
  if length(s) > 500 then return 'La fórmula pasa de 500 caracteres.'; end if;
  if s !~ '^[]A-Za-z0-9_[()+*/;,<>=% -]*$' then return 'La fórmula tiene algún signo que no se admite.'; end if;
  s := regexp_replace(s, '\msi_hay *\( *\[[A-Za-z0-9_]{1,30}\] *;', '§(', 'gi');
  s := regexp_replace(s, '\[[A-Za-z0-9_]{1,30}\]', '¤', 'g');
  if s ~ '[0-9]{13}' then return 'Hay un número demasiado largo.'; end if;
  s := lower(s);
  s := regexp_replace(s, '[0-9]+(,[0-9]+)?( *%)?', '¤', 'g');
  v_mal := (select m[1] from regexp_matches(s, '([a-z_]+)', 'g') m
             where m[1] not in ('importe', 'unidades', 'precio', 'dias', 'dias_mes', 'horas', 'horas_mes', 'coeficiente', 'antiguedad', 'min', 'max', 'redondear', 'entero', 'si', 'si_hay') limit 1);
  if v_mal is not null then return 'No se conoce «' || v_mal || '». Los conceptos van entre corchetes.'; end if;
  s := regexp_replace(s, '\m(importe|unidades|precio|dias_mes|dias|horas_mes|horas|coeficiente|antiguedad)\M', '¤', 'g');
  s := regexp_replace(s, '\m(min|max)\M', 'M', 'g');
  s := regexp_replace(s, '\m(redondear|entero)\M', 'R', 'g');
  s := regexp_replace(s, '\msi\M', 'S', 'g');
  s := regexp_replace(s, '<=|>=|<>|<|>|=', '≈', 'g');
  s := replace(s, ' ', '');
  loop
    antes := s;
    s := regexp_replace(s, '¤[-+*/]¤', '¤', 'g');
    s := regexp_replace(s, '(^|[(;≈])-¤', '\1¤', 'g');
    s := regexp_replace(s, 'M\(¤(;¤)+\)', '¤', 'g');
    s := regexp_replace(s, '[R§]\(¤\)', '¤', 'g');
    s := regexp_replace(s, 'S\(¤≈¤;¤;¤\)', '¤', 'g');
    s := regexp_replace(s, '(^|[^MRS§])\(¤\)', '\1¤', 'g');
    exit when s = antes;
  end loop;
  return case when s = '¤' then null else 'La fórmula no está bien escrita: falta o sobra algo.' end;
end $$;

-- ═════════════════════════ 5 · Los conceptos de un día, con lo heredado puesto ═════════════════════════
create or replace function public._lab_concepto_resolver(p_account uuid, p_fecha date) returns table (
  codigo text, propio boolean, padre text, padre_base boolean, desde date, nombre text, clase text, cotiza_cc text, cotiza_at text, tributa text,
  exento_clave text, exento_ambito jsonb, exento_por text, hora_extra text, liquidacion text, en_extra boolean, en_vacaciones boolean, en_it boolean,
  proporcional text, formula text, cra text, cuenta text, orden int, norma text, nota text, por_revisar boolean, cambios jsonb)
language sql stable set search_path = public as $$
  with recursive b as (
    select distinct on (x.codigo) x.* from public.lab_concepto_base x where x.desde <= p_fecha order by x.codigo, x.desde desc
  ), v as (
    select distinct on (x.codigo) x.* from public.lab_concepto_version x where x.account_id = p_account and x.desde <= p_fecha order by x.codigo, x.desde desc
  ), sube as (
    select v.codigo as raiz, v.padre, v.padre_base, v.cambios as puesto, array[v.codigo] as camino, v.por_revisar as dudoso from v where v.activo
    union all
    select s.raiz, p.padre, p.padre_base, p.cambios || s.puesto, s.camino || p.codigo, s.dudoso or p.por_revisar
      from sube s join v p on not s.padre_base and p.codigo = s.padre and p.activo where p.codigo <> all (s.camino)
  ), entero as (
    select v.codigo, true as propio, v.padre, v.padre_base, v.desde, v.nota, s.dudoso as por_revisar, v.cambios,
           to_jsonb(b) || s.puesto || jsonb_build_object('nombre', coalesce(v.cambios ->> 'nombre', k.nombre, s.puesto ->> 'nombre', b.nombre)) as todo
      from sube s
      join b on s.padre_base and b.codigo = s.padre and b.activo
      join v on v.codigo = s.raiz
      join public.lab_concepto k on k.account_id = p_account and k.codigo = v.codigo
    union all
    select b.codigo, false, null, null, b.desde, b.nota, b.por_revisar, '{}'::jsonb, to_jsonb(b)
      from b where b.activo and not exists (select 1 from v where v.codigo = b.codigo)
  )
  select e.codigo, e.propio, e.padre, e.padre_base, e.desde, e.todo ->> 'nombre', e.todo ->> 'clase', e.todo ->> 'cotiza_cc', e.todo ->> 'cotiza_at', e.todo ->> 'tributa',
         e.todo ->> 'exento_clave', nullif(e.todo -> 'exento_ambito', 'null'::jsonb), e.todo ->> 'exento_por', e.todo ->> 'hora_extra', e.todo ->> 'liquidacion',
         (e.todo ->> 'en_extra')::boolean, (e.todo ->> 'en_vacaciones')::boolean, (e.todo ->> 'en_it')::boolean, e.todo ->> 'proporcional', e.todo ->> 'formula',
         e.todo ->> 'cra', e.todo ->> 'cuenta', (e.todo ->> 'orden')::int, e.todo ->> 'norma', e.nota, e.por_revisar, e.cambios
    from entero e order by (e.todo ->> 'orden')::int, e.codigo
$$;

create or replace function public._lab_formula_usa_dias(p_formula text) returns boolean language sql immutable set search_path = public as $$
  select coalesce(lower(regexp_replace(p_formula, '\[[A-Za-z0-9_]{1,30}\]', '', 'g')) ~ '\m(dias|horas)\M', false)
$$;

-- Lo que está mal en los conceptos de un día. Vacío es que todos se pueden calcular.
-- Sin jit: el plan parece caro y compilarlo cuesta un segundo por día comprobado; sin él, milésimas.
create or replace function public._lab_concepto_problemas(p_account uuid, p_fecha date) returns table (codigo text, campo text, mensaje text)
language sql stable set search_path = public set jit = off as $$
  with recursive c as materialized (select * from public._lab_concepto_resolver(p_account, p_fecha)),
  usa as materialized (select distinct c.codigo, m[1] as otro from c, regexp_matches(c.formula, '\[([A-Za-z0-9_]{1,30})\]', 'g') m),
  llega as (select u.codigo, u.otro from usa u union select l.codigo, u.otro from llega l join usa u on u.codigo = l.otro)
  select x.codigo, 'padre', 'El concepto del que nace «' || x.codigo || '» no existe, está quitado o nace de él mismo.'
    from (select distinct on (v.codigo) v.codigo, v.activo from public.lab_concepto_version v where v.account_id = p_account and v.desde <= p_fecha order by v.codigo, v.desde desc) x
   where x.activo and not exists (select 1 from c where c.codigo = x.codigo)
  union all select c.codigo, 'clase', 'La clase no es ninguna de las que hay.' from c
   where coalesce(c.clase, '') not in ('salarial', 'no_salarial', 'prestacion', 'indemnizacion', 'especie', 'deduccion')
  union all select c.codigo, 'cotiza_cc', 'Falta decir si cotiza.' from c
   where coalesce(c.cotiza_cc, '') not in ('si', 'no', 'exceso', 'prorrata') or coalesce(c.cotiza_at, '') not in ('si', 'no', 'exceso', 'prorrata')
  union all select c.codigo, 'tributa', 'Falta decir si tributa.' from c where coalesce(c.tributa, '') not in ('si', 'no', 'exceso', 'atrasos')
  union all select c.codigo, 'proporcional', 'Se reparte por días, por horas o no se reparte.' from c where coalesce(c.proporcional, '') not in ('dias', 'horas', 'nada')
  union all select c.codigo, 'liquidacion', 'La liquidación no es ninguna de las que hay.' from c where coalesce(c.liquidacion, '') not in ('mes', 'tramitacion', 'atrasos', 'vacaciones', 'doce_anteriores')
  union all select c.codigo, 'en_extra', 'Falta decir si cuenta para las pagas extra, las vacaciones y las bajas.' from c where c.en_extra is null or c.en_vacaciones is null or c.en_it is null
  union all select c.codigo, 'orden', 'Falta el orden en el recibo.' from c where c.orden is null
  union all select c.codigo, 'nombre', 'Falta el nombre.' from c where btrim(coalesce(c.nombre, '')) = ''
  union all select c.codigo, 'cra', 'El código de la Seguridad Social son cuatro cifras.' from c where c.cra !~ '^[0-9]{4}$'
  union all select c.codigo, 'cuenta', 'La cuenta son de 3 a 12 cifras.' from c where c.cuenta !~ '^[0-9]{3,12}$'
  union all select c.codigo, 'hora_extra', 'Una hora extra cotiza por accidentes y no por contingencias comunes.' from c
   where c.hora_extra is not null and (c.hora_extra not in ('resto', 'fuerza_mayor') or c.cotiza_cc <> 'no' or c.cotiza_at <> 'si')
  union all select c.codigo, 'cotiza_at', 'Comunes y accidentes cotizan igual, salvo en las horas extra, que además dicen si son de fuerza mayor.' from c where c.hora_extra is null and c.cotiza_cc <> c.cotiza_at
  union all select c.codigo, 'tributa', 'Un descuento ni cotiza ni tributa.' from c
   where c.clase = 'deduccion' and (c.cotiza_cc <> 'no' or c.cotiza_at <> 'no' or c.tributa <> 'no')
  union all select c.codigo, 'exento_clave', 'Si solo cuenta el exceso, falta el límite exento, o no es de lo que dice.' from c
   where 'exceso' in (c.cotiza_cc, c.cotiza_at, c.tributa)
     and (not exists (select 1 from (values ('exento_dieta', 'dia'), ('exento_comida', 'dia'), ('exento_kilometro', 'unidad'), ('exento_seguro_medico', 'persona_anio'),
                                            ('exento_indemnizacion', 'indemnizacion_legal')) k(clave, por) where k.clave = c.exento_clave and k.por = c.exento_por)
          or public._lab_regla_valor(c.exento_clave, coalesce(c.exento_ambito, '{}'), p_fecha) is null)
  union all select c.codigo, 'formula', public._lab_formula_error(c.formula) from c where public._lab_formula_error(c.formula) is not null
  union all select u.codigo, 'formula', 'La fórmula nombra «' || u.otro || '», que no existe ese día.' from usa u where not exists (select 1 from c where c.codigo = u.otro)
  union all select l.codigo, 'formula', case when exists (select 1 from usa u where u.codigo = l.codigo and u.otro = l.codigo) then 'La fórmula se nombra a sí misma.'
                                             else 'La fórmula da la vuelta: acaba necesitándose a sí misma.' end from llega l where l.codigo = l.otro
  union all select c.codigo, 'proporcional', 'La fórmula ya cuenta los días o las horas' || case when public._lab_formula_usa_dias(c.formula) then '' else ', en un concepto que nombra,' end
      || ' y además se reparte: se restaría dos veces. Pon «no se reparte».' from c
   where c.proporcional <> 'nada'
     and (public._lab_formula_usa_dias(c.formula) or exists (select 1 from llega l join c o on o.codigo = l.otro where l.codigo = c.codigo and public._lab_formula_usa_dias(o.formula)))
$$;

-- ═════════════════════════ 6 · Leer y guardar ═════════════════════════
-- Un concepto vale para todas las empresas del despacho: verlo pide Laboral; cambiarlo, además, no estar limitado a unas empresas.
create or replace function public._lab_concepto_puede(p_account uuid, p_nivel int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.current_user_is_admin_of(p_account) and public._acc_libre())
      or (p_nivel <= 1 and public._acc_libre() and public.current_user_ve_laboral(p_account))
      or (public._lab_en_cuenta(p_account, p_nivel)
          and (p_nivel <= 1 or exists (select 1 from public.conta_acceso a where a.account_id = p_account and a.user_id = auth.uid() and a.todas_empresas))), false)
$$;

create or replace function public.lab_concepto_en(p_fecha date) returns table (
  codigo text, propio boolean, padre text, padre_base boolean, desde date, nombre text, clase text, cotiza_cc text, cotiza_at text, tributa text,
  exento_clave text, exento_ambito jsonb, exento_por text, hora_extra text, liquidacion text, en_extra boolean, en_vacaciones boolean, en_it boolean,
  proporcional text, formula text, cra text, cuenta text, orden int, norma text, nota text, por_revisar boolean, cambios jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa();
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 1) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  return query select * from public._lab_concepto_resolver(v_acc, p_fecha);
end $$;
comment on function public.lab_concepto_en(date) is 'NOM1b (27/12/2026). Los conceptos de la cuenta abierta que rigen ese día, con lo heredado ya puesto; los de base que nadie ha sustituido, también.';

-- p_datos: {codigo, desde (AAAA-MM-DD), padre, padre_base (true si nace de uno de base), nombre, cambios:{…}, nota, activo (false lo quita desde ese día), motivo}
-- confirma_pasado: true si el cambio alcanza meses ya pasados de un concepto revisado. quitar: true, con codigo y desde, quita un cambio que aún no ha empezado.
-- Es la versión entera, no un parche: lo que no viene en «cambios», se hereda. Guardar es darlo por revisado.
-- Devuelve {ok:true, id, codigo, desde, nuevo, cambia_pasado} o {ok:false, faltan:[{codigo, campo, mensaje}]}, sin guardar nada. Con ok:false y cambia_pasado:true, solo falta confirmarlo.
create or replace function public.lab_concepto_guardar(p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public._cuenta_activa();
  d jsonb := coalesce(p_datos, '{}'::jsonb);
  c jsonb; v_cod text; v_desde date; v_padre text; v_base boolean; v_activo boolean; v_nombre text; v_ultima date;
  v_faltan jsonb := '[]'; v_antes jsonb; v_fecha date; v_id uuid; v_nuevo boolean; v_mal text; v_problemas_antes jsonb := '{}'; v_problemas jsonb;
  v_quitar boolean; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_pasado boolean;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023'; end if;
  c := coalesce(nullif(d -> 'cambios', 'null'::jsonb), '{}'::jsonb);
  if jsonb_typeof(c) <> 'object' then raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023'; end if;
  v_cod := btrim(coalesce(d ->> 'codigo', '')); v_padre := btrim(coalesce(d ->> 'padre', '')); v_nombre := nullif(btrim(coalesce(d ->> 'nombre', '')), '');
  v_base := coalesce(d -> 'padre_base', 'false'::jsonb) = 'true'::jsonb; v_activo := coalesce(d -> 'activo', 'true'::jsonb) <> 'false'::jsonb;
  v_desde := public._lab_fecha_iso(d ->> 'desde'); v_quitar := coalesce(d -> 'quitar' = 'true'::jsonb, false);

  if v_cod !~ '^[A-Za-z0-9_]{1,30}$' then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'codigo', 'mensaje', 'El código lleva solo letras sin acento, números y guion bajo, hasta 30.'); end if;
  if v_desde is null then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'desde', 'mensaje', 'Falta desde qué día vale.');
  elsif v_desde > v_hoy + 730 then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'desde', 'mensaje', 'Esa fecha es de aquí a más de dos años.');
  elsif v_desde < date '2023-01-01' then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'desde', 'mensaje', 'Antes de 2023 no hay reglas de cotización.'); end if;
  if v_padre = '' and not v_quitar then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'padre', 'mensaje', 'Falta de qué concepto nace.'); end if;
  if v_padre = v_cod and v_cod <> '' and not v_base then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'padre', 'mensaje', 'Un concepto no puede nacer de él mismo.'); end if;
  v_mal := (select string_agg(k, ', ' order by k) from jsonb_object_keys(c) k where k not in ('clase', 'cotiza_cc', 'cotiza_at', 'tributa', 'exento_clave', 'exento_ambito',
    'exento_por', 'hora_extra', 'liquidacion', 'en_extra', 'en_vacaciones', 'en_it', 'proporcional', 'formula', 'cra', 'cuenta', 'orden'));
  if v_mal is not null then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'cambios', 'mensaje', 'No se conoce: ' || v_mal || '.'); end if;
  v_mal := (select string_agg(e.key, ', ' order by e.key) from jsonb_each(c) e
             where (e.key in ('en_extra', 'en_vacaciones', 'en_it') and jsonb_typeof(e.value) <> 'boolean')
                or (e.key = 'orden' and (jsonb_typeof(e.value) <> 'number' or e.value::text !~ '^[0-9]{1,5}$'))
                or (e.key = 'exento_ambito' and jsonb_typeof(e.value) not in ('object', 'null'))
                or (e.key not in ('en_extra', 'en_vacaciones', 'en_it', 'orden', 'exento_ambito') and jsonb_typeof(e.value) not in ('string', 'null')));
  if v_mal is not null then v_faltan := v_faltan || jsonb_build_object('codigo', v_cod, 'campo', 'cambios', 'mensaje', 'Mal escrito: ' || v_mal || '.'); end if;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;

  -- De uno en uno por despacho: dos cambios a la vez podrían cerrar un ciclo entre los dos.
  perform pg_advisory_xact_lock(hashtextextended('lab_concepto:' || v_acc::text, 0));
  v_ultima := (select max(v.desde) from public.lab_concepto_version v where v.account_id = v_acc and v.codigo = v_cod);
  if v_quitar and (v_ultima is distinct from v_desde or v_desde <= v_hoy) then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('codigo', v_cod, 'campo', 'desde', 'mensaje', 'Solo se quita el último cambio, y si aún no ha empezado.')));
  elsif v_desde < v_ultima then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('codigo', v_cod, 'campo', 'desde',
      'mensaje', 'Ya hay un cambio posterior, del ' || to_char(v_ultima, 'DD/MM/YYYY') || '. El nuevo tiene que empezar ese día o después' || case when v_ultima > v_hoy then ', o quita antes ese' else '' end || '.')));
  end if;
  -- Un código que solo está en la base se apunta en el catálogo del despacho; lo que ya había allí (traído de Cegid) no se toca.
  v_antes := (select to_jsonb(v) from public.lab_concepto_version v where v.account_id = v_acc and v.codigo = v_cod order by v.desde desc limit 1);
  v_nuevo := v_antes is null;
  -- Cambiar meses pasados de algo que ya se daba por bueno, solo a sabiendas. Una propuesta sin revisar se corrige sin más.
  v_pasado := v_desde < date_trunc('month', v_hoy)::date
    and case when v_nuevo then exists (select 1 from public.lab_concepto_base b where b.codigo = v_cod) else not (v_antes ->> 'por_revisar')::boolean end;
  if v_pasado and d -> 'confirma_pasado' is distinct from 'true'::jsonb then
    return jsonb_build_object('ok', false, 'cambia_pasado', true, 'faltan', jsonb_build_array(jsonb_build_object('codigo', v_cod, 'campo', 'confirma_pasado',
      'mensaje', 'Esto cambia el concepto también en meses pasados, desde el ' || to_char(v_desde, 'DD/MM/YYYY') || '.')));
  end if;
  -- El nombre va en la versión: si no, el de ahora cambiaría también los recibos de antes.
  if not v_quitar and v_nombre is null then
    v_nombre := coalesce(v_antes -> 'cambios' ->> 'nombre', (select k.nombre from public.lab_concepto k where k.account_id = v_acc and k.codigo = v_cod),
                         case when v_base then (select b.nombre from public.lab_concepto_base b where b.codigo = v_padre and b.desde <= v_desde order by b.desde desc limit 1) end, v_cod);
  end if;
  c := c || jsonb_build_object('nombre', v_nombre);

  -- Lo que ya estuviera mal en otros conceptos no impide guardar este.
  for v_fecha in select f from (select v_desde as f union select v.desde from public.lab_concepto_version v where v.account_id = v_acc and v.desde > v_desde
                                union select b.desde from public.lab_concepto_base b where b.desde > v_desde
                                union select l.f from public.lab_regla r, lateral (values (r.desde), (r.hasta + 1)) l(f) where r.clave like 'exento\_%' and l.f > v_desde) x order by f loop
    v_problemas_antes := v_problemas_antes || jsonb_build_object(v_fecha::text, (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from public._lab_concepto_problemas(v_acc, v_fecha) p));
  end loop;
  begin
    if v_quitar then
      delete from public.lab_concepto_version v where v.account_id = v_acc and v.codigo = v_cod and v.desde = v_desde returning v.id into v_id;
    else
      insert into public.lab_concepto (account_id, codigo, nombre) values (v_acc, v_cod, v_nombre) on conflict (account_id, codigo) do nothing;
      insert into public.lab_concepto_version (account_id, codigo, desde, activo, padre, padre_base, cambios, nota, por_revisar, guardado_por)
      values (v_acc, v_cod, v_desde, v_activo, v_padre, v_base, c, nullif(btrim(coalesce(d ->> 'nota', '')), ''), false, auth.uid())
      on conflict (account_id, codigo, desde) do update
         set activo = excluded.activo, padre = excluded.padre, padre_base = excluded.padre_base, cambios = excluded.cambios, nota = excluded.nota,
             por_revisar = false, guardado_por = excluded.guardado_por, guardado_at = now()
      returning id into v_id;
    end if;
    v_problemas := (select coalesce(jsonb_agg(distinct x.p), '[]') from (
        select q.p from jsonb_each(v_problemas_antes) f, lateral (select to_jsonb(p) as p from public._lab_concepto_problemas(v_acc, f.key::date) p) q
         where q.p ->> 'codigo' = v_cod or not f.value @> jsonb_build_array(q.p)) x);
    if v_problemas <> '[]' then raise exception 'CONCEPTO_MAL' using errcode = 'P0001'; end if;
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'CONCEPTO_MAL' then raise; end if;
    return jsonb_build_object('ok', false, 'faltan', v_problemas);
  end;

  insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (v_acc, 'lab_concepto_version', v_id, v_cod, v_antes, (select to_jsonb(v) from public.lab_concepto_version v where v.id = v_id), v_desde,
          coalesce(nullif(btrim(coalesce(d ->> 'motivo', '')), ''), case when v_quitar then 'Cambio previsto, quitado' when not v_activo then 'Concepto quitado' when v_nuevo then 'Concepto nuevo' else 'Concepto cambiado' end), auth.uid());
  return jsonb_build_object('ok', true, 'id', v_id, 'codigo', v_cod, 'desde', v_desde, 'nuevo', v_nuevo, 'cambia_pasado', v_pasado);
end $$;
comment on function public.lab_concepto_guardar(jsonb) is 'NOM1b (27/12/2026). Guarda un concepto de nómina del despacho desde una fecha. Comprueba la fórmula, los ciclos y lo que falte en ese día y en los siguientes; si algo queda mal, no guarda y lo dice.';

-- ═════════════════════════ 7 · Los que vienen de Cegid: de qué concepto de base nacen ═════════════════════════
-- Manda la descripción oficial que Cegid pone detrás de su número («0024. PLUSES DE TRANSPORTE…»); el nombre solo afina. Lo dudoso, por revisar y con su porqué.
create or replace function public._lab_concepto_propuesta(p_nombre text, p_tipo text, p_codigo_red text, out base text, out revisar text, out activo boolean)
language plpgsql stable set search_path = public as $$
declare
  n text := coalesce(public._lab_norm(p_nombre), '');
  r text := coalesce(public._lab_norm(regexp_replace(coalesce(p_codigo_red, ''), '^\s*[0-9]+\s*\.', '')), '');
begin
  activo := true;
  if public._lab_norm(p_tipo) like '%deduccion%' then
    base := 'otro_descuento';
    if n ~ 'conting|cotizac|irpf|desempleo|formacion' then activo := false; revisar := 'Es una cuota o una retención: la calcula Sumied, no es un concepto.';
    elsif n ~ 'anticipo' then base := 'anticipo'; elsif n ~ 'embargo' then base := 'embargo'; elsif n ~ 'sindic' then base := 'cuota_sindical';
    else revisar := 'No se sabe qué descuento es.'; end if;
    return;
  end if;
  -- Con descripción oficial propia
  if r ~ '^prorrateo pagas' or n ~ '^(p p|prorrat\w*|parte proporcional)( de)?( las?)? (extras?|pagas?)\M' then base := 'prorrata_pagas';
  elsif r ~ 'salarios de tramitacion' then base := 'salarios_tramitacion';
  elsif r ~ '^horas extraordinarias estructurales' then
    base := case when n ~ 'fuerza mayor' then 'horas_extra_mayor' else 'horas_extra' end;
    if base = 'horas_extra' then revisar := 'Cegid junta aquí las de fuerza mayor y las demás, que cotizan distinto.'; end if;
  elsif r ~ '^horas extraordinarias' then base := 'horas_extra';
  elsif r ~ '^horas complementarias' then base := 'horas_complementarias';
  elsif r ~ '^vacaciones retribuidas no' then base := 'vacaciones_pendientes';
  elsif r ~ '^quebranto' then base := 'quebranto_moneda';
  elsif r ~ '^desgaste' then base := 'desgaste_herramientas';
  elsif r ~ 'ropa de trabajo' then base := 'ropa_trabajo';
  elsif r ~ '^pluses de transporte' then base := 'plus_transporte';
  elsif r ~ 'matrimonio' then base := 'matrimonio';
  elsif r ~ '^gastos estudios' then base := 'formacion';
  elsif r ~ 'teletrabajo' then base := 'teletrabajo'; revisar := 'En el IRPF depende de si es un importe fijo o la devolución de un gasto justificado.';
  elsif r ~ '^gastos manutencion pernocta espana' then base := 'dieta_pernocta';
    if n ~ 'portugal|internacional' then revisar := 'Fuera de España, el límite es otro.'; end if;
  elsif r ~ '^gastos manutencion pernocta extranjero' then base := 'dieta_pernocta_fuera';
  elsif r ~ '^gastos manutencion sin pernocta' then
    base := case when r ~ 'extranjero' then 'dieta_fuera' else 'dieta' end;
    if n !~ 'dieta' then revisar := 'Solo es una dieta si es por trabajar en otro municipio.';
    elsif n ~ 'dormir|completa|internacional|desplaz' then revisar := 'Cegid lo tiene como dieta sin dormir fuera. Si se duerme fuera, el límite es otro.'; end if;
  elsif r ~ '^gastos (de )?locomocion' then
    if n ~ 'kilometr|sin justific' or r ~ 'sin justific' then
      base := 'kilometraje';
      if r ~ 'transporte publico' then revisar := 'Cegid lo tiene como transporte público, que no tiene límite. Con coche propio sí lo tiene.'; end if;
    else base := 'locomocion_justificada'; end if;
  elsif r ~ '^mejoras prestacion seguridad social incapacidad temporal' then base := 'mejora_it';
  elsif r ~ '^mejoras prestacion' then
    base := case when n ~ 'pension' then 'plan_pensiones' else 'mejora_prestaciones' end; revisar := 'Falta ver qué mejora la empresa.';
  elsif r ~ '^indemnizaciones por despido' then
    -- Cegid tiene dos: la exenta y la que cotiza y tributa entera.
    if btrim(coalesce(p_nombre, '')) ~* '^indemnizaci[oó]n *: *despido$' then base := 'indemnizacion_pactada'; revisar := 'Cegid la cotiza y la tributa entera. Si es la que manda la ley, está exenta.';
    else base := 'indemnizacion_despido'; revisar := 'Si es por fin de un contrato temporal, tributa.'; end if;
  elsif r ~ '^indemnizaciones por traslado' then base := 'indemnizacion_traslado'; revisar := 'En el IRPF solo está exento el viaje y la mudanza.';
  elsif r ~ '^indemnizaciones por suspension' then base := 'indemnizacion_suspension'; revisar := 'Falta ver si tributa.';
  elsif r ~ '^indemnizaciones por fallecimiento' then base := 'indemnizacion_fallecimiento'; revisar := 'La cobran los herederos: puede no llevar retención.';
  elsif r ~ 'especie' then
    base := case when r ~ 'vehiculo' then 'vehiculo' when r ~ 'vivienda' then 'vivienda' when r ~ 'prestamo' then 'prestamo_interes' when r ~ 'manutencion' then 'manutencion_especie'
                 when n ~ 'geroa|pension' then 'plan_pensiones' else 'especie' end;
    if base not in ('prestamo_interes', 'manutencion_especie') then revisar := 'Falta cómo se valora.'; end if;
  elsif r ~ 'planes pensiones' then base := case when n ~ 'seguro' then 'especie' else 'plan_pensiones' end; revisar := 'Falta ver qué seguro o plan es.';
  elsif r ~ '^acciones' then base := 'especie'; revisar := 'La entrega de acciones puede estar exenta hasta un límite.';
  -- «No incluida en otros apartados», «no incluir en el fichero» o nada: decide el nombre
  elsif r ~ '^no incluir' and n ~ 'pension' then base := 'plan_pensiones'; revisar := 'Falta ver qué plan es.';
  elsif r ~ '^no incluir' and n ~ 'manutencion' then base := 'vale_comida'; revisar := 'Cegid no lo comunica a la Seguridad Social, y la comida cotiza.';
  elsif r ~ '^no incluir' then base := 'mejora_voluntaria'; revisar := 'Cegid no lo comunica a la Seguridad Social. Falta ver por qué.';
  elsif n ~ '^(salario|percepciones salariales|incremento salarial|vacaciones)$' then base := 'salario_base';
  elsif n ~ '^vacaciones del ' then base := 'salario_base'; revisar := 'Parece de una sola vez.';
  elsif n ~ '^antiguedad' then base := 'antiguedad';
  elsif n ~ '^plus convenio$' then base := 'plus_convenio';
  elsif n ~ '^horas? extra' then base := 'horas_extra'; revisar := 'Cegid lo cotiza como salario normal, y una hora extra no va en contingencias comunes.';
  elsif n ~ '^comision' then base := 'comision';
  elsif n ~ '\mpagas? extra' then base := 'paga_extra';
  elsif n ~ '^beneficios|\manual' then base := 'retribucion_anual'; revisar := 'Falta ver si se paga una vez al año.';
  elsif n ~ '^parte proporcional vacaciones' then base := 'vacaciones_pendientes'; revisar := 'Falta ver si son vacaciones sin disfrutar al acabar.';
  elsif n ~ 'retroactivo|atraso' then
    base := case when n ~ 'convenio' then 'atrasos_convenio' else 'atrasos' end; revisar := 'Si son de años anteriores, su retención es fija: usa «Atrasos de años anteriores».';
  elsif n ~ '^i ?t cuenta empresa' then base := 'it_empresa';
  elsif n ~ 'seguro medico' then base := 'seguro_medico'; revisar := 'Falta ver a cuántas personas cubre.';
  elsif n ~ 'cuota autonomo' then base := 'especie'; revisar := 'Es la cuota de un autónomo pagada por la empresa: no va en una nómina normal.';
  elsif n ~ 'comida' then base := 'ayuda_social'; revisar := 'Falta ver si es dinero o un vale.';
  elsif n ~ 'estudio|escolar|natalidad' then base := 'ayuda_social';
  elsif n ~ 'extrasalarial' then base := 'ayuda_social'; revisar := 'Falta ver qué gasto compensa.';
  elsif n ~ 'incentiv|bonus|productividad|rendimiento|asistencia' then base := 'incentivo';
  elsif n ~ 'mejora voluntaria|plus voluntario|complemento a smi|consolidad|vinculacion|ex categoria' then base := 'mejora_voluntaria';
  elsif n ~ 'nocturn|noche|festiv|domingo' then base := 'plus_variable'; revisar := 'Si es una cantidad fija cada mes, se reparte por días: usa «Complemento de puesto».';
  elsif n ~ 'penos|toxic|peligro|regencia|pantalla|idioma|disponibilidad|insularidad|camaras|puesto|discapacidad|recaudacion|formacion' then base := 'complemento_puesto';
  else base := 'complemento_puesto'; revisar := 'No se reconoce por el nombre: se ha puesto como un complemento que cotiza y tributa.'; end if;
end $$;

-- Pone la primera versión a los conceptos de un despacho que no la tienen. No toca los que ya la tienen.
create or replace function public._lab_concepto_proponer(p_account uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.lab_concepto_version (account_id, codigo, desde, activo, padre, padre_base, cambios, nota, por_revisar)
  select k.account_id, k.codigo, date '2023-01-01', p.activo, p.base, true, jsonb_build_object('nombre', k.nombre), p.revisar, p.revisar is not null or coalesce(b.por_revisar, false)
    from public.lab_concepto k cross join lateral public._lab_concepto_propuesta(k.nombre, k.tipo, k.codigo_red) p
    left join public.lab_concepto_base b on b.codigo = p.base and b.desde = '2023-01-01'
   where k.account_id = p_account and k.codigo ~ '^[A-Za-z0-9_]{1,30}$'
     and not exists (select 1 from public.lab_concepto_version v where v.account_id = k.account_id and v.codigo = k.codigo);
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.lab_concepto_proponer() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); n int;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lab_concepto:' || v_acc::text, 0));
  n := public._lab_concepto_proponer(v_acc);
  return jsonb_build_object('propuestos', n,
    'por_revisar', (select count(distinct codigo) from public.lab_concepto_version where account_id = v_acc and por_revisar),
    'sin_codigo_valido', (select count(*) from public.lab_concepto k where k.account_id = v_acc and k.codigo !~ '^[A-Za-z0-9_]{1,30}$'));
end $$;
comment on function public.lab_concepto_proponer() is 'NOM1b (27/12/2026). A los conceptos recién traídos de Cegid les propone de cuál de base nacen. No toca los que ya lo tienen.';

-- ═════════════════════════ 8 · Permisos y primera propuesta ═════════════════════════
revoke all on function public._lab_formula_error(text), public._lab_formula_usa_dias(text), public._lab_concepto_resolver(uuid, date), public._lab_concepto_problemas(uuid, date), public._lab_concepto_puede(uuid, int),
  public._lab_concepto_propuesta(text, text, text), public._lab_concepto_proponer(uuid) from public, anon, authenticated;
grant execute on function public._lab_formula_error(text), public._lab_formula_usa_dias(text), public._lab_concepto_resolver(uuid, date), public._lab_concepto_problemas(uuid, date), public._lab_concepto_puede(uuid, int),
  public._lab_concepto_propuesta(text, text, text), public._lab_concepto_proponer(uuid) to service_role;
revoke all on function public.lab_concepto_en(date), public.lab_concepto_guardar(jsonb), public.lab_concepto_proponer() from public, anon;
grant execute on function public.lab_concepto_en(date), public.lab_concepto_guardar(jsonb), public.lab_concepto_proponer() to authenticated, service_role;

select public._lab_concepto_proponer(a.account_id) as propuestos from (select distinct k.account_id from public.lab_concepto k) a;
do $$
declare v text;
begin
  v := (select string_agg(distinct p.codigo || ': ' || p.mensaje, ' · ')
          from (select null::uuid as id union all select distinct k.account_id from public.lab_concepto k) a,
               (select date '2023-01-01' as f union select date '2023-08-01' union select date '2027-01-01') f, lateral public._lab_concepto_problemas(a.id, f.f) p);
  if v is not null then raise exception 'NOM1b: hay conceptos mal: %', left(v, 1500); end if;
end $$;
-- En el módulo de Personal (Laboral), para quien solo tiene permiso de una parte: sin esto, la API se los niega. De paso entran las de los pasos
-- anteriores que aún no estaban (lab_alta_*, lab_listado_*, lab_regla), que ya comprueban por dentro quién llama.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
