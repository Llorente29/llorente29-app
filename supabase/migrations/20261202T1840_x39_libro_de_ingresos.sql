-- supabase/migrations/20261202T1840_x39_libro_de_ingresos.sql
--
-- X39 (02/12) · CÓMO LLEVA ERP10 LA CONTABILIDAD DE CADA EMPRESA: «plan general (con cuentas)» o «libro de ingresos
-- (autónomo)». Una autónoma en estimación directa lleva en ERP10 el plan de autónomo: libro de ingresos, sin subcuentas
-- ni asientos (lo vio Julio el 02/12 en «Introducción de facturas expedidas» de su empresa). Para esa empresa la salida a
-- ERP10 baja un solo Excel de facturas expedidas «libro de ingresos» (una fila por factura, con su actividad y su grupo
-- de ingresos), sin subcuentas.xlsx ni asientos. Sin fila, «plan general»: todas las demás empresas, como hasta hoy.
--
-- SOLO AÑADE: una tabla nueva (por empresa: el modo, la actividad de ERP10 y el grupo de ingresos de cada serie) y la
-- función que la cambia (un administrador de la cuenta, como la salida a ERP10), que confirma con lo que ha quedado
-- (regla 8). No cambia ninguna función ni ninguna tabla que exista. Nada en el camino del pedido.
--
-- De partida, la empresa de la autónoma (la del X36c) en «libro de ingresos», actividad 2 y el grupo 01 por defecto
-- (decisión de Julio, 02/12, lo que vio en su ERP10). El grupo de «OTROS INGRESOS» (la serie 3) no se pone: su código
-- no está medido. Si la empresa no está (staging, la base local), no se apunta nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261202T1840_x39_libro_de_ingresos.down.sql

create table if not exists public.conta_erp10_libro_ingresos (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  modo text not null default 'plan_general' check (modo in ('plan_general', 'libro_ingresos')),
  -- El código de la actividad en ERP10 (la 2, epígrafe 799, en la de la autónoma).
  actividad text check (actividad ~ '^[0-9]{1,4}$'),
  -- El grupo de ingresos de ERP10: «*» el de todas las series y, si una serie va en otro, el suyo ({"*":"01","3":"02"}).
  grupos jsonb not null default '{}'::jsonb check (jsonb_typeof(grupos) = 'object'),
  cambiado_en timestamptz not null default now(),
  cambiado_por uuid,
  cambiado_por_nombre text
);
comment on table public.conta_erp10_libro_ingresos is
  'X39 · Cómo lleva ERP10 la contabilidad de la empresa: plan_general (subcuentas, asientos y expedidas con cuentas; sin fila, éste) o libro_ingresos (autónomo en estimación directa: un Excel de expedidas «libro de ingresos», con actividad y grupo de ingresos, sin subcuentas ni asientos). Se cambia con conta_erp10_salida_modo_poner.';

alter table public.conta_erp10_libro_ingresos enable row level security;
drop policy if exists conta_erp10_libro_ingresos_leer on public.conta_erp10_libro_ingresos;
create policy conta_erp10_libro_ingresos_leer on public.conta_erp10_libro_ingresos
  for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_erp10_libro_ingresos from anon, authenticated;
-- Solo se lee: se escribe con conta_erp10_salida_modo_poner (los permisos por defecto de Supabase darían también escribir).
grant select on public.conta_erp10_libro_ingresos to authenticated;
grant all on public.conta_erp10_libro_ingresos to service_role;

