-- cambia: manager_locations · prueba: supabase/staging/sql/20261226_qm9dtk_local_de_otra_cuenta_prueba.sql
--
-- A un responsable solo se le asignan locales de SU cuenta (26/12, resto del PR #1820).
--
-- La política manager_locations_write mira de quién es el PERFIL, no de quién es el LOCAL: un administrador podía apuntar a un
-- responsable suyo un local de otra cuenta, y current_user_manages_location le abría lo de ese local. Va en un disparador y no en la
-- política para que valga también para quien escribe con la clave de servicio (las edge functions).
-- Medido en producción el 26/12: manager_locations tiene 0 filas, así que no hay nada cruzado que revisar.

create or replace function public.manager_locations_misma_cuenta()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not exists (
    select 1
      from public.user_profiles up
      join public.locations l on l.account_id = up.account_id
     where up.id = new.user_profile_id
       and l.id = new.location_id
  ) then
    raise exception 'Ese local no es de la cuenta de la persona: no se puede asignar.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.manager_locations_misma_cuenta() from public, anon, authenticated;

create or replace trigger manager_locations_misma_cuenta
  before insert or update on public.manager_locations
  for each row execute function public.manager_locations_misma_cuenta();
