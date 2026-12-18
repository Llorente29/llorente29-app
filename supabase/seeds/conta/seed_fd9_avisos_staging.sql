-- supabase/seeds/conta/seed_fd9_avisos_staging.sql
--
-- FD9 · Un cliente inventado de la cuenta A con cuatro certificados que caducan, para la e2e de la zona de avisos de la
-- ficha (tests/e2e/conta/crm/fichaAvisos.spec.ts) y sus capturas. SOLO STAGING. Todo inventado (T11). Se puede volver a
-- lanzar (on conflict do nothing): uno caducado (rojo) y tres a 5, 12 y 20 días (ámbar; con los días pasarán a rojo, y
-- siguen siendo cuatro avisos: tres a la vista y «Ver 1 aviso más»).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  p constant uuid := 'fd900000-0000-4000-8000-000000000001';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'SEMILLA FD9: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = a) then raise exception 'SEMILLA FD9: falta la cuenta A (semilla C01).'; end if;
  insert into public.party (id, account_id, name, source) values (p, a, 'Avisos Inventados FD9 SL', 'manual') on conflict (id) do nothing;
  insert into public.conta_cyn_certificado (id, account_id, party_id, tipo, titular_nombre, caduca_el) values
    ('fd900000-0000-4000-8000-000000000011', a, p, 'representante_pj', 'Titular Inventado Uno', current_date - 3),
    ('fd900000-0000-4000-8000-000000000012', a, p, 'persona_fisica', 'Titular Inventado Dos', current_date + 5),
    ('fd900000-0000-4000-8000-000000000013', a, p, 'sello', 'Titular Inventado Tres', current_date + 12),
    ('fd900000-0000-4000-8000-000000000014', a, p, 'representante_unico', 'Titular Inventado Cuatro', current_date + 20)
  on conflict (id) do nothing;
end $$;
