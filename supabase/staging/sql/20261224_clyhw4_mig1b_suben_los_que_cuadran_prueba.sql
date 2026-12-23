-- MIG1b · Suben solos a ERP10 los autónomos encendidos que cuadran. Todo inventado, en ROLLBACK. Cambia public.conta_erp10_salida_empresa:
-- 1 cuadra · 2 no cuadra ya · 3 está en prueba (apagada) · 4 es sociedad · 5 no se ha cuadrado nunca.
do $$
declare a uuid := gen_random_uuid(); c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; k int; t text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'mig1b-' || left(a::text, 8));
  for k in 1..5 loop
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c[k], a, 'Inventada Prueba ' || k, 'B0000000' || k, true);
    insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c[k], a, case when k = 4 then 'plan_general' else 'directa_simplificada' end);
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (c[k], a, k <> 3, 'Z' || k, 8, '2026-01-01');
    if k < 5 then
      insert into public.conta_erp10_cuadre (account_id, company_id, noche, estado, diferencias, empezado_en) values (a, c[k], '2026-12-21', 'cuadra', 0, '2026-12-21');
    end if;
  end loop;
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, estado, diferencias, empezado_en) values (a, c[2], '2026-12-22', 'no_cuadra', 3, '2026-12-22');
  -- El mismo cambio que la migración, letra a letra.
  update public.conta_erp10_salida_empresa z
     set libro_sola = true, recibidas_solas = true, cambiado_por = null, cambiado_por_nombre = 'Julio, 23/12 (los que ya cuadran)', cambiado_en = now()
   where z.encendida and not (z.libro_sola or z.recibidas_solas) and not coalesce(z.es_pruebas, false) and nullif(btrim(z.codigo_erp10), '') is not null
     and public.cuenta_puede_salir(z.account_id)
     and exists (select 1 from public.company c where c.id = z.company_id and c.is_active)
     and exists (select 1 from public.company_tax_profile p where p.company_id = z.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada'))
     and (select q.estado = 'cuadra' and q.diferencias = 0 from public.conta_erp10_cuadre q where q.company_id = z.company_id order by q.empezado_en desc limit 1);
  select string_agg(case when z.libro_sola and z.recibidas_solas then 'sí' when z.libro_sola or z.recibidas_solas then 'a medias' else 'no' end, ' ' order by array_position(c, z.company_id)) into t
    from public.conta_erp10_salida_empresa z where z.company_id = any (c);
  if t <> 'sí no no no no' then raise exception 'MIG1b: %', t; end if;
  raise notice 'MIG1b: bien.';
end $$;
