-- supabase/migrations/20261231T1530_dj47ip_pap1_pedir_aprobacion.sql
--
-- cambia: public.conta_cuota_aprobacion · prueba: supabase/staging/sql/20261231_dj47ip_pap1_pedir_aprobacion_prueba.sql
--
-- PAP1 · PEDIR LA APROBACIÓN DEL COBRO DEL MES Y DECIR QUIÉN LO CAMBIÓ (Julio, 31/12: puede aprobar la misma persona que lo preparó, «con aviso»).
-- Hasta hoy quien no aprueba no tenía cómo pedirlo desde la pantalla, y nada decía si quien aprobaba había hecho los cambios.
--   · AÑADE conta_cobro_peticion: quién pide que se apruebe un mes, por qué importe, y si se aprobó, se devolvió (con motivo) o se retiró.
--   · AÑADE conta_cobro_aprobacion_quien: de cada aprobación, cuántos cambios entraron, cuántos eran de quien aprobó, y si nadie más intervino.
--   · AÑADE un disparador DESPUÉS de guardar una aprobación, que apunta lo anterior, cierra la petición y avisa a quien la hizo. Si falla, la aprobación
--     se guarda igual: no puede frenar un cobro.
--   · NO CAMBIA quién puede aprobar, ni qué se aprueba, ni lo que frena una nota, un cargo o una factura: esas funciones no se tocan.
-- No cobra, no avisa a ningún cliente y no cambia ninguna fila al aplicarse. Regla 9: todo por account_id y company_id. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T1530_dj47ip_pap1_pedir_aprobacion.down.sql

set local lock_timeout = '20s';

create table if not exists public.conta_cobro_peticion (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pedida_por uuid not null,
  pedida_por_name text,
  pedida_at timestamptz not null default now(),
  nota text check (length(nota) <= 500),
  n integer not null,
  total_cent bigint not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'devuelta', 'retirada')),
  resuelta_por uuid,
  resuelta_por_name text,
  resuelta_at timestamptz,
  motivo text);
create unique index if not exists conta_cobro_peticion_una on public.conta_cobro_peticion (company_id, mes) where estado = 'pendiente';
create index if not exists conta_cobro_peticion_mes on public.conta_cobro_peticion (company_id, mes, pedida_at desc);
comment on table public.conta_cobro_peticion is
  'PAP1 · Quién pide que se apruebe el cobro de un mes, y qué se contestó. Una pendiente por empresa y mes. La escriben solo conta_cobro_pedir, conta_cobro_peticion_contestar y la propia aprobación.';
alter table public.conta_cobro_peticion enable row level security;
revoke all on public.conta_cobro_peticion from public, anon, authenticated;

