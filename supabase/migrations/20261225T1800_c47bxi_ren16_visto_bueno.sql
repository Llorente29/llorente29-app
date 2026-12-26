-- supabase/migrations/20261225T1800_c47bxi_ren16_visto_bueno.sql
--
-- REN16 · EL CLIENTE VE SU RESULTADO Y EL PRECIO, Y LO APRUEBA EN SU ENLACE (Julio, 25/12: «Al aprobarla, antes de presentar»). Sin el pago: eso va aparte.
--   1. conta_renta_visto: lo que el despacho le enseña (resultado, precio y una nota) y lo que contesta: la aprueba o cuenta su duda. Enseñar otra cosa es
--      otra fila y la de antes deja de valer: así queda qué aprobó exactamente.
--   2. Lo que hace el cliente lo llama solo el servidor (conta-renta-papeles), detrás de la llave del enlace y de su DNI.
--   3. Al aprobar, el precio de esa renta queda fijo (conta_renta_precio, REN15): no se mueve aunque cambien las tarifas.
-- Va detrás de 20261225T1700_c47bxi_ren15_tarifas.sql. Solo añade. No cambia ninguna fila. No cobra ni factura, y no manda nada a ningún cliente.
-- En la ficha del CRM solo se apunta que la ha aprobado o que tiene una duda: ni el resultado ni el precio ni lo que escribe.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1800_c47bxi_ren16_visto_bueno.down.sql

create table if not exists public.conta_renta_visto (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  declaracion_id uuid not null references public.conta_renta_declaracion(id) on delete cascade,
  -- Más de cero, a pagar; menos, a devolver (como conta_renta_declaracion.resultado_cents).
  resultado_cents bigint not null check (resultado_cents between -100000000000 and 100000000000),
  precio_cents bigint not null check (precio_cents between 0 and 1000000),
  modalidad text not null check (modalidad in ('individual', 'conjunta')),
  nota text check (length(nota) between 1 and 1000),
  puesto_por uuid default auth.uid(),
  puesto_at timestamptz not null default clock_timestamp(),
  retirado_at timestamptz,
  visto_at timestamptz,
  aprobado_at timestamptz,
  -- Con qué enlace lo aprobó.
  enlace_id uuid references public.conta_renta_enlace(id) on delete set null,
  duda text check (length(duda) between 1 and 1000),
  duda_at timestamptz
);
create unique index if not exists conta_renta_visto_vivo on public.conta_renta_visto (declaracion_id) where retirado_at is null;
create index if not exists conta_renta_visto_declaracion_idx on public.conta_renta_visto (declaracion_id);
create index if not exists conta_renta_visto_enlace_idx on public.conta_renta_visto (enlace_id);
comment on table public.conta_renta_visto is 'REN16 · El resultado y el precio que se le enseñan a un cliente, y si los aprueba. Uno vivo por renta; los de antes se quedan.';
alter table public.conta_renta_visto enable row level security;
revoke all on public.conta_renta_visto from public, anon, authenticated;
grant all on public.conta_renta_visto to service_role;

-- ── El despacho ──
-- p_precio es el que tiene delante quien lo enseña: si entre tanto ha cambiado, no vale.
create or replace function public.conta_renta_visto_poner(p_declaracion uuid, p_resultado_cents bigint, p_precio_cents bigint, p_nota text default null) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; v_precio bigint; v_cierre text; v_id uuid;
begin
  d := public._conta_renta_suya(p_declaracion);
  perform 1 from public.conta_renta_declaracion where id = d.id for update;
  select s.cierre into v_cierre from public.conta_crm_registro r join public.conta_crm_paso s on s.id = r.paso_id where r.id = d.crm_registro_id;
  if d.estado in ('presentada', 'rectificada') or v_cierre is not null then raise exception 'RENTA · esta renta está cerrada: no hay nada que aprobar.' using errcode = '22023'; end if;
  if p_resultado_cents is null or p_resultado_cents not between -100000000000 and 100000000000 then raise exception 'RENTA · falta el resultado de la renta.' using errcode = '22023'; end if;
  if length(btrim(p_nota)) > 1000 then raise exception 'RENTA · la nota es demasiado larga: hasta 1.000 letras.' using errcode = '22023'; end if;
  select x.total_cents into v_precio from public.conta_renta_precios(d.account_id, d.ejercicio, d.id) x;
  if v_precio is null then raise exception 'RENTA · ponle antes el precio, en «Precio».' using errcode = '22023'; end if;
  if v_precio is distinct from p_precio_cents then raise exception 'RENTA · el precio de esta renta acaba de cambiar. Míralo y vuelve a enseñársela.' using errcode = '40001'; end if;
  update public.conta_renta_visto set retirado_at = now() where declaracion_id = d.id and retirado_at is null;
  insert into public.conta_renta_visto (account_id, declaracion_id, resultado_cents, precio_cents, modalidad, nota)
  values (d.account_id, d.id, p_resultado_cents, v_precio, d.modalidad, nullif(btrim(p_nota), '')) returning id into v_id;
  return v_id;
end $$;

-- Deja de enseñársela. Lo que aprobó se queda guardado, sin valer.
create or replace function public.conta_renta_visto_retirar(p_declaracion uuid) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare d public.conta_renta_declaracion; n integer;
begin
  d := public._conta_renta_suya(p_declaracion);
  update public.conta_renta_visto set retirado_at = now() where declaracion_id = d.id and retirado_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Lo que se le ha enseñado a cada una de un ejercicio, para la mesa y el panel.
