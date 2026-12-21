-- supabase/migrations/20261219T1700_sm7hby_req1_recargo_303.sql
-- cambia: public.conta_impuesto_303_cajas · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public._conta_303_libro_por_casilla · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
-- cambia: public.conta_impuesto_390_calcular · prueba: supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
--
-- REQ1 · EL RECARGO DE EQUIVALENCIA EN EL 303 (Julio, 19/12: «hay que hacerlo, si se queda será un cadáver que aparecerá cuando
-- más falta haga»). Medido el 19/12 en producción: 0 apuntes, facturas, emitidas ni recibidas con recargo. Hasta hoy, un apunte con
-- recargo dejaba el 303 sin calcular («no_sabe = recargo»). Desde esta:
--   1. LA EMITIDA CON RECARGO (venta a un minorista en recargo): su I.V.A. a la casilla de su tipo, como siempre, y el recargo a la
--      del suyo, según el diseño de registro del 303 de 2026 (Orden HAC, dr303e26v101): 5,2 % → [22]/[24]; 1,4 % → [19]/[21];
--      0,5 % → [168]/[170]; 1,75 % (tabaco) → [156]/[158]. El tipo del recargo, el del apunte (surcharge_rate) o, si no lo trae,
--      el que da recargo ÷ base; y tiene que casar con el del I.V.A. (5,2 y 1,75 con el 21; 1,4 con el 10; 0,5 con el 4). Si no
--      casa, sigue «recargo» y el 303 no se calcula (no se inventa). Una rectificativa resta en las mismas casillas (como RECT1).
--      [27] ya suma [24], [21], [170] y [158].
--   2. LA RECIBIDA CON RECARGO es de una actividad en recargo: ni su I.V.A. ni su recargo se deducen (Ley 37/1992, art. 154.Dos y
--      161): no entra en el 303 (sin casillas), sin frenar el cálculo.
--   3. LAS EMITIDAS TRAÍDAS DE ERP10: el recargo, por tramo (CuotaRecargo1..4, la clave «recargo» del tramo, que guardan desde hoy
--      erp10IngresosTraer.ts y erp10Libros.ts). Las de antes, sin ella, lo llevan entero en el primer tramo (como hasta hoy): si
--      tienen más de un tramo, no casa y sale «recargo».
--   4. EL 390 no sabe aún poner el recargo (REQ2): la emitida con recargo sigue contada en su aviso «apuntes del año sin casilla»,
--      aunque su I.V.A. ya entra en su casilla.
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 19/12, cada trozo medido una
-- vez), con respaldo. Se puede pasar dos veces (marca «REQ1»). Ninguna fila. Ningún 303 calculado cambia hasta que una persona
-- pulsa «Calcular». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1700_sm7hby_req1_recargo_303.down.sql

create or replace function pg_temp.req1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'REQ1: no está %.', p_firma; end if;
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

-- 1 · Las casillas de un apunte.
select pg_temp.req1_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  -- 1a · El tipo del recargo y su casilla (después de «otros datos» de la recibida).
  array[' where v.source_type = ''supplier_invoice'' and si.id = v.source_id and si.account_id = v.account_id) f' || chr(10),
        ' where v.source_type = ''supplier_invoice'' and si.id = v.source_id and si.account_id = v.account_id) f' || chr(10) ||
        '    -- REQ1: el tipo del recargo de equivalencia: el del apunte o, si no lo trae, el que da recargo / base (al céntimo, o al 0,05 %' || chr(10) ||
        '    -- de la base si es grande: la suma de varias líneas redondea en cada una).' || chr(10) ||
        '    cross join lateral (select case when coalesce(v.surcharge_amount, 0) = 0 then null' || chr(10) ||
        '        when coalesce(v.surcharge_rate, 0) <> 0 then abs(v.surcharge_rate)' || chr(10) ||
        '        else (select p from unnest(array[5.2, 1.75, 1.4, 0.5]::numeric[]) p' || chr(10) ||
        '               where abs(abs(v.surcharge_amount) - round(abs(coalesce(v.tax_base, 0)) * p / 100, 2)) <= greatest(0.01, abs(coalesce(v.tax_base, 0)) * 0.0005)' || chr(10) ||
        '               order by abs(abs(v.surcharge_amount) - round(abs(coalesce(v.tax_base, 0)) * p / 100, 2)) limit 1) end as pct) rq' || chr(10) ||
        '    -- REQ1: sus casillas (diseño de registro del 303 de 2026): 5,2 % [22]/[24], 1,75 % [156]/[158] (los dos con el 21 %),' || chr(10) ||
        '    -- 1,4 % [19]/[21] (con el 10 %), 0,5 % [168]/[170] (con el 4 %). Otro par, ninguna: «recargo».' || chr(10) ||
        '    cross join lateral (select case' || chr(10) ||
        '        when v.tax_rate = 21 and rq.pct = 5.2 then array[''22'', ''24'']' || chr(10) ||
        '        when v.tax_rate = 21 and rq.pct = 1.75 then array[''156'', ''158'']' || chr(10) ||
        '        when v.tax_rate = 10 and rq.pct = 1.4 then array[''19'', ''21'']' || chr(10) ||
        '        when v.tax_rate = 4 and rq.pct = 0.5 then array[''168'', ''170''] end as cajas) rc' || chr(10), '1'],
  -- 1b · Lo que no sabe: solo la emitida con recargo que no casa; la recibida con recargo no se deduce.
  array['        when coalesce(v.surcharge_amount, 0) <> 0 then ''recargo''' || chr(10),
        '        -- REQ1: la recibida con recargo es de una actividad en recargo: no se deduce (Ley 37/1992, art. 154.Dos); no frena.' || chr(10) ||
        '        when coalesce(v.surcharge_amount, 0) <> 0 and v.book in (''received'', ''investment'') then null' || chr(10) ||
        '        -- REQ1: la emitida con recargo, si su tipo casa con el del I.V.A. y es una venta corriente; si no, Sumied no la coloca.' || chr(10) ||
        '        when coalesce(v.surcharge_amount, 0) <> 0' || chr(10) ||
        '             and (v.book <> ''issued'' or v.qualification is distinct from ''S1'' or v.reverse_charge or rc.cajas is null' || chr(10) ||
        '                  or (v.invoice_type = ''R5'' and v.source_type = ''sales_day'')) then ''recargo''' || chr(10), '1'],
  array['        when n.no_sabe is not null then ''{}''::text[]' || chr(10),
        '        when n.no_sabe is not null then ''{}''::text[]' || chr(10) ||
        '        -- REQ1: la recibida con recargo, fuera; la emitida, cuatro casillas: base y cuota del I.V.A., base y cuota del recargo.' || chr(10) ||
        '        when coalesce(v.surcharge_amount, 0) <> 0 and v.book in (''received'', ''investment'') then ''{}''::text[]' || chr(10) ||
        '        when coalesce(v.surcharge_amount, 0) <> 0 and v.book = ''issued'' then' || chr(10) ||
        '          (case v.tax_rate when 4 then array[''01'', ''03''] when 10 then array[''04'', ''06''] when 21 then array[''07'', ''09''] end) || rc.cajas' || chr(10), '1']
]);

