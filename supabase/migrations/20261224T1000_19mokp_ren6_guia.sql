-- supabase/migrations/20261224T1000_19mokp_ren6_guia.sql
--
-- REN6 · LA GUÍA DE LA CAMPAÑA (Julio, 24/12: «que me dijera qué tengo que hacer, que supiera cuáles son potenciales clientes y cuáles son
-- confirmados, que me presentara los datos que ha extraído de Sumied»).
--   1. conta_renta_confirmada: el cliente ha dicho que se la hagamos. Una fila por declaración confirmada; sin fila, es potencial. Va aparte de la
--      declaración porque tocarla marca su pre-renta como vieja, y confirmar no cambia ningún dato.
--   2. conta_renta_confirmar: marcarlo o quitarlo, de una o de muchas.
--   3. conta_renta_sabe: por cada declaración, lo que Sumied ya sabe del cliente (su ficha, su familia, sus empresas, la del año anterior) y lo que ya
--      hay apuntado. Solo lee. La fecha de nacimiento de la ficha es un campo sensible: sale solo a quien ya la ve en ella.
--   4. conta_renta_conocidos: quién repite. A quién se le facturó una renta en los dos últimos años (por las líneas de las facturas de Cegid; la de 2025 se
--      factura en 2026) y de quién está guardada la del año anterior (conta_renta_anterior, REN5). Cliente nulo: no tiene ficha en Sumied. No devuelve
--      ningún importe de factura.
-- Va detrás de REN5 (20261224T0915): lee su tabla.
-- Solo añade. No cambia ninguna fila. Nada en el camino del pedido; no toca facturación ni cobros. No manda nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1000_19mokp_ren6_guia.down.sql

do $$ begin
  if to_regclass('public.conta_renta_anterior') is null then raise exception 'REN6: falta REN5 (20261224T0915), que crea conta_renta_anterior. Va antes.'; end if;
end $$;

