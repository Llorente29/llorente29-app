-- supabase/migrations/20261224T1010_vxkh92_eje1_abrir_el_ano.sql
--
-- EJE1 · EL AÑO NUEVO SE ABRE SOLO. Medido el 24/12: ninguna empresa tiene el ejercicio 2027 y nadie lo abre (solo se podía a mano, en Tu
-- empresa › Ejercicio), así que desde el 1/01 no entraría ni un asiento («No hay ejercicio para el 04/01/2027») y las facturas del cobro
-- de enero de QBO y de la autónoma no se podrían emitir. Además, las series «vuelven a empezar cada año» por su «Empieza en», que es el
-- número con el que cogieron el relevo de ERP10 en 2026 (2750 en QBO): la primera de 2027 saldría con ese número y no con el 1.
--   1. conta_ejercicio_abrir_siguiente(empresa, hoy): si el último ejercicio de una empresa activa acaba en los 20 días siguientes (o acabó
--      hace 60 o menos), abre el que le sigue, con su mismo código por años y colgado de él. Uno ya abierto no se toca.
--   2. conta_series_empezar_de_nuevo(hoy): del 11 al 31 de diciembre, a cada serie que vuelve a empezar cada año y no empieza en el 1, le deja
--      su contador de este año (el que tenga, o el de su «Empieza en» si aún no ha emitido) y le pone «Empieza en» 1. Lo de este año sigue en
--      su número siguiente; lo del que viene, desde el 1. Y a las series con la numeración de QBO de quien factura con Sumied les abre el
--      contador del año que viene, a 0: sin él, «Facturar el mes» no emite («no tiene contador del 2027»).
--   3. conta_ano_nuevo(): las dos cosas para todas, una empresa que falle no para a las demás, ni las series a los ejercicios. Su cron, cada noche. Y se pasa ya.
-- No cierra ningún ejercicio, no hace asientos y no emite nada. ERP10 no se toca.
-- cambia: public.fiscal_year · prueba: supabase/staging/sql/20261224_vxkh92_eje1_abrir_el_ano_prueba.sql
-- cambia: public.invoice_series · prueba: supabase/staging/sql/20261224_vxkh92_eje1_abrir_el_ano_prueba.sql
-- cambia: public.customer_invoice_counter · prueba: supabase/staging/sql/20261224_vxkh92_eje1_abrir_el_ano_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261224T1010_vxkh92_eje1_abrir_el_ano.down.sql

-- Lo que ha hecho, para verlo y para la vuelta atrás.
create table if not exists public.conta_ano_nuevo_hecho (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  que text not null check (que in ('ejercicio', 'serie', 'contador')),
  ejercicio_id uuid references public.fiscal_year(id) on delete set null,
  codigo text not null,
  empezaba_en integer,
  contador_antes integer,
  hecho_en timestamptz not null default now()
);
create index if not exists conta_ano_nuevo_hecho_cuenta on public.conta_ano_nuevo_hecho (account_id);
create index if not exists conta_ano_nuevo_hecho_empresa on public.conta_ano_nuevo_hecho (company_id);
create index if not exists conta_ano_nuevo_hecho_ejercicio on public.conta_ano_nuevo_hecho (ejercicio_id);
alter table public.conta_ano_nuevo_hecho enable row level security;
revoke all on table public.conta_ano_nuevo_hecho from public, anon, authenticated;
grant select on table public.conta_ano_nuevo_hecho to service_role;
comment on table public.conta_ano_nuevo_hecho is
  'EJE1 · Los ejercicios que Sumied ha abierto solo y las series que ha dejado para empezar en el 1. La escribe solo conta_ano_nuevo.';

create or replace function public.conta_ejercicio_abrir_siguiente(p_company uuid, p_hoy date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date); u public.fiscal_year; v_ini date; v_fin date; v_cod text; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('eje1:' || p_company, 0));
  select f.* into u from public.fiscal_year f join public.company c on c.id = f.company_id and c.is_active
   where f.company_id = p_company order by f.ends_on desc limit 1;
  if u.id is null or v_hoy < u.ends_on - 20 or v_hoy > u.ends_on + 60 then return null; end if;
  v_ini := u.ends_on + 1;
  v_fin := (v_ini + interval '1 year' - interval '1 day')::date;
  -- El código, como el de «Abrir ejercicio»: el año; si va partido (no empieza en enero), los dos años.
  v_cod := case when extract(year from v_ini) = extract(year from v_fin) then extract(year from v_ini)::text
                else extract(year from v_ini)::text || '-' || extract(year from v_fin)::text end;
  if exists (select 1 from public.fiscal_year f where f.company_id = p_company and f.code = v_cod) then return null; end if;
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, previous_year_id)
  values (u.account_id, p_company, v_cod, v_ini, v_fin, u.id) returning id into v_id;
  insert into public.conta_ano_nuevo_hecho (account_id, company_id, que, ejercicio_id, codigo) values (u.account_id, p_company, 'ejercicio', v_id, v_cod);
  return v_id;
