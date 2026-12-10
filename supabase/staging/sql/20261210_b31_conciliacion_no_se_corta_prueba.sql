-- supabase/staging/sql/20261210_b31_conciliacion_no_se_corta_prueba.sql
--
-- SOLO STAGING. Prueba del B31 (20261210T1708_b31_conciliacion_no_se_corta), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia y lo nuevo:
-- public.conta_factura_cobro (la vista, sin función por fila), public.customer_invoice y public.customer_invoice_payment
-- (sus políticas de lectura) y public.bank_agente_fallo(uuid,text,text,jsonb).
--
--   1. La vista nueva da lo MISMO que la de antes, fila a fila y columna a columna, en todas las facturas de staging
--      (la de antes, copiada aquí tal como estaba en producción el 10/12, con conta_factura_es_de_plataforma).
--   2. Las políticas: el usuario de la gestoría del núcleo (semilla K02) ve en customer_invoice y en
--      customer_invoice_payment exactamente las filas que le daba belongs_to_account (la misma vara a los dos lados).
--   3. bank_agente_fallo: deja una línea «agente» en bank_activity_log con su motivo, no toca bank_agent_run (la pasada
--      del día se puede repetir) y sin motivo no deja nada.
--   4. La vuelta atrás: la vista vuelve a la de antes (con conta_factura_es_de_plataforma) y da lo mismo que la nueva; las
--      políticas vuelven a belongs_to_account con las mismas filas a la vista; bank_agente_fallo deja de existir.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA B31: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_viewdef('public.conta_factura_cobro'::regclass), 'conta_factura_es_de_plataforma') > 0 then raise exception 'PRUEBA B31 · 0: falta la 1708 delante.'; end if;
  if to_regprocedure('public.bank_agente_fallo(uuid,text,text,jsonb)') is null then raise exception 'PRUEBA B31 · 0: falta bank_agente_fallo.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA B31 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _b31 (clave text primary key, valor text) on commit drop;
grant all on _b31 to authenticated;

-- 1 · La vista nueva = la de antes ----------------------------------------------------------------------------------
do $$
declare v_n int; v_dif int; v_plat int;
begin
  with vieja as (
     WITH c AS (
             SELECT ci.id,
                ci.account_id,
                ci.company_id,
                ci.status,
                ci.total,
                ci.due_date,
                (COALESCE(( SELECT sum(p.amount) AS sum
                       FROM customer_invoice_payment p
                      WHERE p.invoice_id = ci.id), 0::numeric) +
                    CASE
                        WHEN ci.origin = 'traida'::text AND ci.import_pending IS NOT NULL THEN GREATEST(ci.total - ci.import_pending, 0::numeric)
                        ELSE 0::numeric
                    END)::numeric(14,2) AS cobrado,
                conta_factura_es_de_plataforma(ci.id) AS de_plataforma
               FROM customer_invoice ci
            )
     SELECT id AS invoice_id,
        account_id,
        company_id,
        total,
        cobrado,
        (total - cobrado)::numeric(14,2) AS pendiente,
        due_date AS vence,
        de_plataforma,
            CASE
                WHEN status = 'borrador'::text THEN 'borrador'::text
                WHEN status = 'anulada'::text THEN 'anulada'::text
                WHEN total < 0::numeric THEN
                CASE
                    WHEN abs(total - cobrado) < 0.005 THEN 'cobrada'::text
                    ELSE 'emitida'::text
                END
                WHEN total = 0::numeric THEN 'emitida'::text
                WHEN (total - cobrado) < 0.005 THEN 'cobrada'::text
                WHEN due_date IS NOT NULL AND due_date < conta_hoy() THEN
                CASE
                    WHEN de_plataforma AND NOT conta_factura_tiene_liquidacion(id) THEN 'falta_liquidacion'::text
                    ELSE 'vencida'::text
                END
                WHEN cobrado > 0::numeric THEN 'cobrada_parte'::text
                WHEN de_plataforma THEN 'esperando_liquidacion'::text
                WHEN due_date IS NOT NULL AND due_date <= (conta_hoy() + 7) THEN 'vence_semana'::text
                ELSE 'por_cobrar'::text
            END AS estado,
            CASE
                WHEN due_date IS NOT NULL AND due_date < conta_hoy() AND (total - cobrado) >= 0.005 AND status = 'emitida'::text THEN conta_hoy() - due_date
                ELSE NULL::integer
            END AS dias_vencida
       FROM c
  )
  select count(*), count(*) filter (where (v.estado, v.pendiente, v.de_plataforma, v.cobrado, v.total, v.vence, v.dias_vencida, v.account_id, v.company_id)
                                is distinct from (n.estado, n.pendiente, n.de_plataforma, n.cobrado, n.total, n.vence, n.dias_vencida, n.account_id, n.company_id)),
         count(*) filter (where n.de_plataforma)
    into v_n, v_dif, v_plat
    from vieja v full join public.conta_factura_cobro n on n.invoice_id = v.invoice_id;
  if v_dif <> 0 then raise exception 'PRUEBA B31 · 1: la vista nueva no da lo mismo que la de antes en % de % facturas.', v_dif, v_n; end if;
  raise notice 'PRUEBA B31 · 1: la vista nueva = la de antes en % facturas (% de plataforma).', v_n, v_plat;