create table if not exists public.conta_cobro_aprobacion_quien (
  aprobacion_id uuid primary key references public.conta_cuota_aprobacion(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  mes text not null,
  cambios integer not null,
  propios integer not null,
  misma_persona boolean not null,
  peticion_id uuid references public.conta_cobro_peticion(id) on delete set null,
  apuntado_at timestamptz not null default now());
comment on table public.conta_cobro_aprobacion_quien is
  'PAP1 · De cada aprobación del cobro: los cambios que entraban, cuántos eran de quien aprobó (propios) y si la preparó y aprobó la misma persona. La escribe solo su disparador.';
alter table public.conta_cobro_aprobacion_quien enable row level security;
revoke all on public.conta_cobro_aprobacion_quien from public, anon, authenticated;

-- ── Lo que han cambiado las personas en lo que se cobra, desde la última aprobación de ese mes; si no hay, desde la primera del mes aprobado anterior; si
-- tampoco, los últimos 31 días. Lo que lee Sumied solo de GoCardless no lleva persona y no cuenta.
create or replace function public._conta_cobro_cambios(p_company uuid, p_mes text, p_hasta timestamptz)
returns table (o_cuando timestamptz, o_quien uuid, o_quien_name text, o_party uuid, o_que text)
language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_desde timestamptz;
begin
  select c.account_id into v_cuenta from public.company c where c.id = p_company;
  if v_cuenta is null then return; end if;
  select max(a.aprobada_at) into v_desde from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.aprobada_at < p_hasta;
  if v_desde is null then
    select min(a.aprobada_at) into v_desde from public.conta_cuota_aprobacion a
     where a.company_id = p_company and a.aprobada_at < p_hasta
       and a.mes = (select max(b.mes) from public.conta_cuota_aprobacion b where b.company_id = p_company and b.mes < p_mes and b.aprobada_at < p_hasta);
  end if;
  v_desde := coalesce(v_desde, p_hasta - interval '31 days');
  return query
    select g.cuando, g.quien, coalesce(up.display_name, g.quien_name), nullif(coalesce(g.despues, g.antes)->>'party_id', '')::uuid,
           case g.tabla when 'conta_tarifa' then case when coalesce(g.despues, g.antes)->>'party_id' is null then 'Precio de la tarifa, para todos' else 'Precio del cliente' end
                when 'conta_linea' then case g.accion when 'alta' then 'Servicio nuevo' when 'borrado' then 'Servicio quitado'
                  else case when g.antes->>'importe_propio' is distinct from g.despues->>'importe_propio' then 'Precio de un servicio'
                            when g.antes->>'hasta' is distinct from g.despues->>'hasta' then 'Baja o alta de un servicio' else 'Cambio en un servicio' end end end
      from public.conta_gestoria_cambio g
      left join public.user_profiles up on up.user_id = g.quien and up.account_id = v_cuenta and up.active
     where g.account_id = v_cuenta and g.cuando > v_desde and g.cuando < p_hasta and g.quien is not null and g.tabla in ('conta_linea', 'conta_tarifa')
       and coalesce(g.despues, g.antes)->>'company_id' = p_company::text
       and (g.accion <> 'cambio' or (g.antes - array['updated_at', 'updated_by', 'updated_by_name', 'suscripcion_gc_id']) is distinct from (g.despues - array['updated_at', 'updated_by', 'updated_by_name', 'suscripcion_gc_id']))
    union all
    select p.created_at, p.created_by, coalesce(up.display_name, p.created_by_name), p.party_id, 'Precio por meses'
      from public.conta_linea_precio_mes p left join public.user_profiles up on up.user_id = p.created_by and up.account_id = v_cuenta and up.active
     where p.account_id = v_cuenta and p.company_id = p_company and p.created_at > v_desde and p.created_at < p_hasta and p.created_by is not null
    union all
    select e.creado_at, e.creado_por, coalesce(up.display_name, e.creado_por_name), e.party_id, 'Cobro puntual'
      from public.conta_cargo_extra e left join public.user_profiles up on up.user_id = e.creado_por and up.account_id = v_cuenta and up.active
     where e.account_id = v_cuenta and e.company_id = p_company and e.mes = p_mes and e.creado_at > v_desde and e.creado_at < p_hasta and e.creado_por is not null and e.anulado_at is null;
end $$;
revoke all on function public._conta_cobro_cambios(uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public._conta_cobro_peticion_avisar(p_cuenta uuid, p_user uuid, p_company uuid, p_mes text, p_texto text)
returns void language sql security definer set search_path = public as $$
  insert into public.conta_crm_aviso (account_id, user_id, texto, url)
  select p_cuenta, p_user, left(p_texto, 1000), format('/conta/ventas/clientes-y-cuotas/cuotas-del-mes?empresa=%s&mes=%s', p_company, p_mes)
   where exists (select 1 from public.user_profiles up where up.user_id = p_user and up.account_id = p_cuenta and up.active)
$$;
revoke all on function public._conta_cobro_peticion_avisar(uuid, uuid, uuid, text, text) from public, anon, authenticated;

-- ── Lo que necesita la pantalla ─────────────────────────────────────────────
create or replace function public.conta_cobro_quien_prepara(p_company uuid, p_mes text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; v_yo uuid := auth.uid(); v_n int; v_mios int; v_lista jsonb; v_pet jsonb; v_dev jsonb; v_ult jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  with c as materialized (select * from public._conta_cobro_cambios(p_company, p_mes, now()))
  select count(*), count(*) filter (where c.o_quien = v_yo),
         coalesce((select jsonb_agg(jsonb_build_object('cuando', z.o_cuando, 'quien', z.o_quien_name, 'mio', z.o_quien = v_yo, 'cliente', z.name, 'que', z.o_que) order by z.o_cuando desc)
                     from (select c2.*, pa.name from c c2 left join public.party pa on pa.id = c2.o_party and pa.account_id = v_cuenta order by c2.o_cuando desc limit 100) z), '[]'::jsonb)
    into v_n, v_mios, v_lista from c;
  select jsonb_build_object('id', p.id, 'por', p.pedida_por_name, 'mia', p.pedida_por = v_yo, 'cuando', p.pedida_at, 'nota', p.nota, 'n', p.n, 'total_cent', p.total_cent)
    into v_pet from public.conta_cobro_peticion p where p.company_id = p_company and p.mes = p_mes and p.estado = 'pendiente';
  -- La devuelta se enseña hasta que se pida otra vez o se apruebe.
  select case when x.estado = 'devuelta' then jsonb_build_object('por', x.resuelta_por_name, 'cuando', x.resuelta_at, 'motivo', x.motivo) end
    into v_dev from (select * from public.conta_cobro_peticion p where p.company_id = p_company and p.mes = p_mes order by p.pedida_at desc limit 1) x
   where not exists (select 1 from public.conta_cuota_aprobacion a where a.company_id = p_company and a.mes = p_mes and a.aprobada_at > x.resuelta_at);
  select jsonb_build_object('misma_persona', q.misma_persona, 'cambios', q.cambios, 'propios', q.propios, 'pedida_por', p.pedida_por_name)
    into v_ult from public.conta_cuota_aprobacion a join public.conta_cobro_aprobacion_quien q on q.aprobacion_id = a.id left join public.conta_cobro_peticion p on p.id = q.peticion_id
   where a.company_id = p_company and a.mes = p_mes and a.estado = 'vigente';
  return jsonb_build_object('cambios', v_lista, 'n', v_n, 'mios', v_mios, 'peticion', v_pet, 'devuelta', v_dev, 'aprobada', v_ult,
    'puedo_pedir', p_mes >= public._conta_cuota_mes_hoy() and public.current_user_is_admin_or_manager_of(v_cuenta)
      and exists (select 1 from public.conta_cobro_aprobador ap join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active where ap.company_id = p_company and ap.user_id <> v_yo));
end $$;
revoke all on function public.conta_cobro_quien_prepara(uuid, text) from public, anon;
grant execute on function public.conta_cobro_quien_prepara(uuid, text) to authenticated;

create or replace function public.conta_cobro_pedir(p_company uuid, p_mes text, p_n integer, p_total_cent bigint, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_yo uuid := auth.uid(); v_quien text := public.conta_nombre_actor(); v_nota text := nullif(btrim(p_nota), ''); v_id uuid; v_x record; v_nombres text[] := '{}'; v_txt text;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not (public.belongs_to_account(v_cuenta) and public._acc_empresa_ok(p_company)) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then raise exception 'Solo un administrador o un encargado pide la aprobación del cobro.' using errcode = '42501'; end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_mes < public._conta_cuota_mes_hoy() then raise exception 'Ese mes ya pasó: no se pide su aprobación.' using errcode = '22023'; end if;
  if coalesce(p_n, 0) <= 0 or coalesce(p_total_cent, 0) <= 0 then raise exception 'No hay nada que cobrar en %.', public._conta_cobro_mes_texto(p_mes) using errcode = 'P0001'; end if;
  if length(v_nota) > 500 then raise exception 'La nota es demasiado larga (500 letras como mucho).' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cobro-peticion:' || p_company::text || ':' || p_mes, 0));
  update public.conta_cobro_peticion set estado = 'retirada', resuelta_por = v_yo, resuelta_por_name = v_quien, resuelta_at = now(), motivo = 'Se ha vuelto a pedir.'
   where company_id = p_company and mes = p_mes and estado = 'pendiente';
  insert into public.conta_cobro_peticion (account_id, company_id, mes, pedida_por, pedida_por_name, pedida_at, nota, n, total_cent)
  values (v_cuenta, p_company, p_mes, v_yo, v_quien, clock_timestamp(), v_nota, p_n, p_total_cent) returning id into v_id;
  v_txt := format('%s te pide que apruebes el cobro de %s: %s, %s cliente%s.%s', coalesce(v_quien, 'Una persona'), public._conta_cobro_mes_texto(p_mes), public._conta_cuota_euros(p_total_cent), p_n,
                  case when p_n = 1 then '' else 's' end, coalesce(' «' || v_nota || '»', ''));
  for v_x in select ap.user_id, coalesce(up.display_name, 'una persona') nombre from public.conta_cobro_aprobador ap
              join public.user_profiles up on up.user_id = ap.user_id and up.account_id = v_cuenta and up.active where ap.company_id = p_company and ap.user_id <> v_yo order by 2 loop
    perform public._conta_cobro_peticion_avisar(v_cuenta, v_x.user_id, p_company, p_mes, v_txt);
    v_nombres := v_nombres || v_x.nombre;
  end loop;
  if cardinality(v_nombres) = 0 then raise exception 'No hay nadie más con el permiso «Aprobar cuotas» en esta empresa.' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', v_id, 'frase', format('Pedida la aprobación de %s: %s. Avisada%s: %s.', public._conta_cobro_mes_texto(p_mes), public._conta_cuota_euros(p_total_cent),
    case when cardinality(v_nombres) = 1 then ' una persona' else ' ' || cardinality(v_nombres) || ' personas' end, array_to_string(v_nombres, ', ')));
end $$;
revoke all on function public.conta_cobro_pedir(uuid, text, integer, bigint, text) from public, anon;
grant execute on function public.conta_cobro_pedir(uuid, text, integer, bigint, text) to authenticated;

-- Devolverla (quien aprueba, con motivo) o retirarla (quien la hizo). Aprobarla es aprobar el cobro, por donde siempre.
create or replace function public.conta_cobro_peticion_contestar(p_id uuid, p_que text, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_p public.conta_cobro_peticion; v_yo uuid := auth.uid(); v_quien text := public.conta_nombre_actor(); v_motivo text := nullif(btrim(p_motivo), '');
begin
  select * into v_p from public.conta_cobro_peticion where id = p_id for update;
  if v_p.id is null or not (public.belongs_to_account(v_p.account_id) and public._acc_empresa_ok(v_p.company_id)) then raise exception 'Esa petición no está.' using errcode = 'P0002'; end if;
  if v_p.estado <> 'pendiente' then raise exception 'Esa petición ya está contestada.' using errcode = '22023'; end if;
  if p_que = 'devolver' then
    if not public._conta_cuota_es_aprobador(v_p.company_id) then raise exception 'Solo una persona con el permiso «Aprobar cuotas» devuelve la petición.' using errcode = '42501'; end if;
    if v_motivo is null then raise exception 'Para devolverla, di qué hay que corregir.' using errcode = '22023'; end if;
    if length(v_motivo) > 500 then raise exception 'El motivo es demasiado largo (500 letras como mucho).' using errcode = '22023'; end if;
  elsif p_que = 'retirar' then
    if v_p.pedida_por is distinct from v_yo then raise exception 'La petición solo la retira quien la hizo.' using errcode = '42501'; end if;
  else raise exception 'Solo se puede devolver o retirar.' using errcode = '22023'; end if;
  update public.conta_cobro_peticion set estado = case p_que when 'devolver' then 'devuelta' else 'retirada' end, resuelta_por = v_yo, resuelta_por_name = v_quien, resuelta_at = clock_timestamp(), motivo = v_motivo where id = p_id;
  if p_que = 'retirar' then return jsonb_build_object('frase', format('Retirada la petición de %s.', public._conta_cobro_mes_texto(v_p.mes))); end if;
  if v_p.pedida_por <> v_yo then
    perform public._conta_cobro_peticion_avisar(v_p.account_id, v_p.pedida_por, v_p.company_id, v_p.mes,
      format('%s te devuelve el cobro de %s sin aprobar: «%s»', coalesce(v_quien, 'Una persona'), public._conta_cobro_mes_texto(v_p.mes), v_motivo));
  end if;
  return jsonb_build_object('frase', format('Devuelto el cobro de %s a %s, con tu motivo.', public._conta_cobro_mes_texto(v_p.mes), coalesce(v_p.pedida_por_name, 'quien lo pidió')));
end $$;
revoke all on function public.conta_cobro_peticion_contestar(uuid, text, text) from public, anon;
grant execute on function public.conta_cobro_peticion_contestar(uuid, text, text) to authenticated;

-- ── Al aprobar: queda escrito quién lo preparó, y la petición se cierra. Nunca frena la aprobación. ───────────────
create or replace function public._conta_cobro_aprobacion_apuntar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_n int; v_mios int; v_p public.conta_cobro_peticion;
begin
  begin
    select count(*), count(*) filter (where c.o_quien = new.aprobada_por) into v_n, v_mios from public._conta_cobro_cambios(new.company_id, new.mes, new.aprobada_at) c;
    update public.conta_cobro_peticion set estado = 'aprobada', resuelta_por = new.aprobada_por, resuelta_por_name = new.aprobada_por_name, resuelta_at = now()
     where company_id = new.company_id and mes = new.mes and estado = 'pendiente' returning * into v_p;
    insert into public.conta_cobro_aprobacion_quien (aprobacion_id, account_id, company_id, mes, cambios, propios, misma_persona, peticion_id)
    values (new.id, new.account_id, new.company_id, new.mes, v_n, v_mios, v_n > 0 and v_mios = v_n and (v_p.id is null or v_p.pedida_por = new.aprobada_por), v_p.id) on conflict do nothing;
    if v_p.id is not null and v_p.pedida_por is distinct from new.aprobada_por then
      perform public._conta_cobro_peticion_avisar(new.account_id, v_p.pedida_por, new.company_id, new.mes,
        format('%s ha aprobado el cobro de %s que pediste: %s.', coalesce(new.aprobada_por_name, 'Una persona'), public._conta_cobro_mes_texto(new.mes), public._conta_cuota_euros(new.total_cent)));
    end if;
  exception when others then
    raise warning 'PAP1 · La aprobación se ha guardado, pero no quién la preparó: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function public._conta_cobro_aprobacion_apuntar() from public, anon, authenticated;
drop trigger if exists conta_cuota_aprobacion_quien on public.conta_cuota_aprobacion;
create trigger conta_cuota_aprobacion_quien after insert on public.conta_cuota_aprobacion for each row execute function public._conta_cobro_aprobacion_apuntar();

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
