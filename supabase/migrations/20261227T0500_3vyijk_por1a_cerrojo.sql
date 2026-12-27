-- POR1a · El cerrojo (27/12/2026). Especificación: POR1_especificacion.md.
--
-- En una cuenta con marca (accounts.product_brand no nulo) todas las empresas
-- cliente comparten cuenta. Un trabajador con acceso tiene ficha y ninguna fila
-- en conta_acceso, así que _acc_estado() da null y queda «sin límites»: por la
-- API podría leer los datos de todo el despacho. Hasta que exista el muro
-- (POR1c), su perfil nace y se queda inactivo: sin cuenta activa no lee lo de
-- la cuenta. Queda para POR1c: ocho políticas de tienda (customer, coupon…)
-- miran user_profiles sin exigir activo; en cuentas con marca están vacías.
--
-- cambia: public.user_profiles · prueba: supabase/staging/sql/20261227_3vyijk_por1a_prueba.sql
--
-- Folvy (cuentas sin marca) no cambia. Ninguna fila cambia al aplicarla.

-- Si el portal de la empresa de esa persona está abierto. Hoy, nunca: POR1c la
-- cambia cuando haya dónde encenderlo.
create or replace function public._portal_abierto(p_employee uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select false $$;

revoke all on function public._portal_abierto(uuid) from public, anon, authenticated;

-- Sin salida por auth.uid() nulo: manage-employee escribe con service_role.
create or replace function public._por1a_cerrojo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.employee_id is null or new.role = 'admin' then return new; end if;
  if not exists (select 1 from public.accounts a where a.id = new.account_id and a.product_brand is not null) then
    return new;
  end if;
  if new.role <> 'worker' then
    raise exception 'En Sumied todavía no hay responsables de centro.' using errcode = '42501';
  end if;
  if not public._portal_abierto(new.employee_id) then
    new.active := false;
  end if;
  return new;
end $$;

revoke all on function public._por1a_cerrojo() from public, anon, authenticated;

create or replace trigger trg_por1a_cerrojo
  before insert or update of employee_id, account_id, active, role on public.user_profiles
  for each row execute function public._por1a_cerrojo();
