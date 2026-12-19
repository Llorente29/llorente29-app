-- supabase/staging/sql/20261219_f4c2_retirar_ficha_base.sql
--
-- SOLO STAGING. Ficha v4 · PR 2 · Retira conta_crm_ficha_base, que esta rama pasó de verdad a staging (la primera 1500, que ya no
-- existe así: la versión final es la 1500 nueva, con conta_crm_ficha_primera) y que no usa nadie: ni la pantalla, ni otra función, ni
-- una prueba (comprobado con grep en src, tests, scripts y supabase el 19/12, y abajo contra pg_depend y pg_proc). En
-- producción nunca existió. Desde la rama va en ROLLBACK; de verdad, al fusionar. Se puede pasar dos veces.
-- sin usuario: quita un objeto; no lee datos de nadie.
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'RETIRADA F4C2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  -- Que nada la use: ninguna otra función la nombra en su código.
  if exists (select 1 from pg_proc p where p.prosrc ilike '%conta_crm_ficha_base%' and p.proname <> 'conta_crm_ficha_base') then
    raise exception 'RETIRADA F4C2: otra función nombra conta_crm_ficha_base; no se quita.';
  end if;
end $$;
drop function if exists public.conta_crm_ficha_base(uuid, uuid, int);
