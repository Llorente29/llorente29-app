-- supabase/migrations/20261212T0110_a32_emisor_diciembre.sql
--
-- A32 · El emisor de diciembre (Julio, 06/12) · 2 de 2: «EMITIR LO NUEVO» DEL MES, TANTAS VECES COMO HAGA FALTA.
-- Decisiones de Julio (06/12): (1) un cliente ya facturado en diciembre que paga algo más ese mes lleva OTRA factura de diciembre
-- al cobrarse; (2) en ERP10 todo sigue igual; (4) la pantalla se decide luego. Reglas de QBO: lo cobrado en el mes lleva factura
-- de ese mes; se emite varias veces en el mes (lo que se cobra o se resuelve después); lo ya emitido no se vuelve a revisar.
-- DESDE DICIEMBRE DE 2026 (_conta_qbo_sin_cegid: el mes «2026-12» y los siguientes). Noviembre y antes, exactamente como estaban:
--   · No se pide «retirar de Cegid lo mandado» (conta_factura_sumied_mes): es resto del plan Cegid. Las líneas del mes valen
--     retiradas o no (_conta_qbo_cobrado_de).
--   · No se pide otra vez el visto bueno de QBO del mes entero (conta_factura_visto_bueno) para emitir: lo que se emite es lo que
--     la persona confirma en pantalla («Vas a emitir N facturas … por X €»), guardado en el trabajo (conta_qbo_emision.plan, n, cent).
--   · Un cliente puede tener varias facturas del mismo mes y serie (la clave nueva es de la 0100). Lo que la base impide siempre: un
--     cobro en dos facturas (conta_gc_cobro_factura, clave (empresa, cobro)) y, al emitir, un cobro que ya tiene factura.
--   · El trabajo de emitir sabe qué facturas son SUYAS por sus cobros, no por el cliente (_conta_qbo_emision_quedan,
--     _conta_qbo_emision_hechas, conta_qbo_emision_avance): un segundo trabajo del mes no cuenta lo del primero. Medido en
--     producción el 06/12 con los dos trabajos de noviembre: por cobros da lo mismo que por cliente (58+1 y 203+10, 0 por emitir).
--   · Lo de diciembre se emite también en enero (hasta el día 15, la regla del A20a), con fecha 31/12/2026 y la numeración de
--     2026: el año de la numeración es el del mes que se factura (conta_qbo_emitir, conta_qbo_simplificadas_emitir y el Cegid
--     leído de conta_qbo_emision_pedir). «Una factura de la serie con fecha posterior» se mira dentro del mismo ejercicio
--     (_conta_qbo_fecha_emision): la 2027/1/1 de enero no para lo de diciembre (otra numeración).
--   · «Revisar las facturas»: una línea (cobro) ya facturada no se corrige ni se le marca suplido; lo nuevo de un cliente ya
--     facturado sí se revisa (_conta_qbo_ya_emitida). Hasta noviembre, como era (por cliente).
--   · «Cobros y facturas del mes»: lo por emitir es lo que no tiene factura, aunque el cliente ya tenga otra (conta_qbo_relacion_del_mes).
--     Medido el 06/12: en noviembre no hay ninguna línea así (0), así que noviembre sale igual de las dos formas.
-- La fecha de la factura (sin cambio, regla del A20a): el último día del mes que se factura o, si se emite dentro del mes, el día en
-- que se emite. Diciembre emitido el 10/12 lleva 10/12/2026; emitido del 01/01 al 15/01/2027, 31/12/2026; desde el 16/01, no se emite.
-- Funciones nuevas: _conta_qbo_hoy (el día de hoy en Madrid, en un solo sitio) y _conta_qbo_sin_cegid (desde qué mes).
-- No escribe en ninguna fila de datos (solo los respaldos de las funciones). Nada en el camino del pedido. No toca tablas de Folvy.
--
-- cambia: public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_relacion_del_mes(uuid,date) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_fecha_emision(uuid,text,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_cobrado_de(uuid,text,text,int,text[],boolean) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_ya_emitida() · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_emision_quedan(conta_qbo_emision,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public._conta_qbo_emision_hechas(conta_qbo_emision) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
-- cambia: public.conta_qbo_emision_avance(uuid,text) · prueba: supabase/staging/sql/20261212_a32_emisor_diciembre_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql

set local lock_timeout = '3s';

select public._respaldar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_fecha_emision(uuid,text,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_cobrado_de(uuid,text,text,int,text[],boolean)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_ya_emitida()', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_emision_quedan(public.conta_qbo_emision,text)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public._conta_qbo_emision_hechas(public.conta_qbo_emision)', '20261212T0110_a32_emisor_diciembre');
select public._respaldar_funcion('public.conta_qbo_emision_avance(uuid,text)', '20261212T0110_a32_emisor_diciembre');

-- 1 · Hoy (Madrid) y desde qué mes, en un solo sitio -----------------------------------------------------------------------------
create or replace function public._conta_qbo_hoy()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Madrid')::date
$$;
comment on function public._conta_qbo_hoy() is
  'A32 · El día de hoy en Madrid, el que usan la fecha y el año de las facturas de «Facturar el mes» (un solo sitio).';
revoke all on function public._conta_qbo_hoy() from public, anon, authenticated;

create or replace function public._conta_qbo_sin_cegid(p_mes text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_mes >= '2026-12', false)
$$;
comment on function public._conta_qbo_sin_cegid(text) is
  'A32 (Julio, 06/12) · Desde diciembre de 2026 («2026-12» y siguientes), «Facturar el mes» emite sin el plan Cegid: sin retirar de Cegid, sin visto bueno del mes entero, «Emitir lo nuevo» varias veces y varias facturas de un cliente en el mes. Hasta noviembre, false: como era.';
revoke all on function public._conta_qbo_sin_cegid(text) from public, anon, authenticated;

-- 2 · La fecha con que se emite el mes M en una serie (A20a), con «fecha posterior» dentro del mismo ejercicio ------------------
create or replace function public._conta_qbo_fecha_emision(p_company uuid, p_mes text, p_serie text)
returns date language plpgsql stable security definer set search_path = public as $fecha$
declare
  v_hoy date := public._conta_qbo_hoy();
  v_ini date; v_fin date; v_limite date; v_fecha date; v_num text; v_dia date;
begin
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes va como AAAA-MM.' using errcode = '22023'; end if;
  v_ini := (p_mes || '-01')::date;
  v_fin := (v_ini + interval '1 month' - interval '1 day')::date;
  v_limite := (v_ini + interval '1 month' + interval '15 days')::date;   -- el día 16 del mes siguiente
  if v_hoy >= v_limite then
    raise exception 'Desde el %, lo de % ya no se factura con fecha de %: va a %.', to_char(v_limite, 'DD/MM/YYYY'),
      public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  if v_hoy < v_ini then
    raise exception '% aún no ha empezado: sus facturas no se emiten todavía.', initcap(public._conta_qbo_mes_palabras(v_ini)) using errcode = '23514', hint = 'fecha';
  end if;
  v_fecha := least(v_hoy, v_fin);
  -- Una factura de la serie con fecha posterior: la de Sumied (emitida o anulada) o la de Cegid (leída).
  -- A32 · Dentro del mismo ejercicio (cada año lleva su numeración): en enero, la 2027/1/1 no para lo de diciembre de 2026.
  select i.number_text, i.issue_date into v_num, v_dia from public.customer_invoice i
   where i.company_id = p_company and i.series_code = p_serie and i.status <> 'borrador' and i.issue_date > v_fecha
     and i.fiscal_year = extract(year from v_fecha)::int
   order by i.issue_date, i.number limit 1;
  if v_num is null then
    select f.ejercicio || '/' || f.serie || '/' || f.codigo, to_date(f.fecha_cegid::text, 'YYYYMMDD') into v_num, v_dia from public.conta_cegid_factura f
     where f.company_id = p_company and f.serie = p_serie and f.fecha_cegid > to_char(v_fecha, 'YYYYMMDD')::bigint
       and f.ejercicio = extract(year from v_fecha)::int
     order by f.fecha_cegid, f.codigo limit 1;
  end if;
  if v_num is not null then
    raise exception 'En la serie % ya hay una factura con fecha % (la %): lo de % ya no se factura con fecha de %, va a %.', p_serie,
      to_char(v_dia, 'DD/MM/YYYY'), v_num, public._conta_qbo_mes_palabras(v_ini), split_part(public._conta_qbo_mes_palabras(v_ini), ' ', 1),
      public._conta_qbo_mes_palabras((v_ini + interval '1 month')::date) using errcode = '23514', hint = 'fecha';
  end if;
  return v_fecha;
end $fecha$;

-- 3 · Los cobros de una factura: desde diciembre, la línea del mes vale retirada de Cegid o no -----------------------------------
create or replace function public._conta_qbo_cobrado_de(p_company uuid, p_mes text, p_serie text, p_cliente int, p_cobros text[], p_seco boolean)
returns table (n int, cent bigint) language sql stable security definer set search_path = public as $$
  select (coalesce(a.n, 0) + coalesce(b.n, 0))::int, coalesce(a.cent, 0) + coalesce(b.cent, 0)
    from (select count(*) n, sum(round(i.total * 100))::bigint cent from public.conta_cegid_incidencia i
           where i.company_id = p_company and i.mes = p_mes and i.estado = 'mandada'
             -- A32 · Desde diciembre de 2026, sin «retirar de Cegid».
             and (i.retirada_at is not null or p_seco or public._conta_qbo_sin_cegid(p_mes))
             and i.cliente = p_cliente and i.serie = p_serie and i.gc_cobro_id = any (p_cobros)) a,
         (select count(*) n, sum(k.cent)::bigint cent from public._conta_qbo_contasimple_cobros(p_company, p_mes) k
           where p_serie = '3' and k.porque is null and k.cliente = p_cliente and k.gc_id = any (p_cobros)) b
$$;

-- 4 · Lo ya emitido no se cambia: hasta noviembre, por cliente; desde diciembre, por línea (cobro) --------------------------------
create or replace function public._conta_qbo_ya_emitida() returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text; v_clave text;
begin
  -- A32 · Desde diciembre de 2026 un cliente puede tener varias facturas del mes: lo que no se toca es una línea ya facturada. Lo
  -- nuevo de ese cliente (su revisión, sus correcciones y suplidos) sí, para la factura siguiente.
  if public._conta_qbo_sin_cegid(to_char(new.mes, 'YYYY-MM')) then
    v_clave := to_jsonb(new)->>'clave';
    if v_clave is not null then
      select i.number_text into v_num from public.conta_gc_cobro_factura cf join public.customer_invoice i on i.id = cf.invoice_id
       where cf.company_id = new.company_id and cf.gc_id = v_clave limit 1;
      if v_num is not null then
        raise exception 'Esa línea ya está en una factura emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
      end if;
    end if;
    return new;
  end if;
  select i.number_text into v_num from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
   where m.company_id = new.company_id and m.mes = to_char(new.mes, 'YYYY-MM') and m.serie = new.serie and m.cliente = new.cliente limit 1;
  if v_num is not null then
    raise exception 'La factura de este cliente ya está emitida (la %): ya no se cambia. Para corregirla, se hace una rectificativa.', v_num using errcode = '23514';
  end if;
  return new;
end $$;

-- 5 · El trabajo de emitir: sus facturas son las de SUS cobros (no las del cliente) -----------------------------------------------
create or replace function public._conta_qbo_emision_quedan(p_e public.conta_qbo_emision, p_serie text)
returns jsonb language sql stable security definer set search_path = public as $$
  -- A32 · Una factura del lote queda por emitir si ninguno de sus cobros tiene factura (se emite entera o nada).
  select coalesce(jsonb_agg(f order by o), '[]'::jsonb)
    from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') with ordinality x(f, o)
   where s->>'serie' = p_serie
     and not exists (select 1 from public.conta_gc_cobro_factura cf
                      where cf.company_id = p_e.company_id and cf.gc_id in (select jsonb_array_elements_text(f->'cobros')))
$$;

create or replace function public._conta_qbo_emision_hechas(p_e public.conta_qbo_emision)
returns int language sql stable security definer set search_path = public as $$
  -- A32 · Las del lote emitidas: con sus cobros en una factura de ese mes y serie (no la de prueba).
  select count(*)::int from jsonb_array_elements(p_e.plan->'series') s, jsonb_array_elements(s->'facturas') f
   where exists (select 1 from public.conta_gc_cobro_factura cf join public.conta_factura_sumied_emitida m on m.invoice_id = cf.invoice_id
                  where cf.company_id = p_e.company_id and cf.gc_id in (select jsonb_array_elements_text(f->'cobros'))
                    and m.company_id = p_e.company_id and m.mes = p_e.mes and m.serie = s->>'serie' and not m.prueba)
$$;

create or replace function public.conta_qbo_emision_avance(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; e public.conta_qbo_emision; v_series jsonb := '[]'::jsonb; s jsonb; v_r record; v_hechas int := 0;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into e from public.conta_qbo_emision where company_id = p_company and mes = p_mes order by pedido_en desc limit 1;
  if e.id is null then return jsonb_build_object('estado', 'nada'); end if;
  for s in select * from jsonb_array_elements(e.plan->'series') loop
    -- A32 · Las facturas de ESTE trabajo: las que llevan sus cobros (un segundo trabajo del mes no cuenta lo del primero).
    select count(*) n, min(i.number) primera, max(i.number) ultima, min(i.fiscal_year) anio, coalesce(sum(round(i.total * 100)), 0) cent into v_r
      from public.conta_factura_sumied_emitida m join public.customer_invoice i on i.id = m.invoice_id
     where m.company_id = p_company and m.mes = p_mes and m.serie = s->>'serie' and not m.prueba
       and exists (select 1 from public.conta_gc_cobro_factura cf where cf.company_id = m.company_id and cf.invoice_id = m.invoice_id
                     and cf.gc_id in (select jsonb_array_elements_text(x->'cobros') from jsonb_array_elements(s->'facturas') x));
    v_hechas := v_hechas + v_r.n;
    v_series := v_series || jsonb_build_object('serie', s->>'serie', 'n', jsonb_array_length(s->'facturas'), 'hechas', v_r.n, 'cent', v_r.cent,
      'primera', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.primera end,
      'ultima', case when v_r.n > 0 then v_r.anio || '/' || (s->>'serie') || '/' || v_r.ultima end);
  end loop;
  return jsonb_build_object('id', e.id,
    'estado', case when e.estado = 'pedido' and e.comprobado is null then 'comprobando' when e.estado = 'pedido' then 'emitiendo' else e.estado end,
    'n', e.n, 'cent', e.cent, 'hechas', v_hechas, 'series', v_series, 'texto', e.mensaje, 'motivo', e.motivo,
    'pedido_en', e.pedido_en, 'terminado_en', e.terminado_en, 'segundos', e.segundos, 'por', e.quien_nombre);
end $$;

-- 5 · Las cuatro grandes, con el cambio medido sobre su texto de producción (como la A21b): cada trozo que cambia tiene que estar
--     una sola vez; si no, no se toca nada y para. Si la función ya lleva «A32» (se pasa otra vez), se deja.
do $cambios$
declare
  v_cambios constant text[][] := array[
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$v_hoy date := (now() at time zone 'Europe/Madrid')::date;$a$,
          $a$v_hoy date := public._conta_qbo_hoy();$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026, el año de la numeración es el del mes que se factura, que es el de la fecha de
  -- la factura (_conta_qbo_fecha_emision): lo de diciembre de 2026 se emite también en enero de 2027 (hasta el 15), con fecha
  -- 31/12/2026 y la numeración de 2026. Hasta noviembre, como era: el año de hoy tiene que ser el del mes.
  if public._conta_qbo_sin_cegid(p_mes) then
    v_anio := left(p_mes, 4)::int;
  else
    v_anio := extract(year from v_hoy)::int;
    if v_anio <> left(p_mes, 4)::int then
      raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
    end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
  if v_seco then null;
  elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
  if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
  end if;$a$,
          $a$  -- A32 · Dos emisiones del mismo mes se esperan (el cerrojo del mes, haya o no fila de Cegid).
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:' || p_company::text || ':' || p_mes, 0));
  -- El mes, retirado de Cegid y comprobado. El bloqueo de la fila del mes: dos emisiones (o emitir y volver a mandar) se esperan.
  -- A32 (Julio, 06/12) · Desde diciembre de 2026, no: retirar de Cegid es resto del plan Cegid. Hasta noviembre, como era.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes for update;
    if v_seco then null;
    elsif v_m.retirada_at is null then raise exception 'Antes de emitir, se retira de Cegid lo mandado de %: «Retirar de Cegid y emitir».', p_mes using errcode = '23514'; end if;
    if not v_seco and coalesce(v_m.quedan_en_cegid, 1) <> 0 then
      raise exception 'En Cegid siguen % líneas de % sin retirar: no se emite hasta que no quede ninguna.', coalesce(v_m.quedan_en_cegid, 0), p_mes using errcode = '23514';
    end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
  if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;$a$,
          $a$  -- A32 · Desde diciembre de 2026, «Emitir lo nuevo» no pide otra vez el visto bueno de todo el mes (lo ya emitido no se vuelve a
  -- revisar): lo que se emite es lo que la persona confirma en pantalla (cuántas y por cuánto), guardado en el trabajo.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = p_serie and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie % de %.', p_serie, p_mes using errcode = '23514'; end if;
  end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    if (v_plan->>'vb_id')::uuid <> v_vb.id then$a$,
          $a$    if not public._conta_qbo_sin_cegid(p_mes) and (v_plan->>'vb_id')::uuid <> v_vb.id then$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$    if exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;$a$,
          $a$    -- A32 (Julio, 06/12) · Desde diciembre de 2026, un cliente ya facturado en el mes que paga algo más lleva OTRA factura del mes:
    -- lo que no puede es facturarse dos veces un cobro (abajo, y la clave de conta_gc_cobro_factura). Hasta noviembre, una.
    if not public._conta_qbo_sin_cegid(p_mes)
       and exists (select 1 from public.conta_factura_sumied_emitida where company_id = p_company and mes = p_mes and serie = p_serie and cliente = v_cli) then
      raise exception 'El cliente % ya tiene su factura de la serie % de %.', v_cli, p_serie, p_mes using errcode = '23505';
    end if;$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$        format('una línea retirada de Cegid de %s, de ese cliente y de la serie %s', p_mes, p_serie)$a$,
          $a$        format(case when public._conta_qbo_sin_cegid(p_mes) then 'una línea de %s, de ese cliente y de la serie %s'
                    else 'una línea retirada de Cegid de %s, de ese cliente y de la serie %s' end, p_mes, p_serie)$a$],
    array['public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)',
          $a$  if not p_prueba and v_trabajo is null then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya$a$,
          $a$  -- A32 · Desde diciembre de 2026, sin visto bueno del mes entero: no se compara (lo confirmado es el lote que se pide).
  if not p_prueba and v_trabajo is null and not public._conta_qbo_sin_cegid(p_mes) then
    select count(*), coalesce(sum(round(i.total * 100)), 0) into v_n_ya, v_cent_ya$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$  select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
  if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
    raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026 no se pide retirar nada de Cegid (resto del plan Cegid). Hasta noviembre, como era.
  if not public._conta_qbo_sin_cegid(p_mes) then
    select * into v_m from public.conta_factura_sumied_mes where company_id = p_company and mes = p_mes;
    if v_m.retirada_at is null or coalesce(v_m.quedan_en_cegid, 1) <> 0 then
      raise exception 'Antes de emitir, se retira de Cegid lo mandado de % y se comprueba que no queda nada.', p_mes using errcode = '23514';
    end if;
  end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$    select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
    if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;$a$,
          $a$    -- A32 · Desde diciembre de 2026, «Emitir lo nuevo»: sin visto bueno del mes entero (lo ya emitido no se vuelve a revisar).
    if not public._conta_qbo_sin_cegid(p_mes) then
      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '1' and sustituido_at is null;
      if v_vb.id is null then raise exception 'Falta el visto bueno de QBO de la serie 1 de %.', p_mes using errcode = '23514'; end if;
    end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$      select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
        perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
      end if;$a$,
          $a$      -- A32 · Desde diciembre de 2026, sin visto bueno del mes entero: la serie 3 va con lo que se confirma en pantalla.
      v_vb := null;
      if not public._conta_qbo_sin_cegid(p_mes) then
        select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
        if v_vb.id is null or v_vb.facturas <> (v_cs->>'n')::int or round(v_vb.total * 100) <> (v_cs->>'cent')::bigint then
          perform public.conta_factura_visto_bueno_dar(p_company, (p_mes || '-01')::date, '3', (v_cs->>'cent')::numeric / 100, (v_cs->>'n')::int);
          select * into v_vb from public.conta_factura_visto_bueno where company_id = p_company and mes = (p_mes || '-01')::date and serie = '3' and sustituido_at is null;
        end if;
      end if;$a$],
    array['public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)',
          $a$  v_anio := extract(year from (now() at time zone 'Europe/Madrid'))::int;$a$,
          $a$  -- A32 · Desde diciembre de 2026, el ejercicio de la numeración es el del mes (lo de diciembre, también en enero).
  v_anio := case when public._conta_qbo_sin_cegid(p_mes) then left(p_mes, 4)::int else extract(year from (now() at time zone 'Europe/Madrid'))::int end;$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$v_hoy date := (now() at time zone 'Europe/Madrid')::date;$a$,
          $a$v_hoy date := public._conta_qbo_hoy();$a$],
    array['public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)',
          $a$  v_anio := extract(year from v_hoy)::int;
  if v_anio <> left(p_mes, 4)::int then
    raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
  end if;$a$,
          $a$  -- A32 (Julio, 06/12) · Desde diciembre de 2026, el año de la numeración es el del mes que se factura, que es el de la fecha de
  -- la factura (_conta_qbo_fecha_emision): lo de diciembre de 2026 se emite también en enero de 2027 (hasta el 15), con fecha
  -- 31/12/2026 y la numeración de 2026. Hasta noviembre, como era: el año de hoy tiene que ser el del mes.
  if public._conta_qbo_sin_cegid(p_mes) then
    v_anio := left(p_mes, 4)::int;
  else
    v_anio := extract(year from v_hoy)::int;
    if v_anio <> left(p_mes, 4)::int then
      raise exception 'Hoy es de % y el mes que se factura, de %: no se emite hasta que QBO diga con qué numeración va.', v_anio, left(p_mes, 4) using errcode = '23514', hint = 'anio';
    end if;
  end if;$a$],
    array['public.conta_qbo_relacion_del_mes(uuid,date)',
          $a$       and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente)$a$,
          $a$       and (public._conta_qbo_sin_cegid(v_m) or not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = i.company_id and e.mes = v_m and e.serie = i.serie and e.cliente = i.cliente))$a$],
    array['public.conta_qbo_relacion_del_mes(uuid,date)',
          $a$               and not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = p_company and e.mes = v_m and e.serie = '3' and e.cliente = k.cliente)) x$a$,
          $a$               and (public._conta_qbo_sin_cegid(v_m) or not exists (select 1 from public.conta_factura_sumied_emitida e where e.company_id = p_company and e.mes = v_m and e.serie = '3' and e.cliente = k.cliente))) x$a$]
  ];
  v_def text; v_firma text; v_n int;