create table if not exists public.conta_renta_confirmada (
  declaracion_id uuid primary key references public.conta_renta_declaracion(id) on delete cascade,
  -- Sin apuntar a accounts: la cuenta ya la ata la declaración, y así ni ponerla ni quitarla cierra accounts.
  account_id uuid not null,
  confirmada_por uuid default auth.uid(),
  confirmada_at timestamptz not null default clock_timestamp()
);
comment on table public.conta_renta_confirmada is 'REN6 · El cliente ha confirmado que el despacho le hace esta renta. Sin fila, es un cliente potencial.';
create index if not exists conta_renta_confirmada_cuenta_idx on public.conta_renta_confirmada (account_id);
alter table public.conta_renta_confirmada enable row level security;
drop policy if exists conta_renta_confirmada_cuenta on public.conta_renta_confirmada;
create policy conta_renta_confirmada_cuenta on public.conta_renta_confirmada for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])) with check (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_confirmada;
create policy renta_quien on public.conta_renta_confirmada as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
revoke all on public.conta_renta_confirmada from public, anon, authenticated;
grant select on public.conta_renta_confirmada to authenticated;
grant all on public.conta_renta_confirmada to service_role;

-- Devuelve cuántas han cambiado.
create or replace function public.conta_renta_confirmar(p_cuenta uuid, p_declaraciones uuid[], p_si boolean) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare v_n integer;
begin
  perform public._conta_renta_exigir(p_cuenta);
  if p_si is null or coalesce(cardinality(p_declaraciones), 0) = 0 then raise exception 'RENTA · elige al menos una renta.' using errcode = '22023'; end if;
  if cardinality(p_declaraciones) > 1000 then raise exception 'RENTA · como mucho 1.000 de una vez.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_declaraciones) x where not exists (select 1 from public.conta_renta_declaracion d where d.id = x and d.account_id = p_cuenta)) then
    raise exception 'RENTA · una de las rentas no es de este despacho.' using errcode = '42501';
  end if;
  if p_si then
    insert into public.conta_renta_confirmada (declaracion_id, account_id) select distinct x, p_cuenta from unnest(p_declaraciones) x
    on conflict (declaracion_id) do nothing;
  else
    delete from public.conta_renta_confirmada c where c.account_id = p_cuenta and c.declaracion_id = any (p_declaraciones);
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Lo que se enseña de la del año anterior.
create or replace function public._conta_renta_anterior_resumen(a public.conta_renta_anterior) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('estado', 'presentada', 'modalidad', coalesce(a.datos ->> 'modalidad', 'individual'), 'resultado_cents', a.resultado_cents,
    'casas', case when jsonb_typeof(a.datos -> 'casas') = 'array' then jsonb_array_length(a.datos -> 'casas') else 0 end)
$$;
revoke all on function public._conta_renta_anterior_resumen(public.conta_renta_anterior) from public, anon, authenticated;

create or replace function public.conta_renta_sabe(p_cuenta uuid, p_ejercicio integer)
returns table (declaracion_id uuid, confirmada_at timestamptz, nacimiento date, nacimiento_ficha date, provincia text, codigo_postal text,
               conyuges text[], sociedades jsonb, ano_antes jsonb, origenes jsonb, apoderado boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_sensibles boolean;
begin
  perform public._conta_renta_exigir(p_cuenta);
  v_sensibles := public._conta_crm_ve_sensibles(p_cuenta);
  return query
    select d.id, k.confirmada_at, t.fecha_nacimiento,
           case when v_sensibles and (f.datos ->> 'fecha_nacimiento') ~ '^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d)$' then (f.datos ->> 'fecha_nacimiento')::date
                when v_sensibles and (f.datos ->> 'fecha_nacimiento') ~ '^(19|20)\d\d-(0[13-9]|1[0-2])-30$' then (f.datos ->> 'fecha_nacimiento')::date
                when v_sensibles and (f.datos ->> 'fecha_nacimiento') ~ '^(19|20)\d\d-(0[13578]|1[02])-31$' then (f.datos ->> 'fecha_nacimiento')::date end,
           coalesce(nullif(btrim(q.fiscal_province), ''), nullif(btrim(e.provincia), '')), coalesce(nullif(btrim(q.fiscal_postal_code), ''), nullif(btrim(e.cp), '')),
           coalesce(y.nombres, '{}'::text[]), coalesce(s.lista, '[]'::jsonb), coalesce(a.antes, b.antes), coalesce(o.origenes, '{}'::jsonb),
           exists (select 1 from public.conta_cyn_apoderamiento z where z.account_id = p_cuenta and z.party_id = d.titular_party_id and z.organismo = 'aeat' and z.para = 'tramites'
                      and z.estado = 'vigente' and (z.hasta is null or z.hasta >= (now() at time zone 'Europe/Madrid')::date))
      from public.conta_renta_declaracion d
      left join public.conta_renta_confirmada k on k.declaracion_id = d.id
      left join lateral (select x.fecha_nacimiento from public.conta_renta_persona x where x.declaracion_id = d.id and x.papel = 'declarante' order by x.orden, x.creado_at limit 1) t on true
      left join public.conta_crm_cliente_dato f on f.party_id = d.titular_party_id and f.account_id = d.account_id
      left join public.customer_fiscal q on q.party_id = d.titular_party_id and q.account_id = d.account_id
      left join lateral (select coalesce(nullif(btrim(c.fiscal_province), ''), x.erp10 ->> 'provincia') provincia, c.fiscal_postal_code cp from public.conta_despacho_empresa x
                           left join public.company c on c.id = x.company_id and c.account_id = x.account_id
                          where x.account_id = d.account_id and x.party_id = d.titular_party_id order by x.creado_en limit 1) e on true
      left join lateral (select array_agg(distinct w.nombre) nombres from (
                           select coalesce(p.name, r.con_nombre) nombre from public.conta_crm_relacion r left join public.party p on p.id = r.con_party and p.account_id = r.account_id
                            where r.account_id = d.account_id and r.party_id = d.titular_party_id and r.papel = 'conyuge' and r.estado = 'confirmada' and r.borrado_at is null
                           union select p.name from public.conta_crm_relacion r join public.party p on p.id = r.party_id and p.account_id = r.account_id
                            where r.account_id = d.account_id and r.con_party = d.titular_party_id and r.papel = 'conyuge' and r.estado = 'confirmada' and r.borrado_at is null
                              and not public._conta_renta_es_sociedad(p.tax_id)) w
                          where nullif(btrim(w.nombre), '') is not null) y on true
      left join lateral (select jsonb_agg(jsonb_build_object('nombre', p.name, 'papel', r.papel, 'porcentaje', r.porcentaje) order by p.name) lista
                           from public.conta_crm_relacion r join public.party p on p.id = r.party_id and p.account_id = r.account_id
                          where r.account_id = d.account_id and r.con_party = d.titular_party_id and r.papel in ('socio', 'administrador', 'admin_socio') and r.estado = 'confirmada'
                            and r.borrado_at is null) s on true
      left join lateral (select jsonb_build_object('estado', x.estado, 'modalidad', x.modalidad, 'resultado_cents', x.resultado_cents) antes from public.conta_renta_declaracion x
                          where x.account_id = d.account_id and x.titular_party_id = d.titular_party_id and x.ejercicio = p_ejercicio - 1 order by x.creado_at desc limit 1) a on true
      left join lateral (select public._conta_renta_anterior_resumen(x) antes from public.conta_renta_anterior x join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id
                          where x.account_id = d.account_id and x.nif = public.conta_nif_normal(p.tax_id) and x.ejercicio = p_ejercicio - 1 limit 1) b on true
      left join lateral (select jsonb_object_agg(z.origen, z.n) origenes from (select x.origen, count(*) n from public.conta_renta_dato x where x.declaracion_id = d.id group by 1) z) o on true
     where d.account_id = p_cuenta and d.ejercicio = p_ejercicio;
end $$;

create or replace function public.conta_renta_conocidos(p_cuenta uuid, p_ejercicio integer) returns table (cliente uuid, nombre text, factura integer, anterior jsonb)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query
    with f as (select public.conta_nif_normal(x.nif) nif, max(x.ejercicio) ano, (array_agg(btrim(x.nombre_fiscal) order by x.ejercicio desc, x.fecha_cegid desc nulls last))[1] nombre
                 from public.conta_cegid_factura x
                where x.account_id = p_cuenta and x.ejercicio between p_ejercicio - 1 and p_ejercicio and coalesce(x.total, 0) > 0
                  and public.conta_nif_normal(x.nif) is not null and not public._conta_renta_es_sociedad(x.nif)
                  and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(x.lineas) = 'array' then x.lineas else '[]'::jsonb end) l
                               where coalesce(l ->> 'tituloConcepto', '') || ' ' || coalesce(l ->> 'texto', '') ~* '\mrentas?\M')
                group by 1),
    a as (select r.nif, btrim(r.nombre) nombre, public._conta_renta_anterior_resumen(r) resumen from public.conta_renta_anterior r where r.account_id = p_cuenta and r.ejercicio = p_ejercicio - 1),
    j as (select coalesce(f.nif, a.nif) nif, coalesce(a.nombre, f.nombre) nombre, f.ano, a.resumen from f full join a on a.nif = f.nif),
    p as (select distinct on (public.conta_nif_normal(p.tax_id)) public.conta_nif_normal(p.tax_id) nif, p.id, btrim(p.name) nombre from public.party p
           where p.account_id = p_cuenta and p.archived_at is null and p.tax_id is not null
           order by 1, exists (select 1 from public.conta_crm_cliente_estado s where s.party_id = p.id) desc, p.created_at)
    select p.id, coalesce(nullif(p.nombre, ''), j.nombre), j.ano, j.resumen from j left join p on p.nif = j.nif order by 2;
end $$;

revoke all on function public.conta_renta_confirmar(uuid, uuid[], boolean), public.conta_renta_sabe(uuid, integer), public.conta_renta_conocidos(uuid, integer) from public, anon;
grant execute on function public.conta_renta_confirmar(uuid, uuid[], boolean), public.conta_renta_sabe(uuid, integer), public.conta_renta_conocidos(uuid, integer) to authenticated, service_role;

-- Los permisos de ERP10: la tabla y las funciones nuevas, clasificadas.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_confirmada') then
    perform public._acc_politica_poner('conta_renta_confirmada');
  end if;
end $$;
