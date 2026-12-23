-- supabase/migrations/20261223T2100_8fw50o_dia_por_la_conexion.sql
-- cambia: public.conta_erp10_por_salir · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public._conta_traer_lo_nuevo_conocidos · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public._conta_traer_lo_nuevo · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public._conta_erp10_traida_sola_esta · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_erp10_cambios_comparar · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedad_asientos · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_asiento_por_que_no_borrar · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.journal_entry_anular · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_erp10_lote_apuntar · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_erp10_dias_tpv_libro · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
-- cambia: public.conta_erp10_clientes_tpv · prueba: supabase/staging/sql/20261223_8fw50o_dia_por_la_conexion_prueba.sql
--
-- R16b · UN DÍA DE VENTAS DEL TPV SALE A ERP10 POR LA CONEXIÓN COMO SU LIBRO DE IVA (23/12).
--
-- Un día con facturas con NIF o devoluciones son varias facturas en ERP10 (R16) y la conexión solo sabía mandar una por día: no salía ninguno.
-- Tampoco salía una recibida que reparte el gasto en más de dos cuentas: es el tope del Excel de ERP10, no el de la conexión.
--
--   1 · conta_erp10_envio.partes: las facturas de un día repartido, cada una con su número en ERP10. Se apuntan una a una: si el envío se corta a la
--       mitad, al volver las que ya entraron no se repiten.
--   2 · conta_erp10_dias_tpv_ventas (nueva, solo lee): cuánto vende cada factura del día en cada cuenta, por el canal de cada ticket; y los días que
--       se quedaron a medias, que no pueden ir en el Excel (se duplicarían).
--   3 · _conta_erp10_es_parte (nueva): si un documento de ERP10 es una de esas facturas. La usan los que miran si algo de ERP10 ya está en Sumied
--       (traer lo nuevo, la traída sola, los cambios): sin esto, volverían a entrar como nuevas. Un día del TPV no se compara asiento a asiento en
--       los cambios: en ERP10 son varios asientos (sus facturas, su cobro, sus invitaciones) y en Sumied, uno o dos.
--   4 · conta_erp10_por_salir: una recibida con más de dos cuentas de gasto y un día del TPV con más de cuatro de ventas dejan de estar parados.
--       Lo que no quepa en el Excel lo aparta la pantalla y sale solo por la conexión.
--   5 · conta_asiento_por_que_no_borrar y journal_entry_anular: un día con alguna factura ya en ERP10 no se borra ni se anula en Sumied (al volver a
--       contabilizarlo, sus tickets entrarían dos veces en ERP10).
--   6 · conta_erp10_lote_apuntar: un día que se está pasando por la conexión no se apunta a la vez en el Excel.
--   7 · conta_erp10_dias_tpv_libro y conta_erp10_clientes_tpv: los días que salen con el botón son los del mes y los de antes sin sacar. Las dos solo
--       miraban los del mes: uno atrasado llegaba sin su libro de I.V.A. y salía como una sola factura.
--
-- No toca filas. Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261223T2100_8fw50o_dia_por_la_conexion.down.sql

-- 1 ----------------------------------------------------------------------------------------------------------------------------------------
alter table public.conta_erp10_envio add column if not exists partes jsonb;
comment on column public.conta_erp10_envio.partes is
  'R16b · Las facturas de un día del TPV repartido: [{clase, tpv, numero, total (céntimos), pedida_en, ejercicio, serie, documento, leida, mal}]. Sin documento: se pidió el alta y no se sabe si entró. Nulo en todo lo demás.';

-- 3 ----------------------------------------------------------------------------------------------------------------------------------------
create or replace function public._conta_erp10_es_parte(p_company uuid, p_clave text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_erp10_envio v cross join lateral jsonb_array_elements(v.partes) q
                  where v.company_id = p_company and jsonb_typeof(v.partes) = 'array'
                    and q->>'documento' is not null and concat_ws('|', q->>'ejercicio', btrim(q->>'serie'), q->>'documento') = p_clave)
$$;
comment on function public._conta_erp10_es_parte(uuid, text) is
  'R16b · Si «ejercicio|serie|documento» de ERP10 es una de las facturas de un día del TPV que Sumied mandó repartido (aunque el día se quedara a medias).';
revoke all on function public._conta_erp10_es_parte(uuid, text) from public, anon, authenticated;
grant execute on function public._conta_erp10_es_parte(uuid, text) to service_role;

