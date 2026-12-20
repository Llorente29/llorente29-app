-- supabase/staging/sql/20261219_indc2_bandeja_gc_prueba.sql
--
-- SOLO STAGING. Prueba del IND-C2 (20261219T2130, rama claude/project-thread-dnz0yb). Todo en una transacción con ROLLBACK.
-- Con la gestoría de ejemplo (datos inventados, T11). Comprueba: la forma de lo que devuelve la bandeja; que «importe distinto» no deja pasar ni un
-- céntimo (ninguna fila con las dos cifras iguales y ninguna igual que falte); que la propuesta de precio da EXACTAMENTE el cargo de GoCardless;
-- «correcto así» y su marca, con la huella; y que ninguna acción toca las cuotas salvo poner el precio.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IND-C2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_gc_bandeja(uuid,text)') is null then raise exception 'PRUEBA IND-C2 · 0: falta la 20261219T2130 delante.'; end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

do $$
declare
  emp uuid; v jsonb; f jsonb; n int; r record; p jsonb; cuotas_antes text; cuotas_despues text; v_gc bigint; v_resta bigint;
begin
  select c.id into emp from public.company c join public.conta_gc_suscripcion s on s.company_id = c.id and s.estado = 'active'
   join public.conta_linea l on l.company_id = c.id and l.suscripcion_gc_id = s.gc_id group by c.id order by count(*) desc limit 1;
  if emp is null then raise notice 'PRUEBA IND-C2: esta base no tiene cuotas con suscripción; solo se comprueba que las funciones existen.'; return; end if;

  select md5(string_agg(l.id::text || coalesce(l.importe_propio::text, '') || coalesce(l.hasta::text, ''), ',' order by l.id)) into cuotas_antes from public.conta_linea l where l.company_id = emp;
  v := public.conta_gc_bandeja(emp, to_char(current_date, 'YYYY-MM'));
  if jsonb_typeof(v -> 'filas') <> 'array' or v -> 'totales' is null then raise exception 'PRUEBA IND-C2 · 1: la bandeja no tiene la forma de siempre.'; end if;

  -- 2 · Sin tolerancia: ninguna fila de «importe distinto» con las dos cifras iguales.
  select count(*) into n from jsonb_array_elements(v -> 'filas') x
   where x ->> 'grupo' = 'importe_distinto' and (x ->> 'sumied_cent') is not null and (x ->> 'sumied_cent') = (x ->> 'gc_cent');
  if n <> 0 then raise exception 'PRUEBA IND-C2 · 2: % filas de importe distinto con las cifras iguales.', n; end if;

  -- 3 · Y al revés: cada cuota viva con suscripción activa cuya cifra no coincide está en la bandeja (la misma vara, calculada aparte).
  for r in
    select l.id, round(s.importe * 100)::bigint as gc, (public._conta_gc_cargo_esperado(l.id, date_trunc('month', current_date)::date) ->> 'cent')::bigint as esp
      from public.conta_linea l join public.conta_gc_suscripcion s on s.company_id = l.company_id and s.gc_id = l.suscripcion_gc_id and s.estado = 'active'
     where l.company_id = emp and l.tipo = 'cuota' and l.desde <= (date_trunc('month', current_date) + interval '1 month - 1 day')::date
       and (l.hasta is null or l.hasta >= date_trunc('month', current_date)::date) and (l.baja_el is null or l.baja_el >= date_trunc('month', current_date)::date)
  loop
    if r.esp is not null and r.esp <> r.gc and not exists (select 1 from jsonb_array_elements(v -> 'filas') x where x ->> 'grupo' = 'importe_distinto' and x ->> 'clave' = r.id::text) then
      raise exception 'PRUEBA IND-C2 · 3: la cuota % (Sumied %, GoCardless %) no está en la bandeja.', r.id, r.esp, r.gc;
    end if;
  end loop;

  -- 4 · La propuesta, cuando la hay, da EXACTAMENTE el cargo (base + IVA − retención, redondeado línea a línea).
  for f in select x from jsonb_array_elements(v -> 'filas') x where x ->> 'grupo' = 'importe_distinto' and x ->> 'linea_id' is not null and not coalesce((x -> 'datos' ->> 'sin_precio')::boolean, false) limit 20 loop
    p := public.conta_gc_bandeja_propuesta(emp, (f ->> 'linea_id')::uuid, to_char(current_date, 'YYYY-MM'));
    if coalesce((p ->> 'hay')::boolean, false) then
      v_gc := (f ->> 'gc_cent')::bigint;
      v_resta := (p ->> 'base_cent')::bigint + coalesce((p ->> 'iva_cent')::bigint, 0) - coalesce((p ->> 'ret_cent')::bigint, 0);
      if v_resta <> v_gc then raise exception 'PRUEBA IND-C2 · 4: la propuesta de % da % y GoCardless cobra %.', f ->> 'linea_id', v_resta, v_gc; end if;
    end if;
  end loop;

  -- 5 · «Correcto así»: se marca, sale como correcto con su motivo, y deja de valer si cambian las cifras.
  select x into f from jsonb_array_elements(v -> 'filas') x limit 1;
  if f is not null then
    perform public.conta_gc_bandeja_correcto(emp, to_char(current_date, 'YYYY-MM'), f ->> 'grupo', f ->> 'clave', 'prueba IND-C2');
    select x into f from jsonb_array_elements(public.conta_gc_bandeja(emp, to_char(current_date, 'YYYY-MM')) -> 'filas') x
     where x ->> 'clave' = f ->> 'clave' and x ->> 'grupo' = f ->> 'grupo';
    if not coalesce((f ->> 'correcto')::boolean, false) or f ->> 'marca_motivo' <> 'prueba IND-C2' then raise exception 'PRUEBA IND-C2 · 5: la marca no sale.'; end if;
    update public.conta_gc_bandeja_marca set huella = 'otra' where company_id = emp and clave = f ->> 'clave' and grupo = f ->> 'grupo';
    select x into f from jsonb_array_elements(public.conta_gc_bandeja(emp, to_char(current_date, 'YYYY-MM')) -> 'filas') x
     where x ->> 'clave' = f ->> 'clave' and x ->> 'grupo' = f ->> 'grupo';
    if coalesce((f ->> 'correcto')::boolean, false) then raise exception 'PRUEBA IND-C2 · 5b: una marca con otra huella sigue valiendo.'; end if;
    perform public.conta_gc_bandeja_quitar_marca(emp, f ->> 'grupo', f ->> 'clave');
  end if;

  -- 6 · Nada de lo anterior ha tocado las cuotas.
  select md5(string_agg(l.id::text || coalesce(l.importe_propio::text, '') || coalesce(l.hasta::text, ''), ',' order by l.id)) into cuotas_despues from public.conta_linea l where l.company_id = emp;
  if cuotas_antes is distinct from cuotas_despues then raise exception 'PRUEBA IND-C2 · 6: la bandeja ha cambiado cuotas.'; end if;
  raise notice 'PRUEBA IND-C2 · OK (empresa %, % filas en la bandeja)', emp, jsonb_array_length(v -> 'filas');
end $$;
rollback;
