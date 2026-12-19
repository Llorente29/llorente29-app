-- supabase/migrations/20261219T1700_sm7hby_req1_recargo_303.sql
-- cambia: public.conta_impuesto_303_cajas · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public._conta_303_libro_por_casilla · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
--
-- REQ1 · EL RECARGO DE EQUIVALENCIA EN EL 303 (Julio, 19/12: «hay que hacerlo, si se queda será un cadáver»).
-- Medido el 19/12 en producción: ni un solo apunte con recargo (0 de 14.681 en el libro, 0 de 10.221 facturas, 0 de 21.277
-- emitidas de estimación, 0 de 1.932 clientes, 0 de 11 empresas). Hasta hoy el 303 los dejaba fuera con el aviso «recargo»
-- (en rojo, sin calcular). Esto lo declara cuando es el caso normal y deja en rojo el resto.
--
-- Casillas, de la hoja oficial de 2026 (dr303e26v101: las constantes del tipo salen del fichero oficial):
--   IVA 4 %  → base [01] cuota [03]  + recargo 0,5 %  → base [168] cuota [170]
--   IVA 10 % → base [04] cuota [06]  + recargo 1,4 %  → base [19]  cuota [21]
--   IVA 21 % → base [07] cuota [09]  + recargo 5,2 %  → base [22]  cuota [24]
-- (El tipo de cada una lo pone el fichero oficial como constante: [169]=0,50, [20]=1,40, [23]=5,20. La suma [27] ya contaba la
-- [170], [21] y [24].) La base del recargo es la MISMA de la venta: sale dos veces, una por el IVA y otra por el recargo.
--
-- Una línea con recargo lleva ahora CUATRO casillas, [base IVA, cuota IVA, base recargo, cuota recargo]; la recibida con
-- autoliquidación ya llevaba cuatro con otro sentido ([10][11][36][37]); se distinguen por el libro: en la emitida, la cuarta es
-- el recargo; en la recibida, lo deducible. Tres funciones lo leen (calcular, «desde el libro» y «por casilla»).
--
-- LO QUE SE DECLARA: una venta emitida (S1, sin inversión del sujeto pasivo, al 4, 10 o 21 %), que no es rectificativa, cuyo
-- recargo es el 0,5 / 1,4 / 5,2 % de su base (tolerancia de 5 céntimos por redondeo). TODO LO DEMÁS SIGUE EN ROJO («recargo»,
-- sin calcular): la rectificativa con recargo (iría a las [25]/[26] y ERP10 no tiene caso medido), el recargo recibido (la
-- empresa en recargo no deduce ni declara), un recargo que no cuadra con su tipo y los tramos mixtos de ERP10. Además, una
-- EMPRESA marcada en recargo de equivalencia (company_tax_profile.vat_surcharge) sale en rojo «empresa_recargo»: si todas sus
-- ventas son minoristas no presenta 303; si no, hay que mirarlo a mano.
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 19/12), con respaldo. Se
-- puede pasar dos veces. Ninguna fila cambia; ningún 303 ya calculado cambia hasta que una persona pulsa «Calcular». Con los
-- apuntes de hoy (ninguno con recargo) las funciones dan lo mismo que antes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1700_sm7hby_req1_recargo_303.down.sql

create or replace function pg_temp.req1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'REQ1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'REQ1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261219T1700_sm7hby_req1_recargo_303');
  execute v_def;
end $$;

-- 1 · Las casillas de una línea: con recargo, cuatro.
select pg_temp.req1_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  array['        when coalesce(v.surcharge_amount, 0) <> 0 then ''recargo''' || chr(10),
        '        -- REQ1: el recargo de equivalencia de una venta normal se declara; lo demás sigue en rojo.' || chr(10) ||
        '        when coalesce(v.surcharge_amount, 0) <> 0 and not (v.book = ''issued'' and v.qualification = ''S1'' and not v.reverse_charge' || chr(10) ||
        '             and v.invoice_type not like ''R%'' and v.tax_rate in (4, 10, 21)' || chr(10) ||
        '             and abs(v.surcharge_amount - round(v.tax_base * case v.tax_rate when 4 then 0.5 when 10 then 1.4 else 5.2 end / 100, 2)) <= 0.05) then ''recargo''' || chr(10), '1'],
  array['when 4 then array[''01'', ''03''] when 10 then array[''04'', ''06''] when 21 then array[''07'', ''09''] end',
        'when 4 then case when coalesce(v.surcharge_amount, 0) <> 0 then array[''01'', ''03'', ''168'', ''170''] else array[''01'', ''03''] end /* REQ1 */' ||
        ' when 10 then case when coalesce(v.surcharge_amount, 0) <> 0 then array[''04'', ''06'', ''19'', ''21''] else array[''04'', ''06''] end' ||
        ' when 21 then case when coalesce(v.surcharge_amount, 0) <> 0 then array[''07'', ''09'', ''22'', ''24''] else array[''07'', ''09''] end end', '1']
]);

