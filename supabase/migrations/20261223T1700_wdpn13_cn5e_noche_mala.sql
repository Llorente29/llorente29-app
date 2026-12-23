-- supabase/migrations/20261223T1700_wdpn13_cn5e_noche_mala.sql
-- cambia: public.conta_erp10_cuadre_sociedades_pendientes · prueba: supabase/staging/sql/20261223_wdpn13_cn5e_noche_mala_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedad_reservar · prueba: supabase/staging/sql/20261223_wdpn13_cn5e_noche_mala_prueba.sql
-- cambia: public.conta_estimacion_erp10_pdf_reclamar · prueba: supabase/staging/sql/20261223_wdpn13_cn5e_noche_mala_prueba.sql
--
-- CN5e · EL CUADRE DE LA NOCHE AGUANTA UNA NOCHE MALA DE ERP10. El 23/12 ERP10 casi no contestaba: de 03:00 a 03:41 se leyeron 2 trozos de 48 y
-- se gastaron cuatro de los seis intentos, dos de ellos seguidos (02:31:52 y 02:34:06 UTC). Con el sexto, QBO se quedaba sin cuadrar aunque
-- ERP10 volviera a las cinco. CAMBIA tres funciones, con su respaldo, y no toca ninguna fila:
--   1. conta_erp10_cuadre_sociedades_pendientes: 12 intentos en vez de 6. Van cada 20 minutos: llenan la ventana de 03:00 a 06:50.
--   2. conta_erp10_cuadre_sociedad_reservar: si la última vuelta de esta noche cayó hace menos de 3 minutos, no se reserva: la llamada ya iba
--      de camino cuando cayó, y gastaba otro intento en el mismo rato malo.
--   3. conta_estimacion_erp10_pdf_reclamar: de 03:00 a 06:50, mientras quede alguna empresa por cuadrar, no se piden PDF. Piden sin parar, y a
--      esa hora ERP10 es del cuadre. En cuanto acaba, siguen.
-- Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261223T1700_wdpn13_cn5e_noche_mala.down.sql

-- 1. Más intentos ----------------------------------------------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261223T1700_wdpn13_cn5e_noche_mala');
create or replace function public.conta_erp10_cuadre_sociedades_pendientes(p_noche date default null)
returns table (company_id uuid, account_id uuid, intentos integer)
language sql
stable
security definer
set search_path = public
as $$
  select s.company_id, s.account_id, coalesce(c.intento, 0)::integer
    from public.conta_erp10_salida_empresa s
    left join public.conta_erp10_cuadre c on c.company_id = s.company_id and c.origen = 'noche'
         and c.noche = coalesce(p_noche, (now() at time zone 'Europe/Madrid')::date)
   where (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 12))
     and public.cuenta_puede_salir(s.account_id) and public.conta_erp10_cuadre_es_sociedad(s.company_id)
   order by coalesce(c.intento, 0), s.company_id
$$;

-- 2. Una vuelta que acaba de caer no gasta otro intento --------------------------------------------------------------------------
select public._respaldar_funcion('public.conta_erp10_cuadre_sociedad_reservar(uuid)', '20261223T1700_wdpn13_cn5e_noche_mala');
create or replace function public.conta_erp10_cuadre_sociedad_reservar(p_company uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_noche date := (now() at time zone 'Europe/Madrid')::date;
  v_r public.conta_erp10_cuadre_reserva;
begin
  if not public.conta_erp10_cuadre_es_sociedad(p_company) then return null; end if;
  if exists (select 1 from public.conta_erp10_cuadre c
              where c.company_id = p_company and c.origen = 'noche' and c.noche = v_noche and c.estado = 'no_se_pudo'
                and c.terminado_en > now() - interval '3 minutes') then return null; end if;
  insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
  select c.id, c.account_id, v_noche, now(), 1 from public.company c where c.id = p_company
  on conflict (company_id) do update set desde = now(), intentos = 1, noche = v_noche where r.desde < now() - interval '10 minutes'
  returning * into v_r;
  if v_r.company_id is null then return null; end if;
  return jsonb_build_object('company_id', v_r.company_id, 'account_id', v_r.account_id, 'noche', v_noche, 'intento', 1);
end $$;

-- 3. De noche, primero el cuadre -------------------------------------------------------------------------------------------------
create or replace function public.conta_erp10_cuadre_en_marcha(p_ahora timestamptz default now())
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ahora timestamp := p_ahora at time zone 'Europe/Madrid';
begin
  if v_ahora::time < time '03:00' or v_ahora::time >= time '06:50' then return false; end if;
  return exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(v_ahora::date))
      or exists (select 1 from public.conta_erp10_cuadre_por_cuadrar(v_ahora::date));
end $$;
comment on function public.conta_erp10_cuadre_en_marcha(timestamptz) is
  'CN5e · ¿Es la hora del cuadre de la noche (03:00 a 06:50 de Madrid) y queda alguna empresa por cuadrar? Mientras, lo que puede esperar no le pide nada a ERP10. Solo lee.';
revoke all on function public.conta_erp10_cuadre_en_marcha(timestamptz) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_en_marcha(timestamptz) to service_role;

select public._respaldar_funcion('public.conta_estimacion_erp10_pdf_reclamar(integer)', '20261223T1700_wdpn13_cn5e_noche_mala');
create or replace function public.conta_estimacion_erp10_pdf_reclamar(p_limite integer default 15)
returns table (company_id uuid, account_id uuid, libro text, ejercicio integer, actividad integer, numero integer)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  -- CN5e · De noche, ERP10 es del cuadre: los PDF esperan a que acabe.
  if public.conta_erp10_cuadre_en_marcha() then return; end if;
  perform pg_advisory_xact_lock(hashtext('conta_estimacion_erp10_pdf_reclamar'));
  insert into public.conta_estimacion_erp10_pdf (account_id, company_id, libro, ejercicio, actividad, numero, documento_id, siguiente_intento)
  select f.account_id, f.company_id, f.tipo, f.ejercicio, f.actividad, f.numero, f.documento_id, now() from public.conta_estimacion_erp10_pdf_faltan() f
  on conflict (company_id, libro, ejercicio, actividad, numero) do nothing;
  return query
  with c as (
    select p.id from public.conta_estimacion_erp10_pdf p
     where p.estado = 'pendiente' and coalesce(p.siguiente_intento, now()) <= now()
     order by p.ejercicio desc, p.numero desc limit greatest(1, least(coalesce(p_limite, 15), 50))
     for update skip locked)
  update public.conta_estimacion_erp10_pdf p set siguiente_intento = now() + interval '10 minutes', cambiado_en = now()
    from c where p.id = c.id
  returning p.company_id, p.account_id, p.libro, p.ejercicio, p.actividad, p.numero;
end $$;
