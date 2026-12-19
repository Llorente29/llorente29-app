-- supabase/migrations/20261219T1910_exi1_existencias_autonomo.sql
--
-- EXI1 (19/12) · Las existencias del autónomo en estimación directa: valor inicial y final de cada ejercicio por actividad. La variación
-- (inicial − final) va al libro el 31/12: si bajan, gasto grupo 02 (casilla 0182); si suben, ingreso grupo 09 (casilla 0177), como los grupos
-- de ERP10. Entra en el 130 del 4T y en la Renta. Se teclea en la ficha del 130 (Ajustes), junto a la amortización.
-- SOLO AÑADE: una tabla y una función nuevas. No cambia ninguna función ni dato. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1910_exi1_existencias_autonomo.down.sql
create table if not exists public.conta_estimacion_existencias (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company_id uuid not null references public.company(id) on delete cascade,
  actividad_id uuid not null references public.company_activity(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  inicial numeric(14, 2) not null default 0 check (inicial >= 0),
  final numeric(14, 2) not null default 0 check (final >= 0),
  cambiado_en timestamptz not null default now(),
  cambiado_por_nombre text,
  unique (actividad_id, ejercicio)
);
comment on table public.conta_estimacion_existencias is
  'EXI1 · Existencias iniciales y finales del ejercicio por actividad del autónomo (estimación directa). La variación va al libro el 31/12 (gasto grupo 02 o ingreso grupo 09).';
alter table public.conta_estimacion_existencias enable row level security;
drop policy if exists conta_estimacion_existencias_leer on public.conta_estimacion_existencias;
create policy conta_estimacion_existencias_leer on public.conta_estimacion_existencias for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_estimacion_existencias from anon, authenticated;
grant select on public.conta_estimacion_existencias to authenticated;
grant all on public.conta_estimacion_existencias to service_role;

create or replace function public.conta_estimacion_existencias_poner(p_company uuid, p_actividad uuid, p_ejercicio integer, p_inicial numeric, p_final numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_account uuid := public._conta_estimacion_empresa(p_company);
  v_act text;
  v_var numeric;
  f text;
begin
  select coalesce(erp10_number::text || ' ', '') || description into v_act from public.company_activity where id = p_actividad and company_id = p_company;
  if v_act is null then raise exception 'Esa actividad no es de esta empresa.' using errcode = '22023'; end if;
  if p_ejercicio is null or p_ejercicio not between 2000 and 2100 then raise exception 'El ejercicio no es válido.' using errcode = '22023'; end if;
  if (p_inicial is null) <> (p_final is null) then raise exception 'Pon las existencias iniciales y las finales (0 si no hay).' using errcode = '22023'; end if;
  if (p_inicial is not null and (p_inicial < 0 or p_inicial <> round(p_inicial, 2))) or (p_final is not null and (p_final < 0 or p_final <> round(p_final, 2))) then
    raise exception 'Las existencias son importes positivos con dos decimales como mucho.' using errcode = '22023'; end if;
  if coalesce(p_inicial, 0) = 0 and coalesce(p_final, 0) = 0 then
    delete from public.conta_estimacion_existencias where actividad_id = p_actividad and ejercicio = p_ejercicio;
    return jsonb_build_object('texto', format('Guardado: sin existencias en %s para la actividad «%s».', p_ejercicio, v_act));
  end if;
  insert into public.conta_estimacion_existencias (account_id, company_id, actividad_id, ejercicio, inicial, final, cambiado_por_nombre)
  values (v_account, p_company, p_actividad, p_ejercicio, coalesce(p_inicial, 0), coalesce(p_final, 0), public.conta_nombre_actor())
  on conflict (actividad_id, ejercicio) do update set inicial = excluded.inicial, final = excluded.final, cambiado_en = now(), cambiado_por_nombre = excluded.cambiado_por_nombre;
  v_var := coalesce(p_inicial, 0) - coalesce(p_final, 0);
  f := replace(replace(replace(to_char(abs(v_var), 'FM999G999G990D00'), ',', '#'), '.', ','), '#', '.');
  return jsonb_build_object('texto', format('Guardado: existencias de %s de la actividad «%s». %s', p_ejercicio, v_act,
    case when v_var > 0 then format('Bajan %s €: gasto del 4T (grupo 02).', f) when v_var < 0 then format('Suben %s €: ingreso del 4T (grupo 09).', f) else 'Sin variación.' end));
end $$;
comment on function public.conta_estimacion_existencias_poner(uuid, uuid, integer, numeric, numeric) is 'EXI1 · Guarda (o quita, con 0 y 0) las existencias inicial y final del año de una actividad. Devuelve la frase.';
revoke all on function public.conta_estimacion_existencias_poner(uuid, uuid, integer, numeric, numeric) from public, anon;
grant execute on function public.conta_estimacion_existencias_poner(uuid, uuid, integer, numeric, numeric) to authenticated, service_role;
