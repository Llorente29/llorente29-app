-- supabase/migrations/20261224T0915_k3xvyw_ren5_renta_anterior.sql
--
-- cambia: public.conta_renta_quitar(uuid,uuid[]) · prueba: supabase/staging/sql/20261224_ren5_renta_anterior_prueba.sql
-- cambia: public.conta_renta_persona · prueba: supabase/staging/sql/20261224_ren5_renta_anterior_prueba.sql
--
-- REN5 · LA RENTA DEL AÑO ANTERIOR (Julio, 24/12: «Sí, con vista previa antes de guardar»).
-- Lo personal del modelo 100 ya presentado (familia, comunidad, casas, alquiler) se guarda una vez y rellena la renta del año siguiente.
--   1. conta_renta_anterior: una fila por persona (su NIF) y ejercicio. Vale también para quien aún no tiene ficha en Sumied.
--   2. conta_renta_anterior_mirar: la vista previa. Dice de quién es cada una y si ya estaba. No guarda nada.
--   3. conta_renta_anterior_cargar: guarda, y rellena las rentas ya abiertas que sigan sin familia. Nunca pisa lo que haya puesto una persona.
--   4. Al abrir una renta, si está la del año anterior, la familia y la comunidad salen puestas (disparador del declarante).
--   5. conta_renta_quitar (misma firma): una familia que puso Sumied y nadie ha tocado no impide quitar la renta.
-- Solo quien lleva Renta. No cambia ninguna fila al aplicarse. Nada en el camino del pedido. No manda nada a ningún cliente.
-- Vuelta atrás: supabase/vuelta-atras/20261224T0915_k3xvyw_ren5_renta_anterior.down.sql

select public._respaldar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261224T0915_k3xvyw_ren5_renta_anterior');

