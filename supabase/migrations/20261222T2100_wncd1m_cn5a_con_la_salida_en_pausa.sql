-- supabase/migrations/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.sql
-- cambia: public.conta_erp10_cuadre_es_sociedad · prueba: supabase/staging/sql/20261222_wncd1m_cn5a_cuadre_sociedad_prueba.sql
-- cambia: public.conta_erp10_cuadre_sociedades_pendientes · prueba: supabase/staging/sql/20261222_wncd1m_cn5a_cuadre_sociedad_prueba.sql
--
-- CN5a · EL CUADRE NO SE CALLA CON LA SALIDA EN PAUSA. La 2000 solo cuadraba las sociedades con la salida a ERP10 encendida. El 22/12 a las
-- 16:24 se paró la de QBO un rato, y con ella se habría parado el cuadre, sin decir nada: justo cuando las facturas no salen es cuando hace
-- falta. Leer ERP10 no depende de la salida (el cliente no escribe).
--
-- CAMBIA, con su respaldo: conta_erp10_cuadre_es_sociedad (vale encendida, o en pausa si en los últimos 60 días metió alguna factura) y
-- conta_erp10_cuadre_sociedades_pendientes (ya no pide la salida encendida). AÑADE conta_erp10_cuadre_sociedad_reservar: la reserva de CN2 pide
-- la salida encendida, y la usan los autónomos: no se toca. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.down.sql

select public._respaldar_funcion('public.conta_erp10_cuadre_es_sociedad(uuid)', '20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa');
create or replace function public.conta_erp10_cuadre_es_sociedad(p_company uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conta_erp10_salida_empresa s
      join public.conta_erp10_libro_ingresos l on l.company_id = s.company_id and l.account_id = s.account_id and l.modo = 'plan_general'
     where s.company_id = p_company and not coalesce(s.es_pruebas, false) and nullif(btrim(s.codigo_erp10), '') is not null
       and (s.encendida or exists (select 1 from public.conta_erp10_envio v where v.company_id = s.company_id and v.clase = 'emitida' and v.estado = 'en_erp10'
                                                                             and v.creado_en > now() - interval '60 days'))
       and exists (select 1 from public.customer_invoice i where i.company_id = s.company_id and i.account_id = s.account_id
                    and i.status <> 'borrador' and coalesce(i.origin, '') <> 'traida'))
$$;
revoke all on function public.conta_erp10_cuadre_es_sociedad(uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_es_sociedad(uuid) to service_role;

select public._respaldar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa');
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
   where (c.id is null or (c.estado = 'no_se_pudo' and c.intento < 6))
     and public.cuenta_puede_salir(s.account_id) and public.conta_erp10_cuadre_es_sociedad(s.company_id)
   order by coalesce(c.intento, 0), s.company_id
$$;
revoke all on function public.conta_erp10_cuadre_sociedades_pendientes(date) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedades_pendientes(date) to service_role;

-- La reserva de una sociedad, en la misma tabla que las demás (la suelta conta_erp10_cuadre_liberar): null si otra vuelta la tiene hace menos
-- de 10 minutos, o si no es una sociedad que se cuadre.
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
  insert into public.conta_erp10_cuadre_reserva as r (company_id, account_id, noche, desde, intentos)
  select c.id, c.account_id, v_noche, now(), 1 from public.company c where c.id = p_company
  on conflict (company_id) do update set desde = now(), intentos = 1, noche = v_noche where r.desde < now() - interval '10 minutes'
  returning * into v_r;
  if v_r.company_id is null then return null; end if;
  return jsonb_build_object('company_id', v_r.company_id, 'account_id', v_r.account_id, 'noche', v_noche, 'intento', 1);
end $$;
revoke all on function public.conta_erp10_cuadre_sociedad_reservar(uuid) from public, anon, authenticated;
grant execute on function public.conta_erp10_cuadre_sociedad_reservar(uuid) to service_role;
