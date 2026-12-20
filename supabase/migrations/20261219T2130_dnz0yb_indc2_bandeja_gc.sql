-- supabase/migrations/20261219T2130_dnz0yb_indc2_bandeja_gc.sql
--
-- IND-C2 · Bandeja «Sumied frente a GoCardless» (Julio 19/12 21:06 y 21:10: «muy fiel y al céntimo los conceptos, clientes y
-- cantidades», porque el 04/01 Sumied lanza el cobro de Anny). Especificación: /mnt/project-files/indicadores/cuota_desde_sumied_especificacion.md
-- SOLO AÑADE (una tabla y funciones). No cambia ninguna fila ni función existente. Nada en el camino del pedido.
--
--   conta_gc_bandeja_marca                      · «correcto así»: la marca de una diferencia que una persona ha dado por buena, con motivo.
--                                                 Lleva la huella de las dos cifras: si cambian, la marca deja de valer (se vuelve a ver).
--   _conta_gc_cargo_esperado(linea, mes)        · lo que Sumied cobraría de ESA cuota en un cargo, en céntimos: la MISMA vara que el recibo
--                                                 (precio.ts · aLoQueSeCobra): con precios sin IVA, base + IVA − retención, redondeado línea a línea.
--   conta_gc_bandeja(empresa, mes)              · SOLO LEE. Las diferencias, sin tolerancia (céntimo a céntimo), en seis grupos:
--        gc_sin_cuota · cuota_sin_gc · importe_distinto · periodicidad_distinta · cliente_distinto · concepto_distinto
--        y, por cliente, el total de Sumied frente al total de GoCardless.
--   conta_gc_bandeja_correcto(empresa, grupo, clave, motivo) · da por buena una diferencia (no cambia datos de clientes).
--   conta_gc_bandeja_quitar_marca(empresa, grupo, clave)     · la vuelve a mostrar.
--   conta_gc_bandeja_propuesta(empresa, linea, mes)           · SOLO LEE: el precio que daría EXACTAMENTE lo que cobra GoCardless (base, IVA, retención).
--   conta_gc_bandeja_poner_importe(empresa, linea, mes, base) · lo pone (importe propio) si la persona confirma la misma base que vio; si ningún precio
--                                                              da ese cargo al céntimo, no hace nada.
--   Dar de baja una cuota, añadir una suscripción como cuota y «no contar» usan las de siempre (G01): conta_gestoria_baja_linea,
--   conta_gestoria_linea_desde_gc, conta_gestoria_no_contar. Ninguna cambia nada al aplicarse la migración: solo cuando una persona pulsa.
--   Nada cambia nada en GoCardless. Regla 9: todo filtrado por la cuenta de la empresa. Regla 2: funciones nuevas, ninguna sobrecarga.
-- Vuelta atrás: supabase/vuelta-atras/20261219T2130_dnz0yb_indc2_bandeja_gc.down.sql