begin
  for i in 1 .. array_length(v_cambios, 1) loop
    if v_firma is distinct from v_cambios[i][1] then
      if v_def is not null then execute v_def; end if;
      v_firma := v_cambios[i][1];
      v_def := pg_get_functiondef(v_firma::regprocedure);
      if strpos(v_def, 'A32') > 0 then raise exception 'A32: % ya lleva la A32: no se pasa dos veces.', v_firma; end if;
    end if;
    v_n := (length(v_def) - length(replace(v_def, v_cambios[i][2], ''))) / length(v_cambios[i][2]);
    if v_n <> 1 then raise exception 'A32: % no es la medida (% veces el trozo %, y era 1): no se toca nada.', v_firma, v_n, i; end if;
    v_def := replace(v_def, v_cambios[i][2], v_cambios[i][3]);
  end loop;
  execute v_def;
end $cambios$;

-- 6 · Comprobado al acabar: las cuatro grandes llevan la A32 y noviembre sigue pidiendo lo de antes en su texto.
do $$
begin
  if strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)'::regprocedure), '_conta_qbo_sin_cegid(p_mes)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure), '_conta_qbo_sin_cegid(v_m)') = 0
     or strpos(pg_get_functiondef('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)'::regprocedure), 'Antes de emitir, se retira de Cegid lo mandado') = 0 then
    raise exception 'A32: las funciones no han quedado como se esperaba: no se aplica nada.';
  end if;
end $$;
