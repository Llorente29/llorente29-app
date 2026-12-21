-- supabase/migrations/20261221T1000_865hoe_req3_compras_recargo.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261221_req3_compras_recargo_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261221_req3_compras_recargo_prueba.sql
-- cambia: public.conta_impuesto_303_cajas · prueba: supabase/staging/sql/20261221_req3_compras_recargo_prueba.sql
--
-- REQ3 · LAS COMPRAS DE UN MINORISTA EN RECARGO, COMO ERP10 (REGLA 1). Medido en ERP10 el 21/12 (sonda req2, solo recuentos) en los
-- autónomos con recargo (379, 825, 632, 530, 335) y en los que ya están en Sumied (1, 22): ninguno vende con recargo; lo tienen en sus
-- COMPRAS, con la marca RecargoEquivalencia de la factura (379: 37 de 38; 825: 31; 632: 1), y muchas de ellas sin cuota de recargo
-- (la marca sola). Y lo que ERP10 lleva al gasto de cada recibida (ImporteGasto1..5) es la base en todas las corrientes (1: 176 de 176;
-- 22: 415 de 415; 632: 475), pero base + I.V.A. + recargo en compras en recargo con I.V.A. (825: 6 de 7) y en las de una actividad
-- sin derecho a deducir (825: 70 de 70).
-- Desde esta:
--   1. «Traer de ERP10» guarda de cada recibida, junto a su TipoFactura (conta_estimacion_erp10_tipo, ALT8), su marca de recargo
--      (recargo_eq) y lo que ERP10 lleva al gasto si no es la base (gasto). También de las ya traídas, al volver a traer.
--   2. El 303: una recibida con la marca no se deduce (Ley 37/1992, art. 154.Dos), aunque no lleve cuota de recargo: sale en «Lo
--      comprobado» sin casillas, como la recibida con recargo del REQ1, y no frena el cálculo.
--   3. El 130 (y la Renta y la cuenta de resultados, que salen del mismo libro) cuentan de una traída lo que ERP10 lleva al gasto: lo
--      lee la pantalla con conta_estimacion_gasto_erp10 (nueva) y el cuadre de noche directamente de la tabla.
--
-- AÑADE: dos columnas a conta_estimacion_erp10_tipo (recargo_eq, gasto; sin filas) y public.conta_estimacion_gasto_erp10(uuid).
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 21/12 (cada trozo, una vez exacta; si
-- no, para) y con respaldo (_respaldar_funcion): conta_estimacion_traer_erp10, conta_impuesto_303_apuntes y conta_impuesto_303_cajas.
-- No toca filas: un 303 ya calculado cambia la próxima vez que alguien pulse «Calcular»; lo traído antes coge la marca al volver a
-- traer. Hoy no cambia nada en producción (ninguna empresa de Sumied tiene compras marcadas ni gasto distinto de la base: medido en
-- 1 y 22). Nada en el camino del pedido. Se puede pasar dos veces (columnas if not exists; funciones con la marca «REQ3» no se tocan).
-- Vuelta atrás: supabase/vuelta-atras/20261221T1000_865hoe_req3_compras_recargo.down.sql

-- 1 · Las columnas ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10_tipo add column if not exists recargo_eq boolean not null default false;
alter table public.conta_estimacion_erp10_tipo add column if not exists gasto numeric(14,2);
comment on column public.conta_estimacion_erp10_tipo.recargo_eq is
  'REQ3 · La marca RecargoEquivalencia de ERP10 en la recibida (compra de un minorista en recargo): no se deduce en el 303.';
comment on column public.conta_estimacion_erp10_tipo.gasto is
  'REQ3 · Lo que ERP10 lleva al gasto de la recibida (suma de ImporteGasto1..5), solo si no es su base; null = la base. El 130 cuenta esto.';

-- 2 · Lo que lee la pantalla de los libros ────────────────────────────────────────────────────────────────────────────────────
-- Por documento de Sumied traído de ERP10: su marca y su gasto (si no es la base). Solo de una empresa de la cuenta de quien mira.
create or replace function public.conta_estimacion_gasto_erp10(p_company uuid)
returns table (documento_id uuid, recargo_eq boolean, gasto numeric)
language sql stable security definer set search_path = public as $$
  select x.documento_id, k.recargo_eq, k.gasto
    from public.company c
    join public.conta_estimacion_erp10 x on x.account_id = c.account_id and x.company_id = c.id and x.tipo = 'recibida'
    join public.conta_estimacion_erp10_tipo k on k.account_id = x.account_id and k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                             and k.actividad = x.actividad and k.numero = x.numero
   where c.id = p_company and public.belongs_to_account(c.account_id)
     and (k.recargo_eq or k.gasto is not null)