end $$;
revoke all on function public.conta_ejercicio_abrir_siguiente(uuid, date) from public, anon, authenticated;
grant execute on function public.conta_ejercicio_abrir_siguiente(uuid, date) to service_role;
comment on function public.conta_ejercicio_abrir_siguiente(uuid, date) is
  'EJE1 · Abre el ejercicio que sigue al último de la empresa, si acaba en 20 días o acabó hace 60 o menos. Devuelve su id, o null si no toca. Solo servicio.';

create or replace function public.conta_series_empezar_de_nuevo(p_hoy date default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date); v_anio int := extract(year from v_hoy)::int; s record; v_antes int; n int := 0;
begin
  if v_hoy < make_date(v_anio, 12, 11) then return 0; end if;
  for s in select i.id, i.account_id, i.company_id, i.code, i.starts_at from public.invoice_series i
            where coalesce(i.reset_yearly, true) and i.starts_at > 1 order by i.company_id, i.code for update of i loop
    select c.last_number into v_antes from public.customer_invoice_counter c where c.company_id = s.company_id and c.series_code = s.code and c.fiscal_year = v_anio;
    -- El de este año, el que tenga; si aún no ha emitido, el anterior a su «Empieza en».
    insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
    values (s.company_id, s.account_id, s.code, v_anio, s.starts_at - 1)
    on conflict (company_id, series_code, fiscal_year) do nothing;
    update public.invoice_series set starts_at = 1 where id = s.id;
    insert into public.conta_ano_nuevo_hecho (account_id, company_id, que, codigo, empezaba_en, contador_antes) values (s.account_id, s.company_id, 'serie', s.code, s.starts_at, v_antes);
    n := n + 1;
  end loop;
  -- El contador del año que viene, a 0, en las series que emiten «Facturar el mes» y la vuelta sola.
  for s in insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
           select i.company_id, i.account_id, i.code, v_anio + 1, 0 from public.invoice_series i
             join public.conta_gestoria_ajustes a on a.company_id = i.company_id and a.factura_sumied_desde is not null
            where i.is_active and coalesce(i.reset_yearly, true) and i.formato = '{año}/{serie}/{número}'
           on conflict (company_id, series_code, fiscal_year) do nothing returning account_id, company_id, series_code loop
    insert into public.conta_ano_nuevo_hecho (account_id, company_id, que, codigo) values (s.account_id, s.company_id, 'contador', s.series_code);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.conta_series_empezar_de_nuevo(date) from public, anon, authenticated;
grant execute on function public.conta_series_empezar_de_nuevo(date) to service_role;
comment on function public.conta_series_empezar_de_nuevo(date) is
  'EJE1 · Del 11 al 31 de diciembre, deja las series que vuelven a empezar cada año listas para salir desde el 1, sin tocar el número de este año. Solo servicio.';

create or replace function public.conta_ano_nuevo()
returns jsonb language plpgsql security definer set search_path = public as $$
declare e record; n int := 0; m int := 0; v_s int;
begin
  for e in select distinct f.company_id from public.fiscal_year f join public.company c on c.id = f.company_id and c.is_active loop
    begin
      if public.conta_ejercicio_abrir_siguiente(e.company_id) is not null then n := n + 1; end if;
    exception when others then
      m := m + 1;
      raise warning 'EJE1 · el ejercicio siguiente de % no se ha abierto: %', e.company_id, sqlerrm;
    end;
  end loop;
  -- Aparte: si las series fallan, los ejercicios abiertos se quedan.
  begin
    v_s := public.conta_series_empezar_de_nuevo();
  exception when others then
    m := m + 1;
    raise warning 'EJE1 · las series no se han dejado para empezar en el 1: %', sqlerrm;
  end;
  return jsonb_build_object('ejercicios', n, 'mal', m, 'series', v_s);
end $$;
revoke all on function public.conta_ano_nuevo() from public, anon, authenticated;
grant execute on function public.conta_ano_nuevo() to service_role;
comment on function public.conta_ano_nuevo() is 'EJE1 · Abre el ejercicio que sigue de cada empresa y deja las series para empezar en el 1. Cada noche, por su cron. Solo servicio.';

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'conta-ano-nuevo') then
      perform cron.schedule('conta-ano-nuevo', '15 2 * * *', $cron$select public.conta_ano_nuevo()$cron$);
    end if;
  end if;
end $$;

-- Al aplicarla, si algo falla se para la tanda entera.
do $$
declare r jsonb := public.conta_ano_nuevo();
begin
  if (r->>'mal')::int > 0 then raise exception 'EJE1: % han fallado al abrir el año: no se aplica nada.', r->>'mal'; end if;
  raise notice 'EJE1 · %', r;
end $$;