-- 2 · Las tres funciones que leen las casillas: la cuarta de una emitida es el recargo.
select pg_temp.req1_cambiar('public._conta_303_libro_por_casilla(uuid,integer,text)', array[
  array['select v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, v.book as libro, x.cajas',
        'select v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, v.book as libro, x.cajas, v.surcharge_amount as recargo /* REQ1 */', '1'],
  array['union all select cajas[4], ded from l where cardinality(cajas) = 4',
        'union all select cajas[4], case when libro = ''issued'' then recargo else ded end from l where cardinality(cajas) = 4', '1']
]);

select pg_temp.req1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['select v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, v.book as libro, x.cajas, x.no_sabe',
        'select v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, v.book as libro, x.cajas, x.no_sabe, v.surcharge_amount as recargo /* REQ1 */', '1'],
  array['union all select cajas[4], ded from l where cardinality(cajas) = 4',
        'union all select cajas[4], case when libro = ''issued'' then recargo else ded end from l where cardinality(cajas) = 4', '1']
]);

select pg_temp.req1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['(l.frozen->>''deducible'')::numeric as ded, l.frozen->>''libro'' as libro, l.vat_book_entry_id',
        '(l.frozen->>''deducible'')::numeric as ded, l.frozen->>''libro'' as libro, l.vat_book_entry_id, (l.frozen->>''recargo'')::numeric as recargo /* REQ1 */', '1'],
  array['union all select boxes[4], ded from l where cardinality(boxes) = 4',
        'union all select boxes[4], case when libro = ''issued'' then recargo else ded end from l where cardinality(boxes) = 4', '1'],
  array['when ''recargo'' then n || '' con recargo de equivalencia: Sumied todavía no lo declara.''',
        'when ''recargo'' then n || '' con recargo de equivalencia que Sumied no sabe declarar (una rectificativa, un recargo recibido o uno que no es el 0,5, 1,4 o 5,2 % de su base): mira esas facturas.''', '1'],
  array['  if coalesce(p.vat_cash_basis, false) then v_no := v_no || jsonb_build_object(''motivo'', ''criterio_caja'', ''texto'', ''La empresa está en el criterio de caja: Sumied todavía no lo declara.''); end if;' || chr(10),
        '  if coalesce(p.vat_cash_basis, false) then v_no := v_no || jsonb_build_object(''motivo'', ''criterio_caja'', ''texto'', ''La empresa está en el criterio de caja: Sumied todavía no lo declara.''); end if;' || chr(10) ||
        '  -- REQ1: una empresa en recargo de equivalencia (minorista) no repercute ni deduce IVA como el régimen general: si todas sus ventas son al por menor no presenta 303.' || chr(10) ||
        '  if coalesce(p.vat_surcharge, false) then v_no := v_no || jsonb_build_object(''motivo'', ''empresa_recargo'', ''texto'', ''La empresa está en recargo de equivalencia: si todas sus ventas son al por menor no presenta 303; si tiene otras operaciones, mira a mano qué se declara.''); end if;' || chr(10), '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public._conta_303_libro_por_casilla(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_desde_libro(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'REQ1') = 0 then
    raise exception 'REQ1: no han quedado cambiadas las cuatro funciones.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
        and proname in ('conta_impuesto_303_cajas', '_conta_303_libro_por_casilla', 'conta_impuesto_303_desde_libro', 'conta_impuesto_303_calcular')) <> 4 then
    raise exception 'REQ1: hay una sobrecarga de alguna de las funciones del 303.';
  end if;
end $$;
