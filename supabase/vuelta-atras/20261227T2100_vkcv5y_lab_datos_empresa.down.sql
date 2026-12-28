-- Vuelta atrás de los datos laborales de la empresa. Se para si ya hay algo guardado: eso no se tira.
set local lock_timeout = '10s';
do $$
declare n bigint := 0; t text;
begin
  foreach t in array array['lab_empresa', 'lab_cuenta_cotizacion', 'lab_centro'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select %s + count(*) from public.%I', n, t) into n;
    end if;
  end loop;
  if n > 0 then raise exception 'Hay % filas de datos laborales guardadas: no se deshace.', n; end if;
end $$;
do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists lab_sellos_select on storage.objects;
  drop policy if exists lab_sellos_insert on storage.objects;
  drop policy if exists lab_sellos_delete on storage.objects;
end $$;   -- el bucket lab-sellos se queda: vacío no estorba
drop function if exists public._lab_sello_puede(text, int);
drop function if exists public.lab_empresa_ver(uuid);
drop function if exists public.lab_empresa_guardar(uuid, jsonb);
drop function if exists public.lab_empresa_cuenta_guardar(uuid, text, text, boolean, boolean);
drop function if exists public.lab_centro_guardar(uuid, jsonb);
drop table if exists public.lab_empresa;
drop table if exists public.lab_cuenta_cotizacion;
drop table if exists public.lab_centro;
drop function if exists public._lab_empresa_puede(uuid, uuid, int);
do $$ begin if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if; end $$;