end $$;

-- 2 · Las políticas: lo mismo que belongs_to_account, con la misma vara ---------------------------------------------
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
insert into _b31 select 'facturas_vara', count(*)::text from public.customer_invoice where public.belongs_to_account(account_id);
insert into _b31 select 'cobros_vara', count(*)::text from public.customer_invoice_payment where public.belongs_to_account(account_id);
insert into _b31 select 'facturas_todas', count(*)::text from public.customer_invoice;
set local role authenticated;
insert into _b31 select 'facturas_ve', count(*)::text from public.customer_invoice;
insert into _b31 select 'cobros_ve', count(*)::text from public.customer_invoice_payment;
insert into _b31 select 'vista_ve', count(*)::text from public.conta_factura_cobro;
reset role;
do $$
declare a text := (select valor from _b31 where clave = 'facturas_vara'); b text := (select valor from _b31 where clave = 'facturas_ve');
        c text := (select valor from _b31 where clave = 'cobros_vara');   d text := (select valor from _b31 where clave = 'cobros_ve');
        e text := (select valor from _b31 where clave = 'vista_ve');      t text := (select valor from _b31 where clave = 'facturas_todas');
begin
  if a is distinct from b then raise exception 'PRUEBA B31 · 2: customer_invoice: belongs_to_account daba % y la política nueva deja ver %.', a, b; end if;
  if c is distinct from d then raise exception 'PRUEBA B31 · 2: customer_invoice_payment: belongs_to_account daba % y la política nueva deja ver %.', c, d; end if;
  if e is distinct from b then raise exception 'PRUEBA B31 · 2: la vista deja ver % y customer_invoice %.', e, b; end if;
  if b::int >= t::int and (select count(distinct account_id) from public.customer_invoice) > 1 then
    raise exception 'PRUEBA B31 · 2: el usuario de la gestoría ve las facturas de todas las cuentas (% de %).', b, t;
  end if;
  raise notice 'PRUEBA B31 · 2: el usuario ve % facturas de % y % cobros, lo mismo que con belongs_to_account.', b, t, d;
end $$;

-- 3 · bank_agente_fallo -------------------------------------------------------------------------------------------
insert into _b31 select 'log_antes', count(*)::text from public.bank_activity_log where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
insert into _b31 select 'runs_antes', count(*)::text from public.bank_agent_run where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
set local role authenticated;
select public.bank_agente_fallo('c0e20000-0000-4000-8000-0000000000e3', 'extracto', 'la base ha tardado demasiado en responder', '{"cobros_error": null}'::jsonb);
do $$ begin
  perform public.bank_agente_fallo('c0e20000-0000-4000-8000-0000000000e3', 'extracto', '   ', null);
  raise exception 'PRUEBA B31 · 3: sin motivo, bank_agente_fallo no debería dejar nada.';