-- ── 1 · La tabla ──
create table if not exists public.conta_renta_anterior (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  nif text not null check (nif ~ '^[A-Z0-9]{9}$'),
  ejercicio int not null check (ejercicio between 2020 and 2100),
  nombre text not null check (length(btrim(nombre)) between 1 and 200),
  -- {modalidad, comunidad, presentada, justificante, personas: [...], casas: [...], alquiler, actividad}
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object'),
  resultado_cents bigint,
  creado_por uuid default auth.uid(),
  creado_at timestamptz not null default now(),
  cambiado_at timestamptz not null default now(),
  unique (account_id, nif, ejercicio)
);
comment on table public.conta_renta_anterior is 'REN5 · Lo personal del modelo 100 presentado de un año, leído de su PDF: rellena la renta del siguiente. Una fila por NIF y ejercicio.';
alter table public.conta_renta_anterior enable row level security;
drop policy if exists conta_renta_anterior_cuenta on public.conta_renta_anterior;
create policy conta_renta_anterior_cuenta on public.conta_renta_anterior for all to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[])) with check (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists renta_quien on public.conta_renta_anterior;
create policy renta_quien on public.conta_renta_anterior as restrictive for all to authenticated
  using (account_id = any ((select public._conta_renta_cuentas())::uuid[])) with check (account_id = any ((select public._conta_renta_cuentas())::uuid[]));
revoke all on public.conta_renta_anterior from public, anon, authenticated;
grant select on public.conta_renta_anterior to authenticated;
grant all on public.conta_renta_anterior to service_role;

-- ── 2 · Rellenar una renta con la del año anterior ──
-- Solo si la familia sigue como al abrirla (el declarante solo y sin fecha de nacimiento). Devuelve si ha rellenado algo.
create or replace function public._conta_renta_rellenar(p_declaracion uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; a public.conta_renta_anterior; yo public.conta_renta_persona; x jsonb; i integer := 1; v_nac date;
begin
  select * into d from public.conta_renta_declaracion where id = p_declaracion;
  if d.id is null or d.estado in ('presentada', 'rectificada') then return false; end if;
  if (select count(*) from public.conta_renta_persona q where q.declaracion_id = d.id) <> 1 then return false; end if;
  select * into yo from public.conta_renta_persona q where q.declaracion_id = d.id and q.papel = 'declarante';
  if yo.id is null or yo.fecha_nacimiento is not null or nullif(yo.datos ->> 'comunidad', '') is not null then return false; end if;
  select r.* into a from public.conta_renta_anterior r join public.party p on p.id = d.titular_party_id and p.account_id = d.account_id
   where r.account_id = d.account_id and r.nif = public.party_nif(p.tax_id) and r.ejercicio = d.ejercicio - 1;
  if a.id is null then return false; end if;
  for x in select e from jsonb_array_elements(coalesce(a.datos -> 'personas', '[]'::jsonb)) e loop
    v_nac := nullif(x ->> 'nacimiento', '')::date;
    if x ->> 'papel' = 'declarante' then
      update public.conta_renta_persona set fecha_nacimiento = v_nac, discapacidad = nullif(x ->> 'discapacidad', '')::integer,
             datos = datos || jsonb_build_object('comunidad', a.datos ->> 'comunidad', 'nif', a.nif, 'origen', 'renta_anterior')
       where id = yo.id;
    else
      i := i + 1;
      insert into public.conta_renta_persona (account_id, declaracion_id, papel, nombre, fecha_nacimiento, discapacidad, datos, orden)
      values (d.account_id, d.id, x ->> 'papel', left(btrim(x ->> 'nombre'), 200), v_nac, nullif(x ->> 'discapacidad', '')::integer,
              jsonb_strip_nulls(jsonb_build_object('nif', x ->> 'nif', 'vinculacion', x ->> 'vinculacion', 'origen', 'renta_anterior')), i);
    end if;
  end loop;
  -- La pre-renta que hubiera se hizo sin la familia: que se vea vieja.
  update public.conta_renta_declaracion set modalidad = modalidad where id = d.id;
  return true;
end $$;
revoke all on function public._conta_renta_rellenar(uuid) from public, anon, authenticated;

create or replace function public._conta_renta_persona_rellenar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._conta_renta_rellenar(new.declaracion_id);
  return null;
end $$;
revoke all on function public._conta_renta_persona_rellenar() from public, anon, authenticated;
drop trigger if exists conta_renta_persona_rellenar on public.conta_renta_persona;
create trigger conta_renta_persona_rellenar after insert on public.conta_renta_persona for each row
  when (new.papel = 'declarante' and new.fecha_nacimiento is null) execute function public._conta_renta_persona_rellenar();

-- ── 3 · Mirar y cargar ──
-- Lo que llega de cada renta: {nif, ejercicio, nombre, resultado, datos}. Lanza si algo no vale, diciendo de quién.
create or replace function public._conta_renta_anterior_valida(p_renta jsonb) returns void
language plpgsql immutable set search_path = public as $$
declare v_quien text := coalesce(nullif(btrim(p_renta ->> 'nombre'), ''), p_renta ->> 'nif', 'una renta sin nombre'); x jsonb; v_nac date;
begin
  if coalesce(p_renta ->> 'nif', '') !~ '^[A-Z0-9]{9}$' or nullif(btrim(p_renta ->> 'nombre'), '') is null then raise exception 'RENTA · a la de % le falta el NIF o el nombre.', v_quien using errcode = '22023'; end if;
  if coalesce(p_renta ->> 'ejercicio', '') !~ '^20[2-9][0-9]$' then raise exception 'RENTA · la de % no dice de qué ejercicio es.', v_quien using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p_renta -> 'datos' -> 'personas'), '') <> 'array'
     or (select count(*) from jsonb_array_elements(p_renta -> 'datos' -> 'personas') e where e ->> 'papel' = 'declarante') <> 1
     or (select count(*) from jsonb_array_elements(p_renta -> 'datos' -> 'personas') e where e ->> 'papel' = 'conyuge') > 1
     or jsonb_array_length(p_renta -> 'datos' -> 'personas') > 30 then
    raise exception 'RENTA · la familia de % no llega bien.', v_quien using errcode = '22023';
  end if;
  for x in select e from jsonb_array_elements(p_renta -> 'datos' -> 'personas') e loop
    if coalesce(x ->> 'papel', '') not in ('declarante', 'conyuge', 'descendiente', 'ascendiente') or nullif(btrim(x ->> 'nombre'), '') is null then
      raise exception 'RENTA · la familia de % no llega bien.', v_quien using errcode = '22023';
    end if;
    begin
      v_nac := nullif(x ->> 'nacimiento', '')::date;
      if v_nac < date '1900-01-01' or v_nac > make_date((p_renta ->> 'ejercicio')::integer, 12, 31) or coalesce(nullif(x ->> 'discapacidad', '')::integer, 0) not between 0 and 100 then raise exception 'x'; end if;
    exception when others then raise exception 'RENTA · una fecha de la familia de % no vale.', v_quien using errcode = '22023'; end;
  end loop;
end $$;
revoke all on function public._conta_renta_anterior_valida(jsonb) from public, anon, authenticated;

