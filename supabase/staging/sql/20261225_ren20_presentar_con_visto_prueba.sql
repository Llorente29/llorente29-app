-- supabase/staging/sql/20261225_ren20_presentar_con_visto_prueba.sql
--
-- SOLO STAGING. Prueba de las 20261225T2300 y T2305 (REN20). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. sin visto bueno no se da por presentada, y llamada como antes lo dice; con el motivo, sí, y queda apuntado mientras esté presentada;
--    2. con otro resultado, con el visto retirado o con otra modalidad, el visto bueno no vale;
--    3. con el suyo sí, y no se apunta ningún motivo; al sacarla de «Presentada», los demás pasos van como siempre, y los permisos.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  p uuid; d uuid; emb uuid; s_pre uuid; s_ped uuid; r record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN20: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  insert into public.party (account_id, name, tax_id, source) values (c, 'Persona Inventada Presentar', '00000000T', 'manual') returning id into p;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_renta_abrir(c, 2025, array[p]);
  select x.id, g.embudo_id into d, emb from public.conta_renta_declaracion x join public.conta_crm_registro g on g.id = x.crm_registro_id where x.titular_party_id = p;
  select s.id into s_pre from public.conta_crm_paso s where s.embudo_id = emb and s.clave = 'presentada';
  select s.id into s_ped from public.conta_crm_paso s where s.embudo_id = emb and s.clave = 'pedidos';

  -- 1
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000, null); raise exception 'PRUEBA REN20 · 1: sin visto bueno.'; exception when invalid_parameter_value then if sqlerrm not like '%no ha aprobado%' then raise; end if; end;
  begin perform public.conta_renta_presentar(d, s_pre, date '2026-05-10', -45000, null, '  '); raise exception 'PRUEBA REN20 · 1: motivo en blanco.'; exception when invalid_parameter_value then null; end;
  perform public.conta_renta_presentar(d, s_pre, date '2026-05-10', -45000, null, ' La aprobó por teléfono ');
  select x.estado, x.presentada_sin_visto m into r from public.conta_renta_declaracion x where x.id = d;
  if r.estado <> 'presentada' or r.m is distinct from 'La aprobó por teléfono' then raise exception 'PRUEBA REN20 · 1: %', r; end if;
  perform public.conta_renta_mover(d, s_ped);
  if (select x.estado from public.conta_renta_declaracion x where x.id = d) = 'presentada' then raise exception 'PRUEBA REN20 · 1: no sale de presentada.'; end if;
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000); raise exception 'PRUEBA REN20 · 1: el motivo de antes sigue valiendo.'; exception when invalid_parameter_value then null; end;

  -- 2
  insert into public.conta_renta_visto (account_id, declaracion_id, resultado_cents, precio_cents, modalidad, puesto_por) values (c, d, -45000, 9900, 'individual', yo);
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000); raise exception 'PRUEBA REN20 · 2: enseñada y sin aprobar.'; exception when invalid_parameter_value then null; end;
  update public.conta_renta_visto set aprobado_at = now(), retirado_at = now() where declaracion_id = d;
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000); raise exception 'PRUEBA REN20 · 2: retirada.'; exception when invalid_parameter_value then null; end;
  update public.conta_renta_visto set retirado_at = null, modalidad = 'conjunta' where declaracion_id = d;
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000); raise exception 'PRUEBA REN20 · 2: aprobó la conjunta.'; exception when invalid_parameter_value then null; end;
  update public.conta_renta_visto set modalidad = 'individual' where declaracion_id = d;
  begin perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -44999); raise exception 'PRUEBA REN20 · 2: otro resultado.'; exception when invalid_parameter_value then null; end;

  -- 3
  perform public.conta_renta_mover(d, s_pre, date '2026-05-10', -45000, 'CSV inventado');
  select x.estado, x.presentada_sin_visto m, x.justificante j into r from public.conta_renta_declaracion x where x.id = d;
  if r.estado <> 'presentada' or r.m is not null or r.j is distinct from 'CSV inventado' then raise exception 'PRUEBA REN20 · 3: %', r; end if;
  if has_function_privilege('anon', 'public.conta_renta_presentar(uuid, uuid, date, bigint, text, text)', 'execute') then raise exception 'PRUEBA REN20 · 3: permisos.'; end if;
end $$;
rollback;
