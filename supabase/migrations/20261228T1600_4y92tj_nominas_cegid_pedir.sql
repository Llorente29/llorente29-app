-- LAB3h · Pedir ahora las nóminas de Cegid, de una empresa o de todo el despacho, para el botón «Actualizar con Cegid».
-- La lectura es la de siempre (20261228T1300): aquí solo se apunta que alguien la ha pedido, y la cola la atiende aunque no sean sus horas ni esté
-- encendida cada noche. Lo pedido vale tres días y nunca se lee de 00:00 a 7:00 de Madrid, que es del cuadre nocturno.
-- Solo para el servidor: quién puede pedirlo lo mira la función que atiende el botón.
-- cambia: _lab_nominas_cegid_cola · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
-- cambia: _lab_nominas_cegid_falta · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
-- cambia: _lab_nominas_cegid_guardar · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
-- cambia: _lab_nominas_cegid_mes_fallo · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_pedir_prueba.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_nominas_cegid_cola(boolean)') is null then raise exception 'LAB3h necesita antes LAB3g.'; end if;
end $$;
select public._respaldar_funcion('public._lab_nominas_cegid_cola(boolean)', '20261228T1600');
select public._respaldar_funcion('public._lab_nominas_cegid_falta(uuid)', '20261228T1600');
select public._respaldar_funcion('public._lab_nominas_cegid_guardar(uuid,integer,integer,jsonb)', '20261228T1600');
select public._respaldar_funcion('public._lab_nominas_cegid_mes_fallo(uuid,integer,integer,text)', '20261228T1600');

alter table public.lab_nomina_cegid_empresa add column if not exists pedida_en timestamptz;
comment on column public.lab_nomina_cegid_empresa.pedida_en is 'LAB3h · Cuándo se pidió leerla ahora. Se atiende en los tres días siguientes, fuera de la noche del cuadre.';
alter table public.lab_nomina_cegid_mes add column if not exists intento_en timestamptz;
comment on column public.lab_nomina_cegid_mes.intento_en is 'LAB3h · Cuándo falló por última vez: hasta una hora después no se vuelve a pedir.';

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
          or (x.pedida_en > now() - interval '3 days' and (p_ya or (now() at time zone 'Europe/Madrid')::time >= '07:00')))
     and exists (select 1 from public.account_connector ac join public.connector c on c.id = ac.connector_id
                  where ac.account_id = d.account_id and ac.scope = 'account' and c.code = 'erp10_laboral')
     and (select count(*) from public.lab_nomina_cegid_empresa z where z.account_id = d.account_id and z.fallo_en > now() - interval '30 minutes') < 4
     and exists (select 1 from public.employees e where e.account_id = d.account_id and e.company_id = d.company_id and public._lab_nif(e.dni) is not null)
     and (x.reservada_en is null or x.reservada_en < now() - interval '4 minutes')
     and (x.fallo_en is null or x.fallo_en < now() - case when x.intentos <= 1 then interval '20 minutes' when x.intentos = 2 then interval '1 hour' else least(x.intentos - 2, 7) * interval '23 hours' end)
     and (x.indice_en is null or x.indice_en < now() - interval '7 days' or x.indice_en < x.pedida_en
          or exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = d.company_id and m.pendiente and m.intentos < 5 and (m.intento_en is null or m.intento_en < now() - interval '1 hour'))
          or exists (select 1 from public.lab_nomina_cegid n where n.company_id = d.company_id and n.pdf_en is null
                      and (n.pdf_intento_en is null or n.pdf_intento_en < now() - case when n.pdf_intentos < 3 then interval '2 hours' else interval '7 days' end)))
   -- Primero las que no han fallado y tienen meses por mirar; las que solo esperan un PDF, al final.
   order by coalesce(x.intentos, 0), not (x.indice_en is null or coalesce(x.indice_en < x.pedida_en, false)
            or exists (select 1 from public.lab_nomina_cegid_mes m where m.company_id = d.company_id and m.pendiente and m.intentos < 5)), x.indice_en nulls first, d.company_id
$$;

-- Lo que falta de una empresa. Lo que acaba de fallar espera: un mes, una hora; un PDF, dos horas y, a la tercera, siete días.
create or replace function public._lab_nominas_cegid_falta(p_company uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'meses', coalesce((select jsonb_agg(jsonb_build_object('anio', m.anio, 'mes', m.mes, 'nominas', m.en_cegid) order by m.intentos, m.anio desc, m.mes desc)
                         from public.lab_nomina_cegid_mes m where m.company_id = p_company and m.pendiente and m.intentos < 5 and (m.intento_en is null or m.intento_en < now() - interval '1 hour')), '[]'),
    'pdf', coalesce((select jsonb_agg(to_jsonb(x) order by x.pdf_intentos, x.anio desc, x.mes desc, x.trabajador, x.contrato) from (
                       select n.anio, n.mes, n.trabajador, n.contrato, min(n.pdf_intentos) as pdf_intentos from public.lab_nomina_cegid n
                        where n.company_id = p_company and n.pdf_en is null
                          and (n.pdf_intento_en is null or n.pdf_intento_en < now() - case when n.pdf_intentos < 3 then interval '2 hours' else interval '7 days' end)
                        group by n.anio, n.mes, n.trabajador, n.contrato
                        order by min(n.pdf_intentos), n.anio desc, n.mes desc, n.trabajador, n.contrato limit 300) x), '[]'))
$$;

create or replace function public._lab_nominas_cegid_mes_fallo(p_company uuid, p_anio int, p_mes int, p_fallo text) returns void
language sql security definer set search_path = public as $$
  update public.lab_nomina_cegid_mes set intentos = intentos + 1, fallo = left(p_fallo, 300), intento_en = now() where company_id = p_company and anio = p_anio and mes = p_mes
$$;

-- Al volver a leer un mes, que ahora se sepan sus días no hace que el PDF guardado deje de ser el suyo.
do $parche$
declare v_def text := pg_get_functiondef('public._lab_nominas_cegid_guardar(uuid,integer,integer,jsonb)'::regprocedure);
  v_viejo constant text := '(excluded.contrato, excluded.liquidacion, excluded.nif, excluded.desde, excluded.hasta, excluded.devengado,';
  v_nuevo constant text := '(excluded.contrato, excluded.liquidacion, excluded.nif, case when n.desde is not null then excluded.desde end, case when n.hasta is not null then excluded.hasta end, excluded.devengado,';
begin
  if position(v_nuevo in v_def) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then raise exception 'LAB3h: _lab_nominas_cegid_guardar no es la que se esperaba: no se toca nada.' using errcode = 'P0001'; end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $parche$;

-- Pide las nóminas de una empresa o, sin empresa, las de todas las del despacho con gente en Sumied. Devuelve cuántas quedan pedidas.
-- Volver a pedir no repite nada: se vuelve a mirar qué meses hay y solo se leen los que hayan cambiado. La empresa que había fallado se
-- intenta de nuevo; lo que falló dentro de ella (un mes, un PDF) guarda su espera, para no pedir a Cegid lo mismo sin parar.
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

-- Cómo va: solo cuentas. con_pdf + sin_pdf = nominas. La que ha fallado y espera para volver a intentarlo cuenta en con_fallo, no en pendientes.
create or replace function public._lab_nominas_cegid_estado(p_account uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pendientes', (select count(*) from public.lab_nomina_cegid_empresa x where x.account_id = p_account and x.pedida_en > now() - interval '3 days' and (x.fallo_en is null or x.reservada_en is not null)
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