-- Cambiarlo: un administrador de la cuenta. Apunta cuándo y quién, y devuelve la frase de lo que ha quedado.
create or replace function public.conta_erp10_salida_modo_poner(
  p_company uuid, p_modo text, p_actividad text default null, p_grupos jsonb default null, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_c public.company;
  v_z public.conta_erp10_libro_ingresos;
  v_actividad text := nullif(btrim(coalesce(p_actividad, '')), '');
  v_grupos jsonb := coalesce(p_grupos, '{}'::jsonb);
  v_quien text;
  x record;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if not public.current_user_is_admin_of(v_c.account_id) then
    raise exception 'Solo un administrador de la cuenta cambia cómo sale a ERP10.' using errcode = '42501';
  end if;
  if p_modo is null or p_modo not in ('plan_general', 'libro_ingresos') then
    raise exception 'Elige «Plan general (con cuentas)» o «Libro de ingresos (autónomo)».' using errcode = '22023';
  end if;
  if jsonb_typeof(v_grupos) <> 'object' then raise exception 'Los grupos de ingresos no se entienden.' using errcode = '22023'; end if;
  for x in select key, value from jsonb_each(v_grupos) loop
    if x.key !~ '^(\*|[A-Za-z0-9]{1,10})$' then raise exception 'La serie «%» no existe así.', x.key using errcode = '22023'; end if;
    if jsonb_typeof(x.value) <> 'string' or btrim(x.value #>> '{}') !~ '^[0-9A-Za-z]{1,4}$' then
      raise exception 'El grupo de ingresos es su código de ERP10, de 1 a 4 cifras o letras (como 01): «%» no vale.', x.value #>> '{}' using errcode = '22023';
    end if;
  end loop;
  -- Sin espacios alrededor de cada código.
  select coalesce(jsonb_object_agg(key, btrim(value #>> '{}')), '{}'::jsonb) into v_grupos from jsonb_each(v_grupos);
  if p_modo = 'libro_ingresos' then
    if v_actividad is null then raise exception 'Falta la actividad de ERP10 (su número, como 2).' using errcode = '22023'; end if;
    if v_actividad !~ '^[0-9]{1,4}$' then raise exception 'La actividad es su número en ERP10 (como 2): «%» no vale.', v_actividad using errcode = '22023'; end if;
    if not (v_grupos ? '*') then raise exception 'Falta el grupo de ingresos de ERP10 (su código, como 01).' using errcode = '22023'; end if;
  end if;

  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  select * into v_z from public.conta_erp10_libro_ingresos where company_id = v_c.id for update;
  if v_z.company_id is null or v_z.modo is distinct from p_modo
     or (p_modo = 'libro_ingresos' and (v_z.actividad is distinct from v_actividad or v_z.grupos is distinct from v_grupos)) then
    insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos, cambiado_en, cambiado_por, cambiado_por_nombre)
    values (v_c.id, v_c.account_id, p_modo,
            case when p_modo = 'libro_ingresos' then v_actividad else v_z.actividad end,
            case when p_modo = 'libro_ingresos' then v_grupos else coalesce(v_z.grupos, '{}'::jsonb) end,
            now(), auth.uid(), v_quien)
    on conflict (company_id) do update set modo = excluded.modo, actividad = excluded.actividad, grupos = excluded.grupos,
      cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre
    returning * into v_z;
  end if;

  return jsonb_build_object('modo', v_z.modo, 'actividad', v_z.actividad, 'grupos', v_z.grupos,
    'cambiado_en', v_z.cambiado_en, 'cambiado_por_nombre', v_z.cambiado_por_nombre,
    'texto', case when v_z.modo = 'libro_ingresos'
      then format('Libro de ingresos (autónomo): sale un solo Excel de facturas emitidas, con la actividad %s y el grupo de ingresos %s%s. Sin subcuentas ni asientos.',
                  v_z.actividad, v_z.grupos ->> '*',
                  coalesce((select ' (' || string_agg(format('la serie %s, el %s', key, value #>> '{}'), '; ' order by key) || ')'
                              from jsonb_each(v_z.grupos) where key <> '*'), ''))
      else 'Plan general (con cuentas): salen las facturas, los asientos y las subcuentas nuevas, como siempre.' end);
end $$;
comment on function public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text) is
  'X39 · Cambia cómo lleva ERP10 la contabilidad de la empresa (plan_general o libro_ingresos, con su actividad y el grupo de ingresos de cada serie). Un administrador de la cuenta; apunta cuándo y quién y devuelve la frase de lo que ha quedado.';
revoke all on function public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text) from public, anon;
grant execute on function public.conta_erp10_salida_modo_poner(uuid, text, text, jsonb, text) to authenticated, service_role;

-- De partida, la autónoma (decisión de Julio, 02/12). Solo si está (en staging no está).
insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos, cambiado_en, cambiado_por, cambiado_por_nombre)
select c.id, c.account_id, 'libro_ingresos', '2', '{"*":"01"}'::jsonb, now(), null, 'Julio (decisión del X39)'
  from public.company c
 where c.id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
on conflict (company_id) do nothing;
