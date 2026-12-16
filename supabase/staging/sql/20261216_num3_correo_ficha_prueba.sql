-- supabase/staging/sql/20261216_num3_correo_ficha_prueba.sql
--
-- SOLO STAGING. Prueba del NUM3 (20261216T0540_num3_correo_ficha_desde_cegid), que el ensayo de staging pone delante en la misma
-- sesión. Todo en ROLLBACK. En staging no está la empresa de la autónoma: la 0540 solo crea public.conta_num3_correo_puesto y no
-- toca ninguna ficha (customer_fiscal). Se comprueba eso, que la tabla está cerrada a los usuarios y que la vuelta atrás la quita
-- sin tocar fichas. Lo que hace con los datos de verdad lo cuenta el ensayo de producción (num3-correo-ficha.sql).
-- sin usuario: la tabla nueva no tiene permiso para ningún usuario (revoke) y nadie la lee desde la aplicación.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA NUM3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_num3_correo_puesto') is null then raise exception 'PRUEBA NUM3 · 1: falta la tabla (la 0540 delante).'; end if;
  if exists (select 1 from public.conta_num3_correo_puesto) then raise exception 'PRUEBA NUM3 · 1: en staging ha apuntado correos.'; end if;
  if has_table_privilege('authenticated', 'public.conta_num3_correo_puesto', 'select') then raise exception 'PRUEBA NUM3 · 2: authenticated puede leerla.'; end if;
  raise notice '1 · la 0540 en staging: tabla creada, ninguna ficha tocada; 2 · cerrada a los usuarios';
end $$;
create temp table _num3_antes on commit drop as select count(*) n, count(email) c from public.customer_fiscal;
\i supabase/vuelta-atras/20261216T0540_num3_correo_ficha_desde_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_num3_correo_puesto') is not null then raise exception 'PRUEBA NUM3 · 3: la vuelta atrás no quita la tabla.'; end if;
  if (select (count(*), count(email)) from public.customer_fiscal) is distinct from (select (n, c) from _num3_antes) then
    raise exception 'PRUEBA NUM3 · 3: la vuelta atrás ha tocado fichas.';
  end if;
  raise notice '3 · la vuelta atrás quita la tabla y no toca fichas';
end $$;
rollback;