exception when check_violation then null;
end $$;
reset role;
do $$
declare l public.bank_activity_log;
begin
  if (select count(*) from public.bank_activity_log where company_id = 'c0e20000-0000-4000-8000-0000000000e3') <> (select valor::int + 1 from _b31 where clave = 'log_antes') then
    raise exception 'PRUEBA B31 · 3: bank_agente_fallo tenía que dejar UNA línea en bank_activity_log.';
  end if;
  if (select count(*) from public.bank_agent_run where company_id = 'c0e20000-0000-4000-8000-0000000000e3') <> (select valor::int from _b31 where clave = 'runs_antes') then
    raise exception 'PRUEBA B31 · 3: una pasada caída no puede contar en bank_agent_run.';
  end if;
  select * into l from public.bank_activity_log where company_id = 'c0e20000-0000-4000-8000-0000000000e3' order by created_at desc limit 1;
  if l.action <> 'agente' or l.detail->>'fallo' <> 'la base ha tardado demasiado en responder' or strpos(l.summary, 'no he podido conciliar') = 0 then
    raise exception 'PRUEBA B31 · 3: la línea no dice el fallo: % · %', l.summary, l.detail;
  end if;
  raise notice 'PRUEBA B31 · 3: «%»', l.summary;
end $$;

-- 4 · La vuelta atrás, sobre los mismos datos ------------------------------------------------------------------------
create temp table _b31_nueva on commit drop as select * from public.conta_factura_cobro;
\i supabase/vuelta-atras/20261210T1708_b31_conciliacion_no_se_corta.down.sql
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
insert into _b31 select 'facturas_ve_atras', count(*)::text from public.customer_invoice;
insert into _b31 select 'cobros_ve_atras', count(*)::text from public.customer_invoice_payment;
reset role;
do $$
declare v_dif int;
begin
  if strpos(pg_get_viewdef('public.conta_factura_cobro'::regclass), 'conta_factura_es_de_plataforma') = 0 then raise exception 'PRUEBA B31 · 4: la vista no ha vuelto a la de antes.'; end if;
  if to_regprocedure('public.bank_agente_fallo(uuid,text,text,jsonb)') is not null then raise exception 'PRUEBA B31 · 4: bank_agente_fallo sigue ahí.'; end if;
  if (select pg_get_expr(polqual, polrelid) from pg_policy where polrelid = 'public.customer_invoice'::regclass and polname = 'customer_invoice_leer') !~ 'belongs_to_account' then
    raise exception 'PRUEBA B31 · 4: la política de customer_invoice no ha vuelto a belongs_to_account.';
  end if;
  select count(*) into v_dif from _b31_nueva n full join public.conta_factura_cobro v on v.invoice_id = n.invoice_id
   where (v.estado, v.pendiente, v.de_plataforma) is distinct from (n.estado, n.pendiente, n.de_plataforma);
  if v_dif <> 0 then raise exception 'PRUEBA B31 · 4: después de la vuelta atrás la vista da otra cosa en % facturas.', v_dif; end if;
  if (select valor from _b31 where clave = 'facturas_ve_atras') is distinct from (select valor from _b31 where clave = 'facturas_ve')
     or (select valor from _b31 where clave = 'cobros_ve_atras') is distinct from (select valor from _b31 where clave = 'cobros_ve') then
    raise exception 'PRUEBA B31 · 4: con las políticas de antes el usuario ve otras filas.';
  end if;
  raise notice 'PRUEBA B31 · 4: la vuelta atrás deja la vista, las políticas y lo que se ve como antes.';
end $$;

rollback;