$$;
revoke all on function public.conta_estimacion_gasto_erp10(uuid) from public, anon;
grant execute on function public.conta_estimacion_gasto_erp10(uuid) to authenticated, service_role;

-- 3 · Las funciones que cambian ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.req3_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'REQ3: no está %.', p_firma; end if;
  if strpos(v_def, 'REQ3') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'REQ3: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261221T1000_865hoe_req3_compras_recargo');
  execute v_def;
end $$;

-- 3a · Traer de ERP10: la marca y el gasto, con el TipoFactura (también de las ya traídas).
select pg_temp.req3_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['        insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)' || chr(10) ||
        '        values (v_account, p_company, (r->>''ejercicio'')::int, (r->>''actividad'')::int, (r->>''numero'')::int, (r->>''tipo_factura'')::smallint)' || chr(10) ||
        '        on conflict (company_id, ejercicio, actividad, numero) do update set tipo_factura = excluded.tipo_factura, medido_en = now()' || chr(10) ||
        '         where public.conta_estimacion_erp10_tipo.tipo_factura is distinct from excluded.tipo_factura;' || chr(10),
        '        -- REQ3 · Con su marca de recargo (no se deduce en el 303) y lo que ERP10 lleva al gasto si no es la base (el 130 cuenta eso).' || chr(10) ||
        '        insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, recargo_eq, gasto)' || chr(10) ||
        '        values (v_account, p_company, (r->>''ejercicio'')::int, (r->>''actividad'')::int, (r->>''numero'')::int, (r->>''tipo_factura'')::smallint,' || chr(10) ||
        '                coalesce((r->>''recargo_eq'')::boolean, false), case when (r->>''gasto'') ~ ''^-?[0-9]{1,11}(\.[0-9]{1,2})?$'' then (r->>''gasto'')::numeric end)' || chr(10) ||
        '        on conflict (company_id, ejercicio, actividad, numero) do update set tipo_factura = excluded.tipo_factura, recargo_eq = excluded.recargo_eq,' || chr(10) ||
        '                                                                             gasto = excluded.gasto, medido_en = now()' || chr(10) ||
        '         where (public.conta_estimacion_erp10_tipo.tipo_factura, public.conta_estimacion_erp10_tipo.recargo_eq, public.conta_estimacion_erp10_tipo.gasto)' || chr(10) ||
        '               is distinct from (excluded.tipo_factura, excluded.recargo_eq, excluded.gasto);' || chr(10), '1']
]);

-- 3b · Los apuntes del 303: la recibida con la marca lleva el motivo «recargo_equivalencia» (para que conta_impuesto_303_cajas no la deduzca).
select pg_temp.req3_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1) as tipo_propio) tp' || chr(10),
        'x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1) as tipo_propio,' || chr(10) ||
        '                        -- REQ3 · La marca de recargo de ERP10 (compra de un minorista en recargo): no se deduce.' || chr(10) ||
        '                        coalesce((select k.recargo_eq from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                             and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as recargo_eq) tp' || chr(10), '1'],
  array['''deductible_later'', false, ''reverse_charge'', al.autoliquidada and not al.intra,',
        '''deductible_later'', false, ''reverse_charge'', al.autoliquidada and not al.intra,' ||
        ' ''deduction_reason'', case when tp.recargo_eq then ''recargo_equivalencia'' end,', '1']   -- en la misma línea: detrás va ''investment_good''
]);

-- 3c · Las casillas: la recibida marcada, como la recibida con recargo del REQ1 (ninguna, sin frenar).
select pg_temp.req3_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  array['        when coalesce(v.surcharge_amount, 0) <> 0 and v.book in (''received'', ''investment'') then null' || chr(10),
        '        when (coalesce(v.surcharge_amount, 0) <> 0 or v.deduction_reason = ''recargo_equivalencia'') and v.book in (''received'', ''investment'') then null  -- REQ3: también la marcada sin recargo' || chr(10), '1'],
  array['        when coalesce(v.surcharge_amount, 0) <> 0 and v.book in (''received'', ''investment'') then ''{}''::text[]' || chr(10),
        '        when (coalesce(v.surcharge_amount, 0) <> 0 or v.deduction_reason = ''recargo_equivalencia'') and v.book in (''received'', ''investment'') then ''{}''::text[]  -- REQ3' || chr(10), '1']
]);
