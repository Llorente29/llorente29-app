-- scripts/conta/laboral/vara-extraer.sql
--
-- LA VARA DE LA NÓMINA (NOM2a y NOM2b) · saca de producción lo que lee vara.ts. SOLO LEE. Son cuatro consultas y cuatro ficheros.
-- Las 160 nóminas que Cegid ya calculó están en lab_import_fila. Salen SIN nombre, NIF ni afiliación: cada persona es un número.
-- Aun así son sueldos de verdad: los ficheros van a /tmp y se borran. Nunca al repositorio, a una prueba, a un PR ni a un registro.

-- 1 · nominas.txt: persona|año|mes|recibo|días|laborables|jornada|base|exento|prorratas|adelantado|retención|s.s. trabajador|s.s. empresa|concepto=importe,…
-- Con su huella, para comprobar la copia: md5sum de lo pegado, sin salto de línea al final.
with p as (select datos->>'trabajador' as t, row_number() over (order by (datos->>'trabajador')::int) as n from public.lab_import_fila where hoja = 'trabajadores'),
todas as (
  select string_agg(concat_ws('|', p.n, d->>'anio', d->>'mes', d->>'recibo', d->>'Días', d->>'Laborables', d->>'Coef. T.P.', d->>'Base C.C.', d->>'Exento', d->>'Prorratas',
           d->>'Compens.', d->>'Ret.Din.', d->>'S.S.Trab.', d->>'S.S.Bruto.',
           (select string_agg(coalesce(c.datos->>'concepto_codigo', left(c.datos->>'concepto', 4)) || '=' || (c.datos->>'importe'), ',' order by c.fila_n)
              from public.lab_import_fila c
             where c.hoja = 'nominas_conceptos' and c.lote_id = f.lote_id and c.datos->>'trabajador' = d->>'trabajador'
               and c.datos->>'anio' = d->>'anio' and c.datos->>'mes' = d->>'mes' and c.datos->>'recibo' = d->>'recibo')),
         E'\n' order by p.n, (d->>'anio')::int, (d->>'mes')::int, d->>'recibo') as texto
    from public.lab_import_fila f cross join lateral (select f.datos as d) x join p on p.t = d->>'trabajador'
   where f.hoja = 'nominas')
select md5(texto) as huella, texto from todas;

-- 2 · reglas.json: los valores de la ley que usa (los de su grupo y su actividad).
select json_agg(json_build_object('clave', clave, 'ambito', ambito, 'valor', valor, 'unidad', unidad, 'desde', desde, 'hasta', hasta, 'norma', norma, 'articulo', articulo,
         'enlace', null, 'estado', estado) order by clave, desde, ambito::text)
  from public.lab_regla
 where desde < date '2027-01-01'
   and (clave in ('tope_max_mes', 'tope_min_mes', 'tope_min_hora', 'comunes', 'equidad', 'desempleo', 'garantia_salarial', 'formacion', 'horas_extra', 'exento_indemnizacion', 'salario_minimo_mes')
        or (clave in ('base_min_mes', 'base_min_hora') and ambito->>'grupo' = '4') or (clave = 'accidentes' and ambito->>'cnae' = '56'));

-- 3 · conceptos.json: cómo cotiza y tributa cada concepto que sale en ellas, y los de base que vienen sin código.
select json_agg(to_jsonb(k) - 'cambios')
  from public._lab_concepto_resolver((select account_id from public.lab_import_fila where hoja = 'nominas' limit 1), date '2026-09-30') k
 where k.codigo in ('it_prestacion', 'anticipo', 'otro_descuento', 'prorrata_pagas')
    or k.codigo in (select datos->>'concepto_codigo' from public.lab_import_fila where hoja = 'nominas_conceptos');

-- 4 · contratos.txt: persona|número|alta|baja|jornada|coeficiente. La persona lleva el mismo número que en la 1.
with p as (select datos->>'trabajador' as t, row_number() over (order by (datos->>'trabajador')::int) as n from public.lab_import_fila where hoja = 'trabajadores')
select string_agg(concat_ws('|', p.n, c.numero, c.fecha_alta, coalesce(c.fecha_baja::text, ''), k.jornada, k.coef_parcial), E'\n' order by p.n, c.fecha_alta)
  from public.lab_contrato c
  join public.lab_persona x on x.employee_id = c.employee_id
  join p on p.t = x.codigo_cegid
  join public.lab_contrato_condicion k on k.contrato_id = c.id
 where c.lote_id is not null;
