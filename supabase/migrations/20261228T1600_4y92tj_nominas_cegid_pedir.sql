-- LAB3h · Pedir ahora las nóminas de Cegid, de una empresa o de todo el despacho, para el botón «Actualizar con Cegid».
-- La lectura es la de siempre (20261228T1300): aquí solo se apunta que alguien la ha pedido, y la cola la atiende aunque no sean sus horas ni esté
-- encendida cada noche. Lo pedido vale doce horas y nunca se lee de 00:00 a 7:00 de Madrid, que es del cuadre nocturno.
-- Solo para el servidor: quién puede pedirlo lo mira la función que atiende el botón.
-- cambia: public._lab_nominas_cegid_cola · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_nominas_cegid_cola(boolean)') is null then raise exception 'LAB3h necesita antes LAB3g.'; end if;
end $$;
select public._respaldar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1600');

alter table public.lab_nomina_cegid_empresa add column if not exists pedida_en timestamptz;
comment on column public.lab_nomina_cegid_empresa.pedida_en is 'LAB3h · Cuándo se pidió leerla ahora. Se atiende en las doce horas siguientes, fuera de la noche del cuadre.';

-- La lectura de trabajadores usa la misma conexión: si está en su turno, las nóminas esperan. Su tabla puede no estar todavía.
create or replace function public._lab_nominas_cegid_ocupado() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v boolean;
begin
  if to_regclass('public.lab_cegid_vuelta') is null then return false; end if;
  execute 'select exists (select 1 from public.lab_cegid_vuelta where turno_en > now() - interval ''4 minutes'')' into v;
  return v;
end $$;

create or replace function public._lab_nominas_cegid_cola(p_ya boolean default false)
returns table (company_id uuid, account_id uuid, codigo text, indice boolean)
language sql stable security definer set search_path = public as $$
  select d.company_id, d.account_id, btrim(d.codigo), (x.indice_en is null or x.indice_en < now() - interval '7 days' or coalesce(x.indice_en < x.pedida_en, false))
    from public.conta_despacho_empresa d
    left join public.lab_nomina_cegid_ajuste a on a.account_id = d.account_id and a.encendida
    left join public.lab_nomina_cegid_empresa x on x.company_id = d.company_id
   where not (select public._lab_nominas_cegid_ocupado())
     and d.company_id is not null and btrim(d.codigo) ~ '^[0-9]{1,9}$'
     and ((a.account_id is not null and (p_ya or ((now() at time zone 'Europe/Madrid')::time >= a.desde and (now() at time zone 'Europe/Madrid')::time < a.hasta)))
          or (x.pedida_en > now() - interval '12 hours' and (p_ya or (now() at time zone 'Europe/Madrid')::time >= '07:00')))
     and exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id
                  where ac.account_id = d.account_id and ac.scope = 'account' and c.code = 'erp10_laboral')
     and (select count(*) from public.lab_nomina_cegid_empresa z where z.account_id = d.account_id and z.fallo_en > now() - interval '30 minutes') < 4
     and exists (select 1 from public.employees e where e.account_id = d.account_id and e.company_id = d.company_id and public._lab_nif(e.dni) is not null)
     and (x.reservada_en is null or x.reservada_en < now() - interval '4 minutes')
     and (x.fallo_en is null or x.fallo_en < now() - case when x.intentos <= 1 then interval '20 minutes' when x.intentos = 2 then interval '1 hour' else least(x.intentos - 2, 7) * interval '23 hours' end)
     and (x.indice_en is null or x.indice_en < now() - interval '7 days' or x.indice_en < x.pedida_en
          or exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = d.company_id and m.pendiente and m.intentos < 5)
          or exists (select 1 from public.lab_nomina_cegid n where n.company_id = d.company_id and n.pdf_en is null and (n.pdf_intentos < 3 or n.pdf_intento_en < now() - interval '7 days')))
   -- Primero las que no han fallado y tienen meses por mirar; las que solo esperan un PDF, al final.
   order by coalesce(x.intentos, 0), not (x.indice_en is null or coalesce(x.indice_en < x.pedida_en, false)), x.indice_en nulls first, d.company_id
$$;

-- Pide las nóminas de una empresa o, sin empresa, las de todas las del despacho con gente en Sumied. Devuelve cuántas quedan pedidas.
-- Volver a pedir no repite nada: se vuelve a mirar qué meses hay y solo se leen los que hayan cambiado. Lo que había fallado se intenta de nuevo.
create or replace function public._lab_nominas_cegid_pedir(p_account uuid, p_company uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id
                  where ac.account_id = p_account and ac.scope = 'account' and c.code = 'erp10_laboral') then return 0; end if;
  insert into public.lab_nomina_cegid_empresa as x (company_id, account_id, pedida_en)
  select distinct d.company_id, d.account_id, now() from public.conta_despacho_empresa d
   where d.account_id = p_account and d.company_id is not null and (p_company is null or d.company_id = p_company) and btrim(d.codigo) ~ '^[0-9]{1,9}$'
     and exists (select 1 from public.employees e where e.account_id = d.account_id and e.company_id = d.company_id and public._lab_nif(e.dni) is not null)
  on conflict (company_id) do update set pedida_en = excluded.pedida_en, account_id = excluded.account_id,
    -- A la que se está leyendo ahora no se le quita su intento.
    intentos = case when x.reservada_en > now() - interval '4 minutes' then x.intentos else 0 end,
    fallo = case when x.reservada_en > now() - interval '4 minutes' then x.fallo end,
    fallo_en = case when x.reservada_en > now() - interval '4 minutes' then x.fallo_en end;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Cómo va: solo cuentas. con_pdf + sin_pdf = nominas.
create or replace function public._lab_nominas_cegid_estado(p_account uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pendientes', (select count(*) from public.lab_nomina_cegid_empresa x where x.account_id = p_account and x.pedida_en > now() - interval '12 hours'
                      and (x.indice_en is null or x.indice_en < x.pedida_en
                           or exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = x.company_id and m.pendiente and m.intentos < 5))),
    'empresas', (select count(*) from public.lab_nomina_cegid_empresa x where x.account_id = p_account and x.indice_en is not null),
    'con_fallo', (select count(*) from public.lab_nomina_cegid_empresa x where x.account_id = p_account and x.fallo_en is not null and x.reservada_en is null),
    'nominas', count(*), 'con_pdf', count(n.pdf_en), 'sin_pdf', count(*) - count(n.pdf_en),
    'pdf_por_pedir', count(*) filter (where n.pdf_en is null and n.pdf_intentos < 3),
    'sin_persona', (select coalesce(sum(m.sin_persona + m.sin_nif), 0) from public.lab_nomina_cegid_mes m where m.account_id = p_account))
  from public.lab_nomina_cegid n where n.account_id = p_account
$$;

revoke all on function public._lab_nominas_cegid_ocupado(), public._lab_nominas_cegid_pedir(uuid, uuid), public._lab_nominas_cegid_estado(uuid) from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_ocupado(), public._lab_nominas_cegid_pedir(uuid, uuid), public._lab_nominas_cegid_estado(uuid) to service_role;