create or replace function public.conta_renta_vistos(p_cuenta uuid, p_ejercicio integer)
returns table (id uuid, declaracion_id uuid, resultado_cents bigint, precio_cents bigint, modalidad text, nota text, puesto_at timestamptz, puesto_por uuid, visto_at timestamptz, aprobado_at timestamptz, duda text, duda_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public._conta_renta_exigir(p_cuenta);
  return query select v.id, v.declaracion_id, v.resultado_cents, v.precio_cents, v.modalidad, v.nota, v.puesto_at, v.puesto_por, v.visto_at, v.aprobado_at, v.duda, v.duda_at
                 from public.conta_renta_visto v join public.conta_renta_declaracion d on d.id = v.declaracion_id
                where d.account_id = p_cuenta and d.ejercicio = p_ejercicio and v.retirado_at is null;
end $$;

-- ── El cliente (solo el servidor) ──
create or replace function public._conta_renta_visto_dar(v public.conta_renta_visto) returns jsonb
language sql immutable set search_path = public as $$
  select case when v.id is not null then jsonb_build_object('id', v.id, 'resultado_cents', v.resultado_cents, 'precio_cents', v.precio_cents, 'modalidad', v.modalidad, 'nota', v.nota, 'puesto_at', v.puesto_at,
                                                           'aprobado_at', v.aprobado_at, 'duda', v.duda, 'duda_at', v.duda_at) end
$$;

-- Lo que se le enseña ahora. Null si nada. La primera vez que lo abre queda apuntado.
create or replace function public.conta_renta_enlace_visto(p_enlace uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; v public.conta_renta_visto;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  update public.conta_renta_visto set visto_at = coalesce(visto_at, now()) where declaracion_id = e.declaracion_id and retirado_at is null returning * into v;
  return public._conta_renta_visto_dar(v);
end $$;

-- La aprueba (sin p_duda) o cuenta su duda. p_visto es lo que tenía delante: si el despacho le enseña otra cosa entre tanto, no vale.
create or replace function public.conta_renta_enlace_contestar(p_enlace uuid, p_visto uuid, p_duda text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare e public.conta_renta_enlace; v public.conta_renta_visto; g public.conta_crm_registro; v_duda text := nullif(btrim(p_duda), ''); v_avisar boolean; v_texto text; v_quien uuid;
begin
  e := public._conta_renta_enlace_vivo(p_enlace);
  -- El mismo orden que el despacho al enseñarla: primero la renta.
  perform 1 from public.conta_renta_declaracion where id = e.declaracion_id for update;
  select * into v from public.conta_renta_visto x where x.id = p_visto and x.declaracion_id = e.declaracion_id and x.retirado_at is null for update;
  if v.id is null then raise exception 'Tu asesoría acaba de cambiar algo de tu renta. Vuelve a abrir el enlace para verlo.' using errcode = '22023'; end if;
  if v.aprobado_at is not null then return public._conta_renta_visto_dar(v); end if;
  if length(v_duda) > 1000 then raise exception 'Lo que has escrito es demasiado largo.' using errcode = '22023'; end if;
  if v_duda is not null then
    v_avisar := v.duda_at is null or v.duda_at < now() - interval '1 hour';
    update public.conta_renta_visto set duda = v_duda, duda_at = now() where id = v.id returning * into v;
    v_texto := 'tiene una duda antes de aprobar su renta.';
  else
    v_avisar := true;
    update public.conta_renta_visto set aprobado_at = now(), enlace_id = e.id where id = v.id returning * into v;
    insert into public.conta_renta_precio as z (declaracion_id, account_id, fijo_cents, motivo)
    values (e.declaracion_id, e.account_id, v.precio_cents, 'Aprobado por el cliente el ' || to_char(now() at time zone 'Europe/Madrid', 'DD/MM/YYYY'))
    on conflict (declaracion_id) do update set fijo_cents = excluded.fijo_cents, motivo = excluded.motivo, cambiado_por = null, cambiado_at = clock_timestamp();
    v_texto := 'ha aprobado su renta y el precio.';
  end if;
  if v_avisar then
    select r.* into g from public.conta_crm_registro r join public.conta_renta_declaracion d on d.crm_registro_id = r.id where d.id = e.declaracion_id;
    if g.id is not null then
      insert into public.conta_crm_actividad (account_id, registro_id, tipo, datos, origen) values (e.account_id, g.id, 'sistema', jsonb_build_object('texto', 'El cliente ' || v_texto), 'renta');
      v_quien := coalesce(g.responsable_id, v.puesto_por, e.creado_por);
      if v_quien is not null then perform public._conta_crm_avisar(e.account_id, v_quien, g.titulo || ': ' || v_texto, 'registro', g.id, g.id); end if;
    end if;
  end if;
  return public._conta_renta_visto_dar(v);
end $$;

revoke all on function public._conta_renta_visto_dar(public.conta_renta_visto), public.conta_renta_enlace_visto(uuid), public.conta_renta_enlace_contestar(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.conta_renta_enlace_visto(uuid), public.conta_renta_enlace_contestar(uuid, uuid, text) to service_role;
revoke all on function public.conta_renta_visto_poner(uuid, bigint, bigint, text), public.conta_renta_visto_retirar(uuid), public.conta_renta_vistos(uuid, integer) from public, anon;
grant execute on function public.conta_renta_visto_poner(uuid, bigint, bigint, text), public.conta_renta_visto_retirar(uuid), public.conta_renta_vistos(uuid, integer) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'conta_renta_visto') then
    perform public._acc_politica_poner('conta_renta_visto');
  end if;
end $$;