-- 2 · Las emitidas de ERP10: el recargo de cada tramo (si lo trae); si no, entero en el primero, como hasta hoy.
select pg_temp.req1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['(el recargo, en la primera, para que no se pierda)',
        '(REQ1: el recargo, el de su tramo; las de antes, en la primera)', '1'],
  array['''surcharge_amount'', case when t.i = 1 then coalesce(e.recargo, 0) else 0 end,',
        '''surcharge_amount'', case when t.x ? ''recargo'' then coalesce((t.x ->> ''recargo'')::numeric, 0)' || chr(10) ||
        '                                       when exists (select 1 from jsonb_array_elements(e.tramos) y where y ? ''recargo'') then 0' || chr(10) ||
        '                                       when t.i = 1 then coalesce(e.recargo, 0) else 0 end,', '1']
]);

-- 3 · Sumar las casillas: la cuarta de una emitida es su recargo (la de una recibida, lo deducible, como siempre).
select pg_temp.req1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['v.deductible_amount as ded, v.book as libro, x.cajas, x.no_sabe',
        'v.deductible_amount as ded, v.surcharge_amount as rec, v.book as libro, x.cajas, x.no_sabe', '1'],
  array['    union all select cajas[4], ded from l where cardinality(cajas) = 4',
        '    union all select cajas[4], case when libro = ''issued'' then rec else ded end from l where cardinality(cajas) = 4  -- REQ1', '1']
]);
select pg_temp.req1_cambiar('public._conta_303_libro_por_casilla(uuid,integer,text)', array[
  array['v.deductible_amount as ded, v.book as libro, x.cajas',
        'v.deductible_amount as ded, v.surcharge_amount as rec, v.book as libro, x.cajas', '1'],
  array['    union all select cajas[4], ded from l where cardinality(cajas) = 4',
        '    union all select cajas[4], case when libro = ''issued'' then rec else ded end from l where cardinality(cajas) = 4  -- REQ1', '1']
]);
select pg_temp.req1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['(l.frozen->>''deducible'')::numeric as ded,',
        '(l.frozen->>''deducible'')::numeric as ded, (l.frozen->>''recargo'')::numeric as rec,', '1'],
  array['            union all select boxes[4], ded from l where cardinality(boxes) = 4',
        '            union all select boxes[4], case when libro = ''issued'' then rec else ded end from l where cardinality(boxes) = 4  -- REQ1', '1'],
  array['when ''recargo'' then n || '' con recargo de equivalencia: Sumied todavía no lo declara.''',
        'when ''recargo'' then n || '' con un recargo de equivalencia que no casa con su tipo de I.V.A. (REQ1: 5,2 % o 1,75 % con el 21, 1,4 % con el 10, 0,5 % con el 4): mira la factura.''', '1']
]);

-- 4 · El 390: la emitida con recargo sigue en su aviso (REQ2 pondrá el recargo en sus casillas).
select pg_temp.req1_cambiar('public.conta_impuesto_390_calcular(uuid,integer)', array[
  array['where x.no_sabe is not null)   -- recargo de equivalencia',
        'where x.no_sabe is not null or (v.book = ''issued'' and coalesce(v.surcharge_amount, 0) <> 0))   -- REQ1: el recargo, aún sin casilla en el 390;', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_desde_libro(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public._conta_303_libro_por_casilla(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_calcular(uuid,integer)'::regprocedure), 'REQ1') = 0 then
    raise exception 'REQ1: no han quedado cambiadas las seis funciones.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas',
        'conta_impuesto_303_desde_libro', 'conta_impuesto_303_calcular', '_conta_303_libro_por_casilla', 'conta_impuesto_390_calcular')) <> 6 then
    raise exception 'REQ1: hay una sobrecarga de alguna de las funciones.';
  end if;
end $$;
