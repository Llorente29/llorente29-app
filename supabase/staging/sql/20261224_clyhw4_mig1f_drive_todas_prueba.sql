-- MIG1f · Sin tope: ningún despacho lo tiene, ni los nuevos. Todo inventado, en ROLLBACK.
do $$
declare a uuid := gen_random_uuid();
begin
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1f-' || left(a::text, 8));
  insert into public.conta_drive_conexion (account_id, estado, activa) values (a, 'conectada', true);
  if exists (select 1 from public.conta_drive_conexion where leer_solo is not null) then raise exception 'MIG1f: queda un despacho con tope'; end if;
  raise notice 'MIG1f: bien.';
end $$;