-- De quién es cada una: el cliente con ese NIF (el activo, si hay varios), si ya estaba guardada y si su renta siguiente está abierta.
create or replace function public.conta_renta_anterior_mirar(p_cuenta uuid, p_ejercicio integer, p_nifs text[])
returns table (nif text, cliente uuid, cliente_nombre text, activo boolean, ya boolean, abierta boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  if coalesce(cardinality(p_nifs), 0) > 1000 then raise exception 'RENTA · demasiadas de una vez: hasta 1.000.' using errcode = '22023'; end if;
  return query
    select n.nif, c.id, c.nombre, coalesce(c.activo, false),
           exists (select 1 from public.conta_renta_anterior a where a.account_id = p_cuenta and a.nif = n.nif and a.ejercicio = p_ejercicio),
           exists (select 1 from public.conta_renta_declaracion d where d.account_id = p_cuenta and d.titular_party_id = c.id and d.ejercicio = p_ejercicio + 1)
      from (select distinct u as nif from unnest(p_nifs) u) n
      left join (select distinct on (public.party_nif(p.tax_id)) public.party_nif(p.tax_id) as su_nif, p.id, btrim(p.name) as nombre, s.estado = 'activo' as activo
                   from public.party p left join public.conta_crm_cliente_estado s on s.party_id = p.id and s.account_id = p.account_id
                  where p.account_id = p_cuenta and p.archived_at is null and public.party_nif(p.tax_id) = any (p_nifs)
                  order by public.party_nif(p.tax_id), (s.estado = 'activo') desc nulls last, p.created_at, p.id) c on c.su_nif = n.nif;
end $$;

create or replace function public.conta_renta_anterior_cargar(p_cuenta uuid, p_rentas jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare x jsonb; d record; v_n integer := 0; v_ya integer := 0; v_rell integer := 0; v_nueva boolean;
begin
  perform public._conta_renta_exigir(p_cuenta);
  if p_rentas is null or jsonb_typeof(p_rentas) <> 'array' or jsonb_array_length(p_rentas) not between 1 and 200 then
    raise exception 'RENTA · se cargan de 1 a 200 de una vez.' using errcode = '22023';
  end if;
  for x in select e from jsonb_array_elements(p_rentas) e loop
    perform public._conta_renta_anterior_valida(x);
    insert into public.conta_renta_anterior as a (account_id, nif, ejercicio, nombre, datos, resultado_cents)
    values (p_cuenta, x ->> 'nif', (x ->> 'ejercicio')::integer, left(btrim(x ->> 'nombre'), 200), x -> 'datos', nullif(x ->> 'resultado', '')::bigint)
    on conflict (account_id, nif, ejercicio) do update set nombre = excluded.nombre, datos = excluded.datos, resultado_cents = excluded.resultado_cents, cambiado_at = now()
    returning (xmax = 0) into v_nueva;
    if v_nueva then v_n := v_n + 1; else v_ya := v_ya + 1; end if;
    for d in select z.id from public.conta_renta_declaracion z join public.party p on p.id = z.titular_party_id and p.account_id = z.account_id
              where z.account_id = p_cuenta and z.ejercicio = (x ->> 'ejercicio')::integer + 1 and public.party_nif(p.tax_id) = x ->> 'nif' loop
      if public._conta_renta_rellenar(d.id) then v_rell := v_rell + 1; end if;
    end loop;
  end loop;
  return jsonb_build_object('nuevas', v_n, 'sustituidas', v_ya, 'rellenadas', v_rell);
end $$;

-- ── 4 · Quitar ──
create or replace function public.conta_renta_quitar(p_cuenta uuid, p_declaraciones uuid[]) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d record; v_n integer := 0;
begin
  perform public._conta_renta_exigir(p_cuenta);
  for d in select x.id, x.estado, x.crm_registro_id, coalesce(p.name, 'sin nombre') nombre from public.conta_renta_declaracion x
             left join public.party p on p.id = x.titular_party_id and p.account_id = x.account_id
            where x.account_id = p_cuenta and x.id = any (p_declaraciones) for update of x loop
    if d.estado in ('presentada', 'rectificada') or exists (select 1 from public.conta_renta_dato z where z.declaracion_id = d.id and z.origen <> 'sumied')
       or exists (select 1 from public.conta_renta_calculo z where z.declaracion_id = d.id)
       or exists (select 1 from public.conta_renta_persona z where z.declaracion_id = d.id and (z.papel <> 'declarante' or z.fecha_nacimiento is not null)
                    and z.datos ->> 'origen' is distinct from 'renta_anterior') then
      raise exception 'RENTA · la de % ya tiene datos: no se quita. Si no se va a hacer, pásala a «No la hacemos».', d.nombre using errcode = '22023';
    end if;
    if d.crm_registro_id is not null then
      update public.conta_crm_registro set archivado_at = now() where id = d.crm_registro_id and archivado_at is null;
    end if;
    delete from public.conta_renta_declaracion where id = d.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke all on function public.conta_renta_anterior_mirar(uuid, integer, text[]), public.conta_renta_anterior_cargar(uuid, jsonb) from public, anon;
grant execute on function public.conta_renta_anterior_mirar(uuid, integer, text[]), public.conta_renta_anterior_cargar(uuid, jsonb) to authenticated, service_role;

-- Los permisos de ERP10: la tabla y las funciones nuevas, clasificadas.
do $$
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_anterior') then
    perform public._acc_politica_poner('conta_renta_anterior');
  end if;
end $$;