-- 2 ----------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_dias_tpv_ventas(p_company uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_c public.company; v_r jsonb;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or (auth.uid() is not null and not public.belongs_to_account(v_c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  with d as (
    select t.id, t.entry_id from public.conta_tpv_dia t
     where t.company_id = p_company and t.account_id = v_c.account_id and t.estado = 'contabilizado' and t.entry_id is not null
       -- R16b · Los mismos días que salen: los del mes y los de antes sin sacar.
       and t.dia < (date_trunc('month', p_mes) + interval '1 month')::date
       and (t.dia >= date_trunc('month', p_mes)::date
            or (t.dia >= (select z.desde from public.conta_erp10_salida_empresa z where z.company_id = p_company)
                and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = t.entry_id and p.estado = 'salida')))
  ), sueltas as (
    -- Las que van solas en el libro: con NIF (F1) y devoluciones (R). El resto de los tickets van en la de su serie.
    select distinct v.entry_id, v.invoice_type, v.series, v.number
      from d join public.vat_book_entry v on v.entry_id = d.entry_id and v.account_id = v_c.account_id and v.book = 'issued' and v.voided_at is null
     where v.number_to is null and (v.invoice_type = 'F1' or v.invoice_type like 'R%')
  ), canales as (
    -- La cuenta de cada canal, con la regla con que se contabiliza el día (F03, _conta_tpv_propuesta): la suya y, sin ella, la 700 de la hoja.
    select c.canal, coalesce((select a.code from public.company_account a where a.id = public._conta_tpv_canal_cuenta_de(p_company, c.canal)),
                             (select min(a.code) from public.company_account a where a.company_id = p_company and a.kind = 'template' and a.template_code = '700' and a.status is distinct from 'cerrada')) as cuenta
      from (select distinct coalesce(o.canal, 'local') as canal from d join public.conta_tpv_documento o on o.dia_id = d.id) c
  ), t as (
    select d.entry_id, o.contador, s.invoice_type as tipo, s.number as numero, k.cuenta, sum(i.base) as base
      from d
      join public.conta_tpv_documento o on o.dia_id = d.id and o.account_id = v_c.account_id
      join public.conta_tpv_impuesto i on i.documento_id = o.id
      join canales k on k.canal = coalesce(o.canal, 'local')
      left join sueltas s on s.entry_id = d.entry_id and s.number = o.numero::text and coalesce(s.series, o.contador) = o.contador
     group by 1, 2, 3, 4, 5
  )
  select jsonb_build_object(
    'dias', coalesce((select jsonb_object_agg(z.e, z.filas) from (
        select t.entry_id::text as e, jsonb_agg(jsonb_build_object('tipo', t.tipo, 'serie', t.contador, 'numero', t.numero, 'cuenta', t.cuenta, 'base', t.base)
                                                order by t.contador, t.numero nulls first, t.cuenta) as filas
          from t where t.cuenta is not null group by t.entry_id) z), '{}'::jsonb),
    'tickets', coalesce((select jsonb_object_agg(z.e, z.filas) from (
        -- Cuántos tickets van en la factura de cada serie: con dos tipos de I.V.A., los de sus filas del libro no se pueden sumar.
        select y.entry_id::text as e, jsonb_agg(jsonb_build_object('serie', y.contador, 'tickets', y.n) order by y.contador) as filas
          from (select d.entry_id, o.contador, count(*) as n from d join public.conta_tpv_documento o on o.dia_id = d.id and o.account_id = v_c.account_id
                 where exists (select 1 from public.conta_tpv_impuesto i where i.documento_id = o.id)
                   and not exists (select 1 from sueltas s where s.entry_id = d.entry_id and s.number = o.numero::text and coalesce(s.series, o.contador) = o.contador)
                 group by 1, 2) y group by y.entry_id) z), '{}'::jsonb),
    'aMedias', coalesce((select jsonb_agg(d.entry_id) from d join public.conta_erp10_envio v on v.entry_id = d.entry_id and v.company_id = p_company
                          where (v.estado = 'en_erp10' and v.lote_id is null)   -- dentro, y su cobro (o su apunte) sin terminar
                             or v.estado <> 'en_erp10' and (v.partes is not null or v.alta_pedida_en is not null or (v.estado = 'enviando' and v.cambiado_en > now() - interval '10 minutes'))), '[]'::jsonb)
  ) into v_r;
  return v_r;
end $$;
comment on function public.conta_erp10_dias_tpv_ventas(uuid, date) is
  'R16b · Cuánto vende cada factura de cada día del TPV del mes en cada cuenta (el canal de cada ticket), para mandarla a ERP10; y los días que se quedaron a medias. Solo lee.';
revoke all on function public.conta_erp10_dias_tpv_ventas(uuid, date) from public, anon;
grant execute on function public.conta_erp10_dias_tpv_ventas(uuid, date) to authenticated, service_role;

-- 3, 4 y 5 · Las que cambian, de lo que hay en la base: cada trozo tiene que estar una vez justa ----------------------------------------------
select public._respaldar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public._conta_traer_lo_nuevo_conocidos(uuid,date,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public._conta_erp10_traida_sola_esta(uuid,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_erp10_cambios_comparar(uuid,date,date,jsonb,text[])', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid,date,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_asiento_por_que_no_borrar(uuid)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.journal_entry_anular(uuid,text,date,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_erp10_lote_apuntar(uuid,date,jsonb,jsonb,text)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_erp10_dias_tpv_libro(uuid,date)', '20261223T2100_8fw50o_dia_por_la_conexion');
select public._respaldar_funcion('public.conta_erp10_clientes_tpv(uuid,date,text)', '20261223T2100_8fw50o_dia_por_la_conexion');

do $do$
declare c record; v_def text; v_n int;
begin
  for c in select * from (values
    ('public.conta_erp10_por_salir(uuid,date)',
     $v$             case when lb.entry_id is not null and lb.rec and li.cuentas_base > 2
                  then format('Esta factura reparte el gasto en %s cuentas y ERP10 admite 2 al importar. Métela a mano en ERP10.', li.cuentas_base)
                  when lb.entry_id is not null and not lb.rec and li.cuentas_base > 4$v$,
     $n$             -- R16b: una recibida con más de dos cuentas y un día del TPV con más de cuatro salen por la conexión (en el Excel no caben).
             case when lb.entry_id is not null and not lb.rec and b.source_type <> 'sales_day' and li.cuentas_base > 4$n$),
    ('public._conta_traer_lo_nuevo_conocidos(uuid,date,date)',
     $v$and e.estado = 'en_erp10' and e.cobro_documento is not null
        union all
$v$,
     $n$and e.estado = 'en_erp10' and e.cobro_documento is not null
        union all
        -- R16b · Las facturas de un día repartido, aunque el día se quedara a medias.
        select concat_ws('|', q->>'ejercicio', btrim(q->>'serie'), q->>'documento')
          from public.conta_erp10_envio e cross join lateral jsonb_array_elements(e.partes) q
         where e.company_id = p_company and e.account_id = v_c.account_id and jsonb_typeof(e.partes) = 'array' and q->>'documento' is not null
        union all
$n$),
    ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)',
     $v$       or exists (select 1 from public.conta_erp10_salida_partida p join public.journal_entry j on j.id = p.entry_id
                   where p.company_id = p_company and to_char(j.entry_date, 'YYYY') = left(a->>'fecha', 4)$v$,
     $n$       or public._conta_erp10_es_parte(p_company, concat_ws('|', left(a->>'fecha', 4), btrim(a->>'serie'), a->>'documento'))   -- R16b
       or exists (select 1 from public.conta_erp10_salida_partida p join public.journal_entry j on j.id = p.entry_id
                   where p.company_id = p_company and to_char(j.entry_date, 'YYYY') = left(a->>'fecha', 4)$n$),
    ('public._conta_erp10_traida_sola_esta(uuid,text)',
     $v$      or exists (select 1 from public.conta_erp10_envio v$v$,
     $n$      or public._conta_erp10_es_parte(p_company, p_clave)   -- R16b
      or exists (select 1 from public.conta_erp10_envio v$n$),
    ('public.conta_erp10_cambios_comparar(uuid,date,date,jsonb,text[])',
     $v$         and j.external_program is null
$v$,
     $n$         and j.external_program is null
         and e.dia is not true   -- R16b · un día del TPV son varios asientos en ERP10 (facturas, cobro, invitaciones): no se compara así
$n$),
    ('public.conta_erp10_cuadre_sociedad_asientos(uuid,date,date)',
     $v$v.cobro_documento)) else '[]'::jsonb end
$v$,
     $n$v.cobro_documento)) else '[]'::jsonb end
                               -- R16b · Las demás facturas de un día repartido (la del envío es la de arriba).
                               || coalesce((select jsonb_agg(concat_ws('|', q->>'ejercicio', coalesce(q->>'serie', ''), q->>'documento') order by o)
                                              from jsonb_array_elements(v.partes) with ordinality z(q, o)
                                             where q->>'documento' is not null and (q->>'documento', btrim(q->>'serie')) is distinct from (v.erp10_documento::text, btrim(v.erp10_serie))), '[]'::jsonb)
$n$),
    ('public.conta_asiento_por_que_no_borrar(uuid)',
     $v$  if exists (select 1 from public.external_send s where s.entry_id = v_e.id and s.status in ('enviado', 'enlazado')) then
$v$,
     $n$  -- R16b · Un día del TPV que se quedó a medias: parte de sus facturas ya está en ERP10.
  if exists (select 1 from public.conta_erp10_envio x where x.entry_id = v_e.id and x.partes is not null) then
    return 'Este día de ventas se ha empezado a pasar a ERP10 y puede tener ya facturas allí: si lo borras aquí, al contabilizarlo otra vez se repetirían.';
  end if;
  if exists (select 1 from public.external_send s where s.entry_id = v_e.id and s.status in ('enviado', 'enlazado')) then
$n$),
    ('public.journal_entry_anular(uuid,text,date,text)',
     $v$  -- V01 entrega 2 (Julio, 24/10): el asiento de una factura emitida, o el de
$v$,
     $n$  -- R16b · Un día del TPV con facturas suyas en ERP10: anulado y vuelto a contabilizar, sus tickets entrarían allí dos veces.
  if exists (select 1 from public.conta_erp10_envio x where x.entry_id = v_e.id and x.partes is not null) then
    raise exception 'Este día de ventas se ha empezado a pasar a ERP10 y puede tener ya facturas allí: anularlo aquí no las quita, y al contabilizarlo otra vez se repetirían.' using errcode = '23514';
  end if;
  -- V01 entrega 2 (Julio, 24/10): el asiento de una factura emitida, o el de
$n$),
    ('public.conta_erp10_lote_apuntar(uuid,date,jsonb,jsonb,text)',
     $v$    if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = v_id and p.estado = 'salida') then
$v$,
     $n$    -- R16b · Un día del TPV que está saliendo por la conexión, o que se quedó a medias, no va también en el Excel.
    if exists (select 1 from public.conta_erp10_envio v join public.journal_entry e on e.id = v.entry_id
                where v.entry_id = v_id and e.source_type in ('sales_day', 'sales_day_payment') and v.estado <> 'en_erp10'
                  and (v.partes is not null or v.alta_pedida_en is not null or (v.estado = 'enviando' and v.cambiado_en > now() - interval '10 minutes')))
       -- Con su factura dentro y el cobro sin entrar: la conexión no lo apunta hasta que entran los dos.
       or exists (select 1 from public.conta_dia_cobro k join public.conta_erp10_envio v on v.entry_id = k.factura_entry_id and v.estado = 'en_erp10'
                   where k.factura_entry_id = v_id and k.company_id = v_c.id
                     and not exists (select 1 from public.conta_erp10_envio w where w.entry_id = k.cobro_entry_id and w.estado = 'en_erp10')) then
      raise exception 'El día de ventas %/% se está pasando a ERP10 por la conexión y puede tener ya algo allí: en el Excel se repetiría. Termínalo con el botón. No se apunta nada.',
        (select series from public.journal_entry where id = v_id), (select number from public.journal_entry where id = v_id) using errcode = '23505';
    end if;
    if exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = v_id and p.estado = 'salida') then
$n$),
    ('public.conta_erp10_dias_tpv_libro(uuid,date)',
     $v$       and t.dia >= date_trunc('month', p_mes)::date and t.dia < (date_trunc('month', p_mes) + interval '1 month')::date
$v$,
     $n$       -- R16b · Los mismos días que salen: los del mes y los de antes sin sacar.
       and t.dia < (date_trunc('month', p_mes) + interval '1 month')::date
       and (t.dia >= date_trunc('month', p_mes)::date
            or (t.dia >= (select z.desde from public.conta_erp10_salida_empresa z where z.company_id = p_company)
                and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = t.entry_id and p.estado = 'salida')))
$n$),
    ('public.conta_erp10_clientes_tpv(uuid,date,text)',
     $v$       and d.dia >= date_trunc('month', p_mes)::date and d.dia < (date_trunc('month', p_mes) + interval '1 month')::date
$v$,
     $n$       -- R16b · Los mismos días que salen: los del mes y los de antes sin sacar.
       and d.dia < (date_trunc('month', p_mes) + interval '1 month')::date
       and (d.dia >= date_trunc('month', p_mes)::date
            or (d.dia >= (select z.desde from public.conta_erp10_salida_empresa z where z.company_id = p_company)
                and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = d.entry_id and p.estado = 'salida')))
$n$)) t(que, viejo, nuevo)
  loop
    v_def := pg_get_functiondef(c.que::regprocedure);
    continue when strpos(v_def, 'R16b') > 0;   -- ya pasada
    v_n := (length(v_def) - length(replace(v_def, c.viejo, ''))) / length(c.viejo);
    if v_n <> 1 then raise exception 'R16b: % ha cambiado y no se sabe dónde poner lo suyo (% veces).', c.que, v_n; end if;
    execute replace(v_def, c.viejo, c.nuevo);
  end loop;
end $do$;
