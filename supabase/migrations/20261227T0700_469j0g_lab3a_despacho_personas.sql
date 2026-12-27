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
           regexp_replace(btrim(l.empleado_nombre), '\s+', ' ', 'g') as nombre, l.desde, l.hasta, l.baja_el
      from public.conta_linea l
     where l.account_id = v_cuenta and nullif(btrim(l.empleado_nombre), '') is not null
  ), marcadas as (
    -- Tramos seguidos por persona: un cambio de tarifa cierra una línea y abre otra, y la fecha de entrada no cambia.
    select x.*, max(coalesce(x.hasta, 'infinity'::date)) over (partition by x.party_id, x.clave
             order by x.desde, coalesce(x.hasta, 'infinity'::date) rows between unbounded preceding and 1 preceding) as hasta_antes
      from lineas x
  ), tramos as (
    select m.*, count(*) filter (where m.hasta_antes is null or m.desde > m.hasta_antes + interval '1 month')
             over (partition by m.party_id, m.clave order by m.desde, coalesce(m.hasta, 'infinity'::date)) as tramo
      from marcadas m
  ), vivos as (
    select t.party_id, t.clave, (array_agg(t.nombre order by t.desde desc, t.nombre))[1] as nombre, min(t.desde) as desde,
           case when bool_or(t.hasta is null) then null else max(t.hasta) end as hasta, max(t.desde) as ultima
      from tramos t group by t.party_id, t.clave, t.tramo
    having bool_or((t.hasta is null or t.hasta >= v_mes) and (t.baja_el is null or t.baja_el >= v_mes))
  ), personas as (
    -- Una persona por cliente y nombre; «hasta» nulo si alguno de sus tramos no acaba.
    select v.party_id, (array_agg(v.nombre order by v.ultima desc, v.nombre))[1] as nombre, min(v.desde) as desde,
           case when bool_or(v.hasta is null) then null else max(v.hasta) end as hasta
      from vivos v group by v.party_id, v.clave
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
