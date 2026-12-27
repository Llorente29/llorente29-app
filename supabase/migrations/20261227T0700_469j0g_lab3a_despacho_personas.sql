-- cambia: conta_acceso_recurso · prueba: supabase/staging/sql/20261227_469j0g_lab3a_prueba.sql
--
-- LAB3a · LABORAL · «Todas las empresas»: los trabajadores que Sumied ya conoce por las cuotas de gestión laboral
-- (spec: /mnt/project-files/laboral/LAB3_especificacion.md).
--   · Una función de solo lectura. No escribe en ninguna tabla, no crea fichas, usuarios ni accesos.
--   · No devuelve importes, ni NIF, ni la emisora.
--   · Solo la cuenta abierta, con marca y con lista de despacho. Sin límites, solo administradores; con límites, Laboral ≥ 1
--     (las empresas que lleva; los clientes sin empresa, solo quien las lleva todas). Lo demás, 42501.
--   · «conta_linea.hasta» es el último MES incluido: este mes todavía cuenta.
set local lock_timeout = '10s';

create or replace function public.lab_despacho_personas()
returns table (party_id uuid, codigo text, cliente text, company_id uuid, responsable text, persona text, desde date, hasta date, futura boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_cuenta uuid := public._cuenta_activa();
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_mes date := date_trunc('month', (now() at time zone 'Europe/Madrid'))::date;
begin
  if v_cuenta is null
     or not ((public._acc_libre() and public.current_user_is_admin_of(v_cuenta)) or public._lab_en_cuenta(v_cuenta, 1))
     or not exists (select 1 from public.accounts a where a.id = v_cuenta and a.product_brand is not null)
     or not exists (select 1 from public.conta_despacho_empresa d where d.account_id = v_cuenta) then
    raise exception 'No tienes permiso para ver los trabajadores del despacho.' using errcode = '42501';
  end if;
  return query
  with lineas as (
    select l.party_id, lower(regexp_replace(btrim(l.empleado_nombre), '\s+', ' ', 'g')) as clave,
           regexp_replace(btrim(l.empleado_nombre), '\s+', ' ', 'g') as nombre, l.desde, l.hasta
      from public.conta_linea l
     where l.account_id = v_cuenta and nullif(btrim(l.empleado_nombre), '') is not null
       and (l.hasta is null or l.hasta >= v_mes)
  ), personas as (
    -- Una persona por cliente y nombre; «hasta» nulo si alguna de sus líneas no acaba.
    select x.party_id, (array_agg(x.nombre order by x.desde desc, x.nombre))[1] as nombre, min(x.desde) as desde,
           case when bool_or(x.hasta is null) then null else max(x.hasta) end as hasta
      from lineas x group by x.party_id, x.clave
  )
  select p.party_id, d.codigo, coalesce(nullif(c.legal_name, ''), nullif(c.trade_name, ''), pa.name), d.company_id,
         -- Quién lo lleva: el de laboral y, si no hay, el general (solo los vigentes, no las propuestas).
         (select coalesce(nullif(up.display_name, ''), 'Sin nombre')
            from public.conta_crm_cliente_responsable r
            join public.user_profiles up on up.user_id = r.user_id and up.account_id = r.account_id
           where r.account_id = v_cuenta and r.party_id = p.party_id and r.estado = 'vigente' and r.area in ('laboral', 'general')
           order by (r.area = 'laboral') desc limit 1),
         p.nombre, p.desde, p.hasta, p.desde > v_hoy
    from personas p
    join public.party pa on pa.id = p.party_id and pa.account_id = v_cuenta
    left join public.conta_despacho_empresa d on d.account_id = v_cuenta and d.party_id = p.party_id
    left join public.company c on c.id = d.company_id
   where (d.company_id is not null and public._acc_ve_empresa(d.company_id)) or (d.company_id is null and public._acc_todas())
   order by 3, 6;
end $$;

revoke all on function public.lab_despacho_personas() from public, anon;
grant execute on function public.lab_despacho_personas() to authenticated, service_role;

-- La puerta de la API: quien tiene límites la llama con Laboral ≥ 1.
insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen)
values ('rpc', 'lab_despacho_personas', 'personal', 'laboral', 1, 'mano')
on conflict (tipo, recurso) do nothing;
