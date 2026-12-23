-- supabase/staging/sql/20261223_acc_politicas_solas_prueba.sql
--
-- Permisos · las tablas nuevas reciben solas su límite. Se pasa en ROLLBACK, detrás de la 20261223T0130.
-- El procedimiento hace COMMIT tabla a tabla y no se puede llamar aquí: se prueba la pieza que usa, con una tabla inventada.
create table public.conta_zz_prueba_acc (id int primary key);
alter table public.conta_zz_prueba_acc enable row level security;
create policy leer on public.conta_zz_prueba_acc for select to authenticated using (true);
grant select on public.conta_zz_prueba_acc to authenticated;
insert into public.conta_zz_prueba_acc values (1), (2);
insert into public.conta_acceso_recurso (tipo, recurso, modulo, nivel, propia, origen)
  values ('tabla', 'conta_zz_prueba_acc', 'contabilidad', 1, true, 'mano');

do $$
declare n int; v_antes int;
begin
  -- 1 · El cron, con su orden exacta y una sola vez.
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select count(*) from cron.job where jobname = 'conta-acceso-politicas' and active
      and command = 'call public._acc_politicas_poner()'$q$ into n;
    if n <> 1 then raise exception '1 · el cron no está (o está % veces)', n; end if;
  end if;
  if (select prokind from pg_proc where oid = to_regprocedure('public._acc_politicas_poner()')) is distinct from 'p' then
    raise exception '1 · falta el procedimiento';
  end if;
  -- 2 · Una tabla apuntada y sin política: los perfiles con límites siguen cerrados.
  if public._acc_politicas_completas() then raise exception '2 · dice completas con una tabla sin política'; end if;
  -- 3 · Quien no tiene límites lee lo mismo antes y después.
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_antes from public.conta_zz_prueba_acc;
  reset role;
  if not public._acc_politica_poner('conta_zz_prueba_acc') then raise exception '3 · no la ha puesto'; end if;
  set local role authenticated;
  select count(*) into n from public.conta_zz_prueba_acc;
  reset role;
  if v_antes <> 2 or n <> v_antes then raise exception '3 · antes % y después %', v_antes, n; end if;
  -- 4 · Es restrictiva, y volver a ponerla no hace nada.
  if not exists (select 1 from pg_policies where tablename = 'conta_zz_prueba_acc' and policyname = 'acc_limite' and permissive = 'RESTRICTIVE') then
    raise exception '4 · no es restrictiva';
  end if;
  if public._acc_politica_poner('conta_zz_prueba_acc') then raise exception '4 · la ha puesto dos veces'; end if;
end $$;
select 'permisos · las tablas nuevas reciben solas su límite: 4/4' as resultado;
