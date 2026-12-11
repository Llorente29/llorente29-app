-- supabase/migrations/20261211T1045_e9f_recibo_al_dia.sql
--
-- E9f (11/12) · EL RECIBO GUARDADO SE PONE AL DÍA CUANDO CAMBIA LO QUE LO AFECTA. Regla de Julio: un único dato estés
-- donde estés, sin cadáveres. Hasta hoy el estado guardado de cada recibo (conta_recibo_control: devuelto, pagado, sus
-- líneas y su historial) solo lo rehacía conta_recibos_control_igualar en la lectura de la noche y al guardar «Cobrado por
-- otra vía». Los demás caminos que cambian si una cuota está pagada no lo rehacían: K14 en el servidor
-- (conta-banco-agregador) y en la app (Bancos, Tesorería, Conciliar), «pagado por otra vía» de Clientes y cuotas y del
-- portal, lo que escribe GoCardless fuera de la noche, y las correcciones de datos (la 2331 del K14f).
--
-- De raíz: no se rehace en cada camino (siempre queda uno por cubrir), sino donde se ESCRIBE lo que decide si una cuota
-- está pagada. Son las cinco tablas que leen conta_recibos_control_igualar y _conta_cuota_devuelta_pagada:
--   conta_banco_cobro, conta_banco_cobro_recibo, conta_gc_cobro_otra_via, conta_banco_cobro_tarjeta y conta_gc_cobro.
--
--   1. AÑADE _conta_recibos_control_rehacer_desde(empresa, mes): el bucle de conta_recibos_control_rehacer (la 1700), sin
--      la puerta de la persona: conta_recibos_control_igualar tal cual, desde ese mes hasta el mes que viene.
--   2. CAMBIA conta_recibos_control_rehacer (misma firma, con su respaldo): la misma puerta y el bucle de la 1, que ya no
--      está escrito dos veces. Hace y devuelve lo mismo.
--   3. AÑADE _conta_recibos_al_dia_apunta(): disparador de cada fila de las cinco tablas. Apunta, en una tabla temporal de
--      la transacción (pg_temp.conta_e9f_toque, se borra al confirmar), la empresa, la fila, su huella (solo lo que leen
--      igualar y _conta_cuota_devuelta_pagada) y el primer mes de recibo al que puede afectar.
--   4. AÑADE _conta_recibos_al_dia_rehace(): disparador DIFERIDO (al confirmar la transacción, con todo ya escrito). Solo
--      la empresa y los meses tocados, y solo si algo cambió DE VERDAD: una fila que se borra y se vuelve a escribir igual
--      (K14 lo hace con cada entrada en cada pasada) se anula con su huella y no rehace nada. Rehace desde el primer mes
--      tocado (nunca antes de diciembre de 2026, el primero de la lista; noviembre no se toca) hasta el que viene. Si
--      rehacer falla, NO tumba lo que se guardaba (el cobro del banco, la otra vía): lo avisa (encolar_alerta, con la
--      cuenta) y lo arregla la lectura de la noche.
--   5. AÑADE los disparadores en las cinco tablas (e9f_recibos_al_dia_apunta, inmediato; e9f_recibos_al_dia, diferido).
--
-- Medido en producción el 11/12 (solo SELECT): quién escribe en esas tablas, función a función, en el PR. Recibos de
-- diciembre y enero: QBO 224 + 41, la segunda empresa 63 + 10. Filas: conta_gc_cobro 2.541 / 781 / 166, conta_banco_cobro
-- 402 / 10, conta_banco_cobro_recibo 70, otra vía 1, tarjeta 19. Ningún disparador en ellas salvo
-- a31_conta_gc_cobro_devuelto_el (antes de escribir; no lo toca).
-- Al aplicarse no cambia ningún dato ni ningún recibo: actúa en la siguiente escritura. Nada en el camino del pedido.
--
-- cambia: public.conta_recibos_control_rehacer(uuid,text) · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
-- cambia: public.conta_banco_cobro · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
-- cambia: public.conta_banco_cobro_recibo · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
-- cambia: public.conta_gc_cobro_otra_via · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
-- cambia: public.conta_banco_cobro_tarjeta · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
-- cambia: public.conta_gc_cobro · prueba: supabase/staging/sql/20261211_e9f_recibo_al_dia_prueba.sql
--
-- El real lo lanza Julio. Vuelta atrás: supabase/vuelta-atras/20261211T1045_e9f_recibo_al_dia.down.sql

-- 1 · El bucle de rehacer, una sola vez ---------------------------------------------------------------------------------------
create or replace function public._conta_recibos_control_rehacer_desde(p_company uuid, p_mes date)
returns jsonb language plpgsql security definer set search_path = public as $desde$
declare
  v_mes date := date_trunc('month', p_mes)::date;
  v_hasta date;
  v_meses jsonb := '[]'::jsonb;