create table if not exists public.conta_gc_bandeja_marca (
  company_id  uuid not null references public.company(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  grupo       text not null check (grupo in ('gc_sin_cuota', 'cuota_sin_gc', 'importe_distinto', 'periodicidad_distinta', 'cliente_distinto', 'concepto_distinto')),
  clave       text not null,
  huella      text not null,
  motivo      text not null check (length(btrim(motivo)) >= 3),
  quien       uuid,
  quien_name  text,
  cuando      timestamptz not null default now(),
  primary key (company_id, grupo, clave)
);
comment on table public.conta_gc_bandeja_marca is
  'IND-C2 · Una diferencia de la bandeja «Sumied frente a GoCardless» que una persona dio por buena («correcto así»), con su motivo. clave = id de la suscripción de GoCardless (gc_sin_cuota) o de la cuota (todos los demás). huella = las cifras que se vieron: si cambian, la marca ya no vale.';
create index if not exists conta_gc_bandeja_marca_cuenta_idx on public.conta_gc_bandeja_marca (account_id, company_id);
alter table public.conta_gc_bandeja_marca enable row level security;
revoke all on table public.conta_gc_bandeja_marca from public, anon, authenticated;
grant select on table public.conta_gc_bandeja_marca to authenticated;
drop policy if exists conta_gc_bandeja_marca_leer on public.conta_gc_bandeja_marca;
create policy conta_gc_bandeja_marca_leer on public.conta_gc_bandeja_marca for select to authenticated using (public.belongs_to_account(account_id));

-- Lo que Sumied cobraría de una cuota en UN cargo (céntimos): base + IVA − retención con precios sin IVA; el precio tal cual con IVA incluido.
-- Una anual se mide en su mes de cargo (el mes de su «desde»), del año de p_mes. Null: sin precio (por unidad o sin tarifa).
create or replace function public._conta_gc_cargo_esperado(p_linea uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l public.conta_linea; v_mes date; v_base numeric; v_con_iva boolean; v_iva numeric; v_propia boolean;
  v_ret numeric := 0; v_base_c bigint; v_iva_c bigint := 0; v_ret_c bigint := 0; v_sin_ret boolean;
begin
  select * into l from public.conta_linea where id = p_linea;
  if l.id is null then return null; end if;
  v_mes := case when l.periodo = 'anio'
                then make_date(extract(year from p_mes)::int, extract(month from l.desde)::int, 1)
                else date_trunc('month', p_mes)::date end;
  v_base := public.conta_linea_al_mes(l.id, v_mes);
  if v_base is null then return jsonb_build_object('cent', null); end if;
  select coalesce(a.precios_con_iva, true), coalesce(a.iva_pct, 21), (c.entity_kind = 'self_employed')
    into v_con_iva, v_iva, v_propia
    from public.company c left join public.conta_gestoria_ajustes a on a.company_id = c.id where c.id = l.company_id;
  v_base_c := round(v_base * 100);
  if v_con_iva then
    return jsonb_build_object('cent', v_base_c, 'base_cent', v_base_c, 'iva_cent', 0, 'ret_cent', 0, 'con_iva', true, 'mes_cargo', v_mes);
  end if;
  select coalesce(s.sin_retencion, false) into v_sin_ret from public.conta_servicio s where s.id = l.servicio_id;
  if v_propia and not coalesce(v_sin_ret, false) then
    select coalesce(max(w.rate), 0) into v_ret
      from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.party_id = l.party_id and f.account_id = l.account_id and w.code in ('profesional', 'profesional_inicio');
  end if;
  v_iva_c := round(v_base_c * v_iva / 100);
  v_ret_c := round(v_base_c * v_ret / 100);
  return jsonb_build_object('cent', v_base_c + v_iva_c - v_ret_c, 'base_cent', v_base_c, 'iva_cent', v_iva_c, 'ret_cent', v_ret_c,
                            'iva_pct', v_iva, 'ret_pct', v_ret, 'con_iva', false, 'mes_cargo', v_mes);
end $$;
revoke all on function public._conta_gc_cargo_esperado(uuid, date) from public, anon, authenticated;

-- Un texto para comparar conceptos: sin tildes, en mayúsculas, solo letras y números.
create or replace function public._conta_gc_texto_comparable(p_t text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(upper(translate(coalesce(p_t, ''), 'áéíóúüÁÉÍÓÚÜñÑ', 'aeiouuAEIOUUnN')), '[^A-Z0-9]+', '', 'g')
$$;
revoke all on function public._conta_gc_texto_comparable(text) from public, anon, authenticated;

create or replace function public.conta_gc_bandeja(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_cuenta uuid; v_ini date; v_fin date; v_filas jsonb; v_totales jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_ini := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fin := (v_ini + interval '1 month - 1 day')::date;

  with vivas as (   -- las cuotas vivas del mes (la misma vara que CB1)
    select x.id, x.party_id, x.servicio_id, x.detalle, x.empleado_nombre, x.periodo, x.origen, x.suscripcion_gc_id, x.desde,
           (public._conta_gc_cargo_esperado(x.id, v_ini)) as esp
      from public.conta_linea x
     where x.company_id = p_company and x.account_id = v_cuenta and x.tipo = 'cuota'
       and x.desde <= v_fin and (x.hasta is null or x.hasta >= v_ini) and (x.baja_el is null or x.baja_el >= v_ini)
  ), subs as (       -- las suscripciones de GoCardless activas
    select su.gc_id, su.gc_cliente_id, su.nombre, round(su.importe * 100)::bigint as gc_cent, su.intervalo, su.cada, su.inicio, su.estado as gc_estado,
           g.nombre as gc_cliente, g.party_id as gc_party
      from public.conta_gc_suscripcion su left join public.conta_gc_cliente g on g.company_id = su.company_id and g.gc_id = su.gc_cliente_id
     where su.company_id = p_company and su.account_id = v_cuenta and su.estado in ('active', 'paused')
  ), par as (        -- cada suscripción con su cuota viva (una a una por el índice único) y la que existe aunque no viva
    select s.*, v.id as linea_id, v.party_id as linea_party, v.periodo, v.servicio_id, v.detalle, v.empleado_nombre, v.origen, v.esp,
           (select l2.id from public.conta_linea l2 where l2.company_id = p_company and l2.suscripcion_gc_id = s.gc_id and l2.id is distinct from v.id limit 1) as linea_otra
      from subs s left join vivas v on v.suscripcion_gc_id = s.gc_id
  ), filas as (
    -- 1 · GoCardless cobra y Sumied no tiene cuota viva ese mes
    select 'gc_sin_cuota' as grupo, p.gc_id as clave, coalesce(p.gc_party, null) as party_id, p.gc_cliente as cliente,
           p.nombre as concepto_gc, null::text as concepto_sumied, null::bigint as sumied_cent, p.gc_cent as gc_cent, p.linea_otra as linea_id,
           p.gc_id as suscripcion, jsonb_build_object('intervalo', p.intervalo, 'inicio', p.inicio, 'gc_estado', p.gc_estado, 'linea_acabada', p.linea_otra is not null) as datos
      from par p where p.linea_id is null
    union all
    -- 2 · Sumied tiene una cuota viva y GoCardless no la cobra (sin suscripción, o la suya no está activa)
    select 'cuota_sin_gc', v.id::text, v.party_id, (select pa.name from public.party pa where pa.id = v.party_id),
           null, s.nombre || coalesce(' · ' || nullif(v.detalle, ''), ' · ' || nullif(v.empleado_nombre, '')), (v.esp ->> 'cent')::bigint, null, v.id,
           v.suscripcion_gc_id, jsonb_build_object('origen', v.origen, 'periodo', v.periodo, 'suscripcion_estado',
             (select su.estado from public.conta_gc_suscripcion su where su.company_id = p_company and su.gc_id = v.suscripcion_gc_id))
      from vivas v join public.conta_servicio s on s.id = v.servicio_id
     where not exists (select 1 from subs z where z.gc_id = v.suscripcion_gc_id)
    union all
    -- 3 · Los dos cobran y el importe de UN cargo no es el mismo (céntimo a céntimo: sin tolerancia)
    select 'importe_distinto', p.linea_id::text, p.linea_party, (select pa.name from public.party pa where pa.id = p.linea_party),
           p.nombre, sv.nombre || coalesce(' · ' || nullif(p.detalle, ''), ' · ' || nullif(p.empleado_nombre, '')), (p.esp ->> 'cent')::bigint, p.gc_cent, p.linea_id, p.gc_id,
           p.esp || jsonb_build_object('gc_estado', p.gc_estado, 'dif_cent', (p.esp ->> 'cent')::bigint - p.gc_cent,
             'gc_sin_retencion', coalesce((p.esp ->> 'ret_cent')::bigint, 0) > 0
               and (p.esp ->> 'base_cent')::bigint + (p.esp ->> 'iva_cent')::bigint = p.gc_cent)
      from par p join public.conta_servicio sv on sv.id = p.servicio_id
     where p.linea_id is not null and (p.esp ->> 'cent') is not null and (p.esp ->> 'cent')::bigint <> p.gc_cent
    union all
    -- 3b · Los dos cobran y la cuota no tiene precio
    select 'importe_distinto', p.linea_id::text, p.linea_party, (select pa.name from public.party pa where pa.id = p.linea_party),
           p.nombre, sv.nombre || coalesce(' · ' || nullif(p.detalle, ''), ' · ' || nullif(p.empleado_nombre, '')), null, p.gc_cent, p.linea_id, p.gc_id,
           jsonb_build_object('sin_precio', true)
      from par p join public.conta_servicio sv on sv.id = p.servicio_id
     where p.linea_id is not null and (p.esp ->> 'cent') is null
    union all
    -- 4 · La cadencia no es la misma (mensual frente a anual)
    select 'periodicidad_distinta', p.linea_id::text, p.linea_party, (select pa.name from public.party pa where pa.id = p.linea_party),
           p.nombre, sv.nombre, (p.esp ->> 'cent')::bigint, p.gc_cent, p.linea_id, p.gc_id,
           jsonb_build_object('sumied', p.periodo, 'gocardless', p.intervalo, 'cada', p.cada)
      from par p join public.conta_servicio sv on sv.id = p.servicio_id
     where p.linea_id is not null
       and ((p.periodo = 'anio' and not (p.intervalo = 'yearly' and p.cada = 1)) or (p.periodo = 'mes' and not (p.intervalo = 'monthly' and p.cada = 1)))
    union all
    -- 5 · El cliente: la ficha de la cuota no es la del pagador de GoCardless (salvo «paga por» decidido)
    select 'cliente_distinto', p.linea_id::text, p.linea_party, (select pa.name from public.party pa where pa.id = p.linea_party),
           p.nombre, sv.nombre, (p.esp ->> 'cent')::bigint, p.gc_cent, p.linea_id, p.gc_id,
           jsonb_build_object('paga_ficha', p.gc_party, 'paga_nombre', (select pa.name from public.party pa where pa.id = p.gc_party), 'gc_cliente', p.gc_cliente)
      from par p join public.conta_servicio sv on sv.id = p.servicio_id
     where p.linea_id is not null and p.gc_party is not null and p.gc_party <> p.linea_party
       and not exists (select 1 from public.conta_cobro_paga_por pp where pp.company_id = p_company and pp.party_id = p.linea_party and pp.paga_party_id = p.gc_party)
    union all
    -- 6 · El concepto: lo que dice GoCardless no contiene ni el servicio ni el detalle de la cuota
    select 'concepto_distinto', p.linea_id::text, p.linea_party, (select pa.name from public.party pa where pa.id = p.linea_party),
           p.nombre, sv.nombre || coalesce(' · ' || nullif(p.detalle, ''), ' · ' || nullif(p.empleado_nombre, '')), (p.esp ->> 'cent')::bigint, p.gc_cent, p.linea_id, p.gc_id,
           '{}'::jsonb
      from par p join public.conta_servicio sv on sv.id = p.servicio_id
     where p.linea_id is not null
       and public._conta_gc_texto_comparable(p.nombre) not like '%' || public._conta_gc_texto_comparable(sv.nombre) || '%'
       and (nullif(public._conta_gc_texto_comparable(coalesce(nullif(p.detalle, ''), p.empleado_nombre)), '') is null
            or public._conta_gc_texto_comparable(p.nombre) not like '%' || public._conta_gc_texto_comparable(coalesce(nullif(p.detalle, ''), p.empleado_nombre)) || '%')
  ), marcadas as (
    select f.*,
           coalesce(m.motivo, case when f.grupo = 'gc_sin_cuota' then d.motivo end) as marca_motivo,
           coalesce(m.quien_name, case when f.grupo = 'gc_sin_cuota' then d.quien_name end) as marca_quien,
           coalesce(m.cuando, case when f.grupo = 'gc_sin_cuota' then d.cuando end) as marca_cuando,
           (f.grupo = 'gc_sin_cuota' and d.id is not null) as es_no_contar,
           md5(coalesce(f.sumied_cent::text, '') || '|' || coalesce(f.gc_cent::text, '') || '|' || coalesce(f.concepto_gc, '') || '|' || coalesce(f.concepto_sumied, '')
               || '|' || coalesce(f.datos ->> 'paga_ficha', '') || '|' || coalesce(f.datos ->> 'sumied', '') || '|' || coalesce(f.datos ->> 'gocardless', '')) as huella
      from filas f left join public.conta_gc_bandeja_marca m on m.company_id = p_company and m.grupo = f.grupo and m.clave = f.clave
      left join lateral (select x.id, coalesce(x.motivo, 'Es una baja: no se cuenta') as motivo, x.quien_name, x.cuando from public.conta_gestoria_decision x
                          where x.company_id = p_company and x.tipo = 'no_contar' and x.suscripcion_gc_id = f.clave
                          order by x.cuando desc limit 1) d on f.grupo = 'gc_sin_cuota'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'grupo', m.grupo, 'clave', m.clave, 'party_id', m.party_id, 'cliente', m.cliente,
           'concepto_gc', m.concepto_gc, 'concepto_sumied', m.concepto_sumied,
           'sumied_cent', m.sumied_cent, 'gc_cent', m.gc_cent, 'linea_id', m.linea_id, 'suscripcion', m.suscripcion, 'datos', m.datos,
           'huella', m.huella,
           'correcto', m.es_no_contar or (m.marca_motivo is not null and exists (select 1 from public.conta_gc_bandeja_marca k where k.company_id = p_company and k.grupo = m.grupo and k.clave = m.clave and k.huella = m.huella)),
           'marca_motivo', m.marca_motivo, 'marca_quien', m.marca_quien, 'marca_cuando', m.marca_cuando)
         order by m.grupo, m.cliente nulls last, m.clave), '[]'::jsonb)
    into v_filas from marcadas m;

  -- El total por cliente (ficha): lo que Sumied cobraría de sus cuotas enlazadas a una suscripción activa, frente a lo que cobra GoCardless.
  with vivas as (
    select x.id, x.party_id, x.suscripcion_gc_id, (public._conta_gc_cargo_esperado(x.id, v_ini) ->> 'cent')::bigint as esp
      from public.conta_linea x
     where x.company_id = p_company and x.account_id = v_cuenta and x.tipo = 'cuota'
       and x.desde <= v_fin and (x.hasta is null or x.hasta >= v_ini) and (x.baja_el is null or x.baja_el >= v_ini)
  ), subs as (
    select su.gc_id, round(su.importe * 100)::bigint as gc_cent, g.party_id as gc_party
      from public.conta_gc_suscripcion su left join public.conta_gc_cliente g on g.company_id = su.company_id and g.gc_id = su.gc_cliente_id
     where su.company_id = p_company and su.account_id = v_cuenta and su.estado in ('active', 'paused')
  ), por_ficha as (
    select coalesce(v.party_id, s.gc_party) as party_id,
           coalesce(sum(v.esp) filter (where v.esp is not null), 0)::bigint as sumied_cent,
           coalesce(sum(s.gc_cent), 0)::bigint as gc_cent,
           count(v.id) as cuotas, count(s.gc_id) as suscripciones
      from subs s full join vivas v on v.suscripcion_gc_id = s.gc_id
     group by coalesce(v.party_id, s.gc_party)
  )
  select jsonb_build_object(
           'fichas', (select count(*) from por_ficha),
           'sumied_cent', (select coalesce(sum(sumied_cent), 0) from por_ficha),
           'gc_cent', (select coalesce(sum(gc_cent), 0) from por_ficha),
           'distintas', coalesce((select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'cliente', (select pa.name from public.party pa where pa.id = f.party_id),
                      'sumied_cent', f.sumied_cent, 'gc_cent', f.gc_cent, 'cuotas', f.cuotas, 'suscripciones', f.suscripciones, 'dif_cent', f.sumied_cent - f.gc_cent)
                      order by abs(f.sumied_cent - f.gc_cent) desc, f.party_id)
                      from por_ficha f where f.sumied_cent <> f.gc_cent), '[]'::jsonb))
    into v_totales;

  return jsonb_build_object('mes', p_mes, 'empresa', p_company, 'filas', v_filas, 'totales', v_totales);
