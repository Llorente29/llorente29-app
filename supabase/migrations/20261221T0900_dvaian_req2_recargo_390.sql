-- supabase/migrations/20261221T0900_dvaian_req2_recargo_390.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261221_req2_recargo_390_prueba.sql
-- cambia: public.conta_impuesto_390_casillas · prueba: supabase/staging/sql/20261221_req2_recargo_390_prueba.sql
-- cambia: public.conta_impuesto_390_calcular · prueba: supabase/staging/sql/20261221_req2_recargo_390_prueba.sql
--
-- REQ2 · EL RECARGO DE EQUIVALENCIA EN EL 390 (continúa REQ1 #1370, que lo puso en el 303). Antes, la emitida con recargo llevaba su
-- I.V.A. a su casilla del 390 pero su recargo no iba a ninguna, y el aviso «apuntes del año sin casilla» la contaba. Desde esta:
--   1. Cada emitida con recargo (las mismas que REQ1 coloca en el 303) da una línea más, de familia «rec», con su base y su recargo,
--      del tipo que ya decidió el 303 (su 3.ª casilla: [22] 5,2 · [156] 1,75 · [19] 1,4 · [168] 0,5). Una rectificativa resta.
--   2. Casillas del 390 (hoja oficial 2026, dr390e2026): recargo 0,5 % → [35]/[36]; 1,4 % → [599]/[600]; 5,2 % → [601]/[602];
--      1,75 % → [41]/[42]. Su base no se suma a la [33] ni su cuota a la [34] (esas son solo del I.V.A.), y las cuotas del recargo
--      entran en la [47] «total cuotas IVA y recargo» y, con ella, en la [65], la [84] y la [86].
--   3. El volumen de operaciones no cambia: la base de esa venta ya está en [99] por su I.V.A. y no se cuenta dos veces.
--   4. El aviso «sin casilla» del 390 vuelve a contar solo lo que el 303 no sabe colocar (el recargo que no casa con su tipo).
-- No se tocan las casillas [43]–[46] (modificación del recargo, concurso): una rectificativa resta en las del tipo, como en el 303.
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 21/12, cada trozo medido una
-- vez), con respaldo. Se puede pasar dos veces (marca «REQ2»). Ninguna fila. Ningún 390 calculado cambia hasta que una persona
-- pulsa «Calcular». Medido: 0 apuntes con recargo en producción (REQ1, 19/12). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T0900_dvaian_req2_recargo_390.down.sql

create or replace function pg_temp.req2_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'REQ2: no está %.', p_firma; end if;
  if strpos(v_def, 'REQ2') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'REQ2: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261221T0900_dvaian_req2_recargo_390');
  execute v_def;
end $$;

-- 1 · Los apuntes del año por tramo: la línea del recargo de cada emitida con recargo.
select pg_temp.req2_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['   where f.familia is not null;',
        '   where f.familia is not null' || chr(10) ||
        '  union all' || chr(10) ||
        '  -- REQ2: el recargo de equivalencia de una emitida (la que el 303 coloca con cuatro casillas): su base y su recargo, con el tipo de' || chr(10) ||
        '  -- su 3.ª casilla del 303. Una rectificativa trae los signos y resta. Familia propia: no entra en la [33]/[34] ni en el volumen.' || chr(10) ||
        '  select ''rec''::text, case f.cajas[3] when ''22'' then 5.2 when ''156'' then 1.75 when ''19'' then 1.4 when ''168'' then 0.5 end::numeric,' || chr(10) ||
        '         (f.v).tax_base, (f.v).surcharge_amount, (f.v).surcharge_amount, (f.v).source_id, (f.v).source_type' || chr(10) ||
        '    from f' || chr(10) ||
        '   where f.familia = ''dev'' and cardinality(f.cajas) = 4 and (f.v).book = ''issued'' and coalesce((f.v).surcharge_amount, 0) <> 0;', '1']
]);

-- 2 · Las casillas del 390: las del recargo y la [47] con el recargo.
select pg_temp.req2_cambiar('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['(''dev'', ''dev'', ''dev'', 21, ''05'', ''06''),',
        '(''dev'', ''dev'', ''dev'', 21, ''05'', ''06''),' || chr(10) ||
        '    -- REQ2: recargo de equivalencia (hoja oficial 2026): 0,5 % [35]/[36], 1,4 % [599]/[600], 5,2 % [601]/[602], 1,75 % [41]/[42]' || chr(10) ||
        '    (''rec'', ''dev'', ''rec'', 0.5, ''35'', ''36''), (''rec'', ''dev'', ''rec'', 1.4, ''599'', ''600''),' || chr(10) ||
        '    (''rec'', ''dev'', ''rec'', 5.2, ''601'', ''602''), (''rec'', ''dev'', ''rec'', 1.75, ''41'', ''42''),', '1'],
  array['select ''47'', coalesce((select c from g where grp = ''dev''), 0) union all',
        'select ''47'', coalesce((select sum(c) from g where grp in (''dev'', ''rec'')), 0) union all   -- REQ2: [47] = I.V.A. + recargo', '1'],
  array['coalesce((select c from g where grp = ''dev''), 0) - coalesce((select sum(c) from g where grp <> ''dev''), 0)',
        'coalesce((select sum(c) from g where grp in (''dev'', ''rec'')), 0) - coalesce((select sum(c) from g where grp not in (''dev'', ''rec'')), 0)', '3'],
  array['select sum(c) from g where grp <> ''dev''', 'select sum(c) from g where grp not in (''dev'', ''rec'')', '1']
]);

-- 3 · El cálculo del 390: el aviso «sin casilla» vuelve a ser solo lo que el 303 no coloca.
select pg_temp.req2_cambiar('public.conta_impuesto_390_calcular(uuid,integer)', array[
  array['where x.no_sabe is not null or (v.book = ''issued'' and coalesce(v.surcharge_amount, 0) <> 0))   -- REQ1: el recargo, aún sin casilla en el 390;',
        'where x.no_sabe is not null)   -- REQ2: el recargo que casa con su tipo ya tiene casilla en el 390;', '1'],
  array['recargo de equivalencia o una rectificativa que Sumied aún no coloca',
        'recargo de equivalencia que no casa con su tipo o una rectificativa que Sumied aún no coloca', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)'::regprocedure), 'REQ2') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)'::regprocedure), 'REQ2') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_calcular(uuid,integer)'::regprocedure), 'REQ2') = 0 then
    raise exception 'REQ2: no han quedado cambiadas las tres funciones.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('_conta_390_lineas', 'conta_impuesto_390_casillas', 'conta_impuesto_390_calcular')) <> 3 then
    raise exception 'REQ2: hay una sobrecarga de alguna de las funciones.';
  end if;
end $$;