begin
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  -- Hasta el mes que viene (lo que rehace la lectura de cada noche), y nunca antes del mes pedido.
  v_hasta := greatest(v_mes, (date_trunc('month', (now() at time zone 'Europe/Madrid')::date) + interval '1 month')::date);
  if v_hasta > (v_mes + interval '24 months')::date then raise exception 'Ese mes es demasiado antiguo para rehacerlo de una vez.' using errcode = '22023'; end if;
  while v_mes <= v_hasta loop
    v_meses := v_meses || jsonb_build_array(public.conta_recibos_control_igualar(p_company, to_char(v_mes, 'YYYY-MM')));
    v_mes := (v_mes + interval '1 month')::date;
  end loop;
  return jsonb_build_object('meses', v_meses,
    'frase', (select string_agg(m->>'frase', ' ' order by o) from jsonb_array_elements(v_meses) with ordinality x(m, o)));
end $desde$;
revoke all on function public._conta_recibos_control_rehacer_desde(uuid, date) from public, anon, authenticated;
grant execute on function public._conta_recibos_control_rehacer_desde(uuid, date) to service_role;
comment on function public._conta_recibos_control_rehacer_desde(uuid, date) is
  'E9f · Rehace los recibos (conta_recibo_control) de una empresa desde un mes hasta el mes que viene, con conta_recibos_control_igualar tal cual. Sin puerta: la ponen quienes la llaman (conta_recibos_control_rehacer, la persona; _conta_recibos_al_dia_rehace, el disparador al confirmar).';

-- 2 · Rehacer (la persona): la misma puerta y el bucle de la 1 -------------------------------------------------------------------
select public._respaldar_funcion('public.conta_recibos_control_rehacer(uuid,text)', '20261211T1045_e9f_recibo_al_dia');

create or replace function public.conta_recibos_control_rehacer(p_company uuid, p_mes text)
returns jsonb language plpgsql security definer set search_path = public as $rehacer$
declare
  v_c public.company;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  -- La misma puerta que K14: quien puede casar los cobros del banco de esta empresa puede rehacer sus recibos.
  v_c := public._conta_banco_cobro_empresa(p_company);
  return public._conta_recibos_control_rehacer_desde(v_c.id, (p_mes || '-01')::date);
end $rehacer$;
revoke all on function public.conta_recibos_control_rehacer(uuid, text) from public, anon;
grant execute on function public.conta_recibos_control_rehacer(uuid, text) to authenticated, service_role;
comment on function public.conta_recibos_control_rehacer(uuid, text) is
  'E9b · paso 3 · E9f · Rehace los recibos (conta_recibo_control) de una empresa desde un mes (AAAA-MM) hasta el mes que viene (_conta_recibos_control_rehacer_desde: conta_recibos_control_igualar tal cual). La misma puerta que K14 (_conta_banco_cobro_empresa: administrador de la cuenta, o el servidor). Desde el E9f lo hace solo cada escritura de lo pagado (disparadores e9f_recibos_al_dia); queda para rehacer a mano.';

-- 3 · Apuntar lo que se escribe ---------------------------------------------------------------------------------------------------
create or replace function public._conta_recibos_al_dia_apunta()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $apunta$
declare
  v_filas jsonb[];
  v_f jsonb;
  v_signo int;
  v_empresa uuid;
  v_clave text;
  v_huella text;
  v_mes date;