end $$;

-- «Correcto así»: no cambia datos de clientes; solo recuerda que una persona miró esta diferencia y la dio por buena (con las cifras que vio).
create or replace function public.conta_gc_bandeja_correcto(p_company uuid, p_mes text, p_grupo text, p_clave text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_fila jsonb; v_quien text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Di por qué está bien así (3 letras como mínimo).' using errcode = '22023'; end if;
  select f into v_fila from jsonb_array_elements(public.conta_gc_bandeja(p_company, p_mes) -> 'filas') f
   where f ->> 'grupo' = p_grupo and f ->> 'clave' = p_clave limit 1;
  if v_fila is null then raise exception 'Esa diferencia ya no está en la bandeja: recarga.' using errcode = 'P0002'; end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  insert into public.conta_gc_bandeja_marca (company_id, account_id, grupo, clave, huella, motivo, quien, quien_name)
  values (p_company, v_cuenta, p_grupo, p_clave, v_fila ->> 'huella', btrim(p_motivo), auth.uid(), v_quien)
  on conflict (company_id, grupo, clave) do update set huella = excluded.huella, motivo = excluded.motivo, quien = excluded.quien, quien_name = excluded.quien_name, cuando = now();
  return jsonb_build_object('frase', format('Queda como correcto así: %s. Motivo: %s. Si cambian las cifras, volverá a salir.', coalesce(v_fila ->> 'cliente', v_fila ->> 'concepto_gc', ''), btrim(p_motivo)));
end $$;

create or replace function public.conta_gc_bandeja_quitar_marca(p_company uuid, p_grupo text, p_clave text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform public._conta_cobro_arreglo_puede(p_company);
  delete from public.conta_gc_bandeja_marca where company_id = p_company and grupo = p_grupo and clave = p_clave;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Esa diferencia no estaba marcada.' using errcode = 'P0002'; end if;
  return jsonb_build_object('frase', 'La diferencia vuelve a verse como pendiente.');
end $$;

-- La propuesta para igualar una cuota con lo que cobra GoCardless (interna, solo lee): el precio (base si la empresa tiene precios sin IVA)
-- que da EXACTAMENTE el cargo de GoCardless con el IVA y la retención de la cuota. Si ninguno lo da: sin propuesta.
create or replace function public._conta_gc_propuesta(p_linea uuid, p_mes date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  l public.conta_linea; v_su public.conta_gc_suscripcion; v_esp jsonb; v_gc bigint; v_base bigint; v_b bigint; v_ok bigint;
  v_iva numeric; v_ret numeric := 0; v_con_iva boolean; v_antes numeric; v_propia boolean; v_sin_ret boolean; v_mes_cargo date;
begin
  select * into l from public.conta_linea where id = p_linea;
  if l.id is null then return null; end if;
  select * into v_su from public.conta_gc_suscripcion where company_id = l.company_id and gc_id = l.suscripcion_gc_id and estado in ('active', 'paused');
  if v_su.gc_id is null then return jsonb_build_object('hay', false, 'porque', 'Esa cuota no tiene una suscripción en GoCardless con la que igualarla.'); end if;
  if l.periodo = 'unidad' then return jsonb_build_object('hay', false, 'porque', 'Una cuota por unidad no se iguala con un importe: mira su tarifa.'); end if;
  -- La cadencia ha de ser la misma: igualar una mensual con una anual (o al revés) cobraría 12 veces o una.
  if not ((l.periodo = 'mes' and v_su.intervalo = 'monthly' and v_su.cada = 1) or (l.periodo = 'anio' and v_su.intervalo = 'yearly' and v_su.cada = 1)) then
    return jsonb_build_object('hay', false, 'porque', 'La cuota y la suscripción no tienen la misma cadencia (mensual / anual): arréglalo antes en la ficha.');
  end if;
  -- Sin precio propio, el precio sale de una tarifa: si alguna es anual y la cuota es mensual, el importe no se puede igualar sin cambiar la cadencia.
  if l.importe_propio is null and exists (select 1 from public.conta_tarifa t where t.company_id = l.company_id and t.servicio_id = l.servicio_id and t.periodo = 'anio') and l.periodo = 'mes' then
    return jsonb_build_object('hay', false, 'porque', 'El precio de esta cuota viene de una tarifa anual: mira su tarifa en la ficha.');
  end if;
  v_gc := round(v_su.importe * 100);
  v_esp := public._conta_gc_cargo_esperado(l.id, p_mes);
  v_mes_cargo := coalesce((v_esp ->> 'mes_cargo')::date, date_trunc('month', p_mes)::date);
  v_antes := public.conta_linea_al_mes(l.id, v_mes_cargo);
  select coalesce(a.precios_con_iva, true), coalesce(a.iva_pct, 21), (c.entity_kind = 'self_employed') into v_con_iva, v_iva, v_propia
    from public.company c left join public.conta_gestoria_ajustes a on a.company_id = c.id where c.id = l.company_id;
  if v_con_iva then
    return jsonb_build_object('hay', true, 'base_cent', v_gc, 'iva_cent', 0, 'ret_cent', 0, 'cargo_cent', v_gc, 'antes_cent', case when v_antes is null then null else round(v_antes * 100) end, 'con_iva', true);
  end if;
  -- La retención la dice la ficha, con o sin precio todavía.
  select coalesce(s.sin_retencion, false) into v_sin_ret from public.conta_servicio s where s.id = l.servicio_id;
  if v_propia and not coalesce(v_sin_ret, false) then
    select coalesce(max(w.rate), 0) into v_ret from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
     where f.party_id = l.party_id and f.account_id = l.account_id and w.code in ('profesional', 'profesional_inicio');
  end if;
  v_base := round(v_gc / (1 + (v_iva - v_ret) / 100));
  for v_b in v_base - 3 .. v_base + 3 loop
    if v_b + round(v_b * v_iva / 100) - round(v_b * v_ret / 100) = v_gc then v_ok := v_b; exit; end if;
  end loop;
  if v_ok is null then
    return jsonb_build_object('hay', false, 'porque', format('Ningún precio da exactamente %s con el IVA (%s %%) y la retención (%s %%) de esta cuota.', public._conta_gestoria_euros(v_gc / 100.0), v_iva, v_ret));
  end if;
  -- Si GoCardless cobra justo base + IVA sin restar la retención que la ficha dice que lleva, lo que falla es la retención, no el precio: no se inventa una base.
  if v_ret > 0 and v_antes is not null and round(v_antes * 100) + round(round(v_antes * 100) * v_iva / 100) = v_gc then
    return jsonb_build_object('hay', false, 'porque', 'GoCardless cobra el precio con IVA y sin la retención que lleva la ficha: revisa la retención (o si el servicio es «sin retención») en vez de cambiar el precio.');
  end if;
  return jsonb_build_object('hay', true, 'base_cent', v_ok, 'iva_cent', round(v_ok * v_iva / 100), 'ret_cent', round(v_ok * v_ret / 100), 'iva_pct', v_iva, 'ret_pct', v_ret,
                            'cargo_cent', v_gc, 'antes_cent', case when v_antes is null then null else round(v_antes * 100) end, 'con_iva', false);
end $$;
revoke all on function public._conta_gc_propuesta(uuid, date) from public, anon, authenticated;

create or replace function public.conta_gc_bandeja_propuesta(p_company uuid, p_linea uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_cuenta)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_linea where id = p_linea and company_id = p_company and account_id = v_cuenta) then
    raise exception 'Esa cuota no es de esta empresa.' using errcode = 'P0002';
  end if;
  return public._conta_gc_propuesta(p_linea, to_date(p_mes || '-01', 'YYYY-MM-DD'));
end $$;

-- Poner el precio de la cuota para que dé EXACTAMENTE lo que cobra GoCardless en un cargo (cambia lo que Sumied cobra de esa cuota).
-- La persona ha visto la propuesta (conta_gc_bandeja_propuesta) y la confirma con su base: si no es la misma que se calcula ahora, no se hace.
create or replace function public.conta_gc_bandeja_poner_importe(p_company uuid, p_linea uuid, p_mes text, p_base_cent bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_ini date; l public.conta_linea; v_p jsonb; v_quien text; v_cliente text;
begin
  v_cuenta := public._conta_cobro_arreglo_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  v_ini := to_date(p_mes || '-01', 'YYYY-MM-DD');
  select * into l from public.conta_linea where id = p_linea and company_id = p_company and account_id = v_cuenta;
  if l.id is null then raise exception 'Esa cuota no es de esta empresa.' using errcode = 'P0002'; end if;
  v_p := public._conta_gc_propuesta(l.id, v_ini);
  if not coalesce((v_p ->> 'hay')::boolean, false) then raise exception '%', coalesce(v_p ->> 'porque', 'No hay propuesta.') using errcode = 'P0001'; end if;
  if (v_p ->> 'base_cent')::bigint is distinct from p_base_cent then
    raise exception 'La propuesta ha cambiado desde que la viste: vuelve a abrirla.' using errcode = 'P0001';
  end if;
  if (v_p ->> 'antes_cent')::bigint is not distinct from p_base_cent and l.importe_propio is not null then raise exception 'La cuota ya tiene ese precio.' using errcode = 'P0001'; end if;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  update public.conta_linea set importe_propio = p_base_cent / 100.0, updated_at = now(), updated_by_name = v_quien where id = l.id;
  select name into v_cliente from public.party where id = l.party_id;
  return jsonb_build_object('id', l.id, 'frase', format('Hecho: la cuota de %s pasa de %s a %s (con su IVA y su retención da %s por cargo, igual que GoCardless). Queda en el historial de la cuota.',
    coalesce(v_cliente, 'este cliente'), coalesce(public._conta_gestoria_euros((v_p ->> 'antes_cent')::numeric / 100), 'sin precio'), public._conta_gestoria_euros(p_base_cent / 100.0),
    public._conta_gestoria_euros((v_p ->> 'cargo_cent')::numeric / 100)));
end $$;

revoke all on function public.conta_gc_bandeja(uuid, text) from public, anon;
grant execute on function public.conta_gc_bandeja(uuid, text) to authenticated, service_role;
revoke all on function public.conta_gc_bandeja_correcto(uuid, text, text, text, text) from public, anon;
grant execute on function public.conta_gc_bandeja_correcto(uuid, text, text, text, text) to authenticated, service_role;
revoke all on function public.conta_gc_bandeja_quitar_marca(uuid, text, text) from public, anon;
grant execute on function public.conta_gc_bandeja_quitar_marca(uuid, text, text) to authenticated, service_role;
revoke all on function public.conta_gc_bandeja_propuesta(uuid, uuid, text) from public, anon;
grant execute on function public.conta_gc_bandeja_propuesta(uuid, uuid, text) to authenticated, service_role;
revoke all on function public.conta_gc_bandeja_poner_importe(uuid, uuid, text, bigint) from public, anon;
grant execute on function public.conta_gc_bandeja_poner_importe(uuid, uuid, text, bigint) to authenticated, service_role;