begin
  if to_regclass('pg_temp.conta_e9f_toque') is null then
    create temp table conta_e9f_toque (company_id uuid not null, tabla text not null, clave text not null, huella text not null, mes date not null, signo int not null)
      on commit drop;
  end if;
  v_filas := case tg_op when 'INSERT' then array[to_jsonb(new)] when 'DELETE' then array[to_jsonb(old)] else array[to_jsonb(old), to_jsonb(new)] end;
  for i in 1 .. array_length(v_filas, 1) loop
    v_f := v_filas[i];
    v_signo := case when tg_op = 'INSERT' or (tg_op = 'UPDATE' and i = 2) then 1 else -1 end;
    v_empresa := (v_f->>'company_id')::uuid;
    if tg_table_name = 'conta_banco_cobro' then
      v_clave := v_f->>'movement_id';
      v_huella := concat_ws('|', v_f->>'estado', v_f->>'party_id', v_f->>'fecha', v_f->>'importe', v_f->>'via', v_f->>'mes');
      -- Su mes y el de las cuotas que paga (su día es el del pago de esas cuotas).
      v_mes := least(coalesce((v_f->>'mes')::date, date_trunc('month', (v_f->>'fecha')::date)::date),
        (select min(date_trunc('month', g.fecha))::date from public.conta_banco_cobro_recibo br
           join public.conta_gc_cobro g on g.company_id = br.company_id and g.gc_id = br.gc_id
          where br.company_id = v_empresa and br.movement_id = (v_f->>'movement_id')::uuid));
    elsif tg_table_name = 'conta_banco_cobro_recibo' then
      v_clave := v_f->>'gc_id';
      v_huella := concat_ws('|', v_f->>'movement_id', v_f->>'importe');
      -- El mes de la cuota que paga y el de la entrada del banco.
      v_mes := least((select date_trunc('month', g.fecha)::date from public.conta_gc_cobro g where g.company_id = v_empresa and g.gc_id = v_f->>'gc_id'),
        (select b.mes from public.conta_banco_cobro b where b.movement_id = (v_f->>'movement_id')::uuid));
    elsif tg_table_name = 'conta_gc_cobro_otra_via' then
      v_clave := v_f->>'gc_id';
      v_huella := concat_ws('|', v_f->>'via', v_f->>'fecha');
      v_mes := least((select date_trunc('month', g.fecha)::date from public.conta_gc_cobro g where g.company_id = v_empresa and g.gc_id = v_f->>'gc_id'),
        date_trunc('month', (v_f->>'fecha')::date)::date);
    elsif tg_table_name = 'conta_banco_cobro_tarjeta' then
      v_clave := concat_ws('|', v_f->>'pagado_en', v_f->>'importe');
      v_huella := concat_ws('|', v_f->>'estado', v_f->>'party_id');
      v_mes := date_trunc('month', ((v_f->>'pagado_en')::timestamptz at time zone 'Europe/Madrid')::date)::date;
    elsif tg_table_name = 'conta_gc_cobro' then
      v_clave := v_f->>'gc_id';
      v_huella := concat_ws('|', v_f->>'estado', v_f->>'importe', v_f->>'fecha', v_f->>'mandato_gc_id', v_f->>'suscripcion_gc_id', v_f->>'descripcion', v_f->>'motivo_es', v_f->>'causa');
      v_mes := date_trunc('month', (v_f->>'fecha')::date)::date;
      -- Un cargo suelto puede pagar una devuelta anterior del mismo mandato y del mismo importe (_conta_cuota_devuelta_pagada).
      if v_f->>'suscripcion_gc_id' is null then
        v_mes := least(v_mes, (select min(date_trunc('month', d.fecha))::date from public.conta_gc_cobro d
          where d.company_id = v_empresa and d.mandato_gc_id = v_f->>'mandato_gc_id' and d.gc_id <> v_f->>'gc_id' and d.fecha < (v_f->>'fecha')::date
            and round(d.importe * 100) = round((v_f->>'importe')::numeric * 100)
            and d.estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled')));
      end if;
    else
      raise exception 'E9f: tabla % sin regla para poner los recibos al día.', tg_table_name;
    end if;
    insert into pg_temp.conta_e9f_toque values (v_empresa, tg_table_name, coalesce(v_clave, ''), coalesce(v_huella, ''),
      coalesce(v_mes, date_trunc('month', (now() at time zone 'Europe/Madrid')::date)::date), v_signo);
  end loop;
  return null;
end $apunta$;
revoke all on function public._conta_recibos_al_dia_apunta() from public, anon, authenticated;
comment on function public._conta_recibos_al_dia_apunta() is
  'E9f · Disparador de cada fila de lo que decide si una cuota está pagada (conta_banco_cobro, conta_banco_cobro_recibo, conta_gc_cobro_otra_via, conta_banco_cobro_tarjeta, conta_gc_cobro): apunta en pg_temp.conta_e9f_toque (de la transacción) la empresa, la fila, su huella y el primer mes de recibo al que afecta. Lo lee _conta_recibos_al_dia_rehace al confirmar.';

-- 4 · Al confirmar: rehacer solo lo que cambió de verdad ------------------------------------------------------------------------
create or replace function public._conta_recibos_al_dia_rehace()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $rehace$
declare
  r record;
  v_desde constant date := date '2026-12-01';
  v_cuenta uuid;
begin
  -- La primera fila diferida lo hace todo y vacía lo apuntado: las demás no encuentran nada.
  if to_regclass('pg_temp.conta_e9f_toque') is null or not exists (select 1 from pg_temp.conta_e9f_toque) then return null; end if;
  if to_regclass('pg_temp.conta_e9f_rehacer') is null then
    create temp table conta_e9f_rehacer (company_id uuid, mes date) on commit drop;
  end if;
  delete from pg_temp.conta_e9f_rehacer where true;  -- safeupdate (PostgREST) para un DELETE sin WHERE
  -- Lo que se borra y se vuelve a escribir igual se anula (huella con suma cero): no cambia nada, no se rehace.
  insert into pg_temp.conta_e9f_rehacer
    select company_id, min(mes) from (
      select company_id, min(mes) mes from pg_temp.conta_e9f_toque group by company_id, tabla, clave, huella having sum(signo) <> 0) x
     group by company_id;
  delete from pg_temp.conta_e9f_toque where true;  -- safeupdate (PostgREST) para un DELETE sin WHERE
  for r in select * from pg_temp.conta_e9f_rehacer order by company_id loop
    begin
      perform public._conta_recibos_control_rehacer_desde(r.company_id, greatest(r.mes, v_desde));
    exception when others then
      -- No tumba lo que se guardaba (el cobro del banco, la otra vía…): se avisa y lo arregla la lectura de la noche.
      raise warning 'E9f: los recibos de la empresa % no se han podido poner al día: %', r.company_id, sqlerrm;
      begin
        select account_id into v_cuenta from public.company where id = r.company_id;
        perform public.encolar_alerta(
          p_kind => 'conta_recibos_al_dia', p_subject => 'Recibos y cobros: un recibo no se ha puesto al día',
          p_message => 'Se ha guardado un cobro, pero los recibos de su empresa no se han podido rehacer en ese momento ('
            || sqlerrm || '). Hasta la lectura de la noche, el estado del recibo puede ir por detrás. Mira «Recibos y cobros» y pulsa «Actualizar».',
          p_debounce_kind => 'conta_recibos_al_dia:' || r.company_id::text, p_debounce_window => interval '1 hour',
          p_account_id => v_cuenta, p_location_id => null, p_brand_id => null, p_severity => null);
      exception when others then
        raise warning 'E9f: tampoco se ha podido encolar el aviso: %', sqlerrm;
      end;
    end;
  end loop;
  delete from pg_temp.conta_e9f_rehacer where true;  -- safeupdate (PostgREST) para un DELETE sin WHERE
  return null;
end $rehace$;
revoke all on function public._conta_recibos_al_dia_rehace() from public, anon, authenticated;
comment on function public._conta_recibos_al_dia_rehace() is
  'E9f · Disparador diferido (al confirmar la transacción): con lo apuntado por _conta_recibos_al_dia_apunta, rehace los recibos de cada empresa tocada desde el primer mes tocado (nunca antes de 2026-12) hasta el que viene (_conta_recibos_control_rehacer_desde), solo si algo cambió de verdad (las huellas que se anulan no cuentan). Si falla, no tumba la escritura: avisa (encolar_alerta) y lo arregla la lectura de la noche.';

-- 5 · Los disparadores, en las cinco tablas ---------------------------------------------------------------------------------------
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro;
create trigger e9f_recibos_al_dia_apunta after insert or update or delete on public.conta_banco_cobro
  for each row execute function public._conta_recibos_al_dia_apunta();
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro;
create constraint trigger e9f_recibos_al_dia after insert or update or delete on public.conta_banco_cobro
  deferrable initially deferred for each row execute function public._conta_recibos_al_dia_rehace();

drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_recibo;
create trigger e9f_recibos_al_dia_apunta after insert or update or delete on public.conta_banco_cobro_recibo
  for each row execute function public._conta_recibos_al_dia_apunta();
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_recibo;
create constraint trigger e9f_recibos_al_dia after insert or update or delete on public.conta_banco_cobro_recibo
  deferrable initially deferred for each row execute function public._conta_recibos_al_dia_rehace();

drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro_otra_via;
create trigger e9f_recibos_al_dia_apunta after insert or update or delete on public.conta_gc_cobro_otra_via
  for each row execute function public._conta_recibos_al_dia_apunta();
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro_otra_via;
create constraint trigger e9f_recibos_al_dia after insert or update or delete on public.conta_gc_cobro_otra_via
  deferrable initially deferred for each row execute function public._conta_recibos_al_dia_rehace();

drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_tarjeta;
create trigger e9f_recibos_al_dia_apunta after insert or update or delete on public.conta_banco_cobro_tarjeta
  for each row execute function public._conta_recibos_al_dia_apunta();
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_tarjeta;
create constraint trigger e9f_recibos_al_dia after insert or update or delete on public.conta_banco_cobro_tarjeta
  deferrable initially deferred for each row execute function public._conta_recibos_al_dia_rehace();

drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro;
create trigger e9f_recibos_al_dia_apunta after insert or update or delete on public.conta_gc_cobro
  for each row execute function public._conta_recibos_al_dia_apunta();
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro;
create constraint trigger e9f_recibos_al_dia after insert or update or delete on public.conta_gc_cobro
  deferrable initially deferred for each row execute function public._conta_recibos_al_dia_rehace();
