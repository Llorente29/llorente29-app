-- supabase/staging/sql/20261218_cn1_cuadre_erp10_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CN1 (20261218T2100_lnweeo_cn1_cuadre_erp10), que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_erp10_cuadre, public.conta_erp10_cuadre_diferencia,
-- public.conta_erp10_cuadre_guardar(jsonb, jsonb), public.conta_erp10_cuadre_pendientes(date) y public.conta_erp10_cuadre_ver(uuid).
--
-- Con una sociedad cualquiera de staging y diferencias inventadas: la noche 1 nacen dos; la noche 2 una sigue (conserva su vista_desde),
-- una se resuelve y una nace; una diferencia resuelta que vuelve nace de nuevo; una noche «no_se_pudo» no resuelve nada; lo que no se
-- comparó (otro ejercicio u otro nivel) no se toca; guardar dos veces lo mismo da lo mismo; no cabe aceptar ni ocultar; y la lista de
-- pendientes trae la empresa hasta que tiene su noche cerrada y la suelta a los 3 intentos.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_cuadre_guardar(jsonb, jsonb)') is null then raise exception 'PRUEBA CN1 · 0: falta la 2100 delante.'; end if;
end $$;

do $$
declare
  c uuid; r jsonb; n int; x record;
  d1 text := '2026-12-01'; d2 text := '2026-12-02'; d3 text := '2026-12-03';
  f_a jsonb := jsonb_build_object('clave', 'emitida|2026|1|10|tramo.1.cuota', 'nivel', 1, 'libro', 'emitida', 'ejercicio', 2026, 'trimestre', 4, 'actividad', 1, 'numero', 10,
                  'campo', 'tramo.1.cuota', 'valor_sumied', '2101', 'valor_erp10', '2100', 'diferencia', 1, 'origen', 'sumied');
  f_b jsonb := jsonb_build_object('clave', 'recibida|2026|1|5|total', 'nivel', 1, 'libro', 'recibida', 'ejercicio', 2026, 'trimestre', 4, 'actividad', 1, 'numero', 5,
                  'campo', 'total', 'valor_sumied', '100', 'valor_erp10', '99', 'diferencia', 1);
  f_c jsonb := jsonb_build_object('clave', 'modelo303|2026|4|[07]', 'nivel', 2, 'libro', 'modelo303', 'ejercicio', 2026, 'trimestre', 4, 'campo', '[07]',
                  'valor_sumied', '5', 'valor_erp10', '4', 'diferencia', 1, 'presentado', true);
  f_d jsonb := jsonb_build_object('clave', 'emitida|2025|1|3|fecha', 'nivel', 1, 'libro', 'emitida', 'ejercicio', 2025, 'actividad', 1, 'numero', 3, 'campo', 'fecha',
                  'valor_sumied', '2025-01-01', 'valor_erp10', '2025-01-02');
  fallo boolean;
begin
  select id into c from public.company order by id limit 1;
  if c is null then raise exception 'PRUEBA CN1 · 1: no hay ninguna sociedad.'; end if;

  -- Noche 1: dos diferencias de nivel 1, una de 2025 (presentada la otra de nivel 2).
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d1, 'ejercicios', jsonb_build_array(2025, 2026), 'niveles', jsonb_build_array(1, 2), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303'),
         'recuentos', jsonb_build_object('emitida.sumied', 2)), jsonb_build_array(f_a, f_b, f_c, f_d));
  if r ->> 'estado' <> 'no_cuadra' or (r ->> 'nuevas')::int <> 4 or (r ->> 'siguen')::int <> 0 or (r ->> 'resueltas')::int <> 0 then raise exception 'PRUEBA CN1 · 2: noche 1: %', r; end if;
  select gravedad, vista_desde into x from public.conta_erp10_cuadre_diferencia where company_id = c and clave = 'modelo303|2026|4|[07]';
  if x.gravedad <> 1 then raise exception 'PRUEBA CN1 · 3: un trimestre presentado es gravedad 1, no %', x.gravedad; end if;
  select gravedad into x from public.conta_erp10_cuadre_diferencia where company_id = c and clave = 'emitida|2026|1|10|tramo.1.cuota';
  if x.gravedad <> 3 then raise exception 'PRUEBA CN1 · 4: un documento en trimestre abierto es gravedad 3, no %', x.gravedad; end if;

  -- Guardar la misma noche dos veces: lo mismo, sin duplicar.
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d1, 'ejercicios', jsonb_build_array(2025, 2026), 'niveles', jsonb_build_array(1, 2), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_a, f_b, f_c, f_d));
  if (r ->> 'nuevas')::int <> 0 or (r ->> 'siguen')::int <> 4 then raise exception 'PRUEBA CN1 · 5: guardar dos veces: %', r; end if;
  select count(*) into n from public.conta_erp10_cuadre where company_id = c and noche = d1::date and origen = 'noche';
  if n <> 1 then raise exception 'PRUEBA CN1 · 6: una pasada de noche por empresa y noche, hay %', n; end if;

  -- Noche 2 (solo 2026, solo nivel 1): f_a sigue, f_b ya no sale, nace una; f_c (nivel 2) y f_d (2025) NO se tocan.
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d2, 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')),
         jsonb_build_array(f_a, jsonb_set(f_b, '{clave}', '"recibida|2026|1|6|total"')));
  if (r ->> 'nuevas')::int <> 1 or (r ->> 'siguen')::int <> 1 or (r ->> 'resueltas')::int <> 1 then raise exception 'PRUEBA CN1 · 7: noche 2: %', r; end if;
  select vista_desde, resuelta_en into x from public.conta_erp10_cuadre_diferencia where company_id = c and clave = 'emitida|2026|1|10|tramo.1.cuota';
  if x.vista_desde <> d1::date or x.resuelta_en is not null then raise exception 'PRUEBA CN1 · 8: la que sigue conserva su vista_desde (%) y no está resuelta', x.vista_desde; end if;
  select resuelta_en into x from public.conta_erp10_cuadre_diferencia where company_id = c and clave = 'recibida|2026|1|5|total';
  if x.resuelta_en <> d2::date then raise exception 'PRUEBA CN1 · 9: la que ya no sale queda resuelta la noche 2'; end if;
  select count(*) into n from public.conta_erp10_cuadre_diferencia where company_id = c and resuelta_en is null and clave in ('modelo303|2026|4|[07]', 'emitida|2025|1|3|fecha');
  if n <> 2 then raise exception 'PRUEBA CN1 · 10: lo que no se comparó (otro nivel u otro ejercicio) no se toca: abiertas %', n; end if;

  -- «no_se_pudo» no resuelve nada, pide motivo y sube el intento.
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d3, 'estado', 'no_se_pudo')); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 11: una noche sin cuadrar debe dar su motivo'; end if;
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d3, 'estado', 'no_se_pudo', 'motivo', 'ERP10 no contesta'), '[]'::jsonb);
  if r ->> 'estado' <> 'no_se_pudo' then raise exception 'PRUEBA CN1 · 12: %', r; end if;
  select count(*) into n from public.conta_erp10_cuadre_diferencia where company_id = c and resuelta_en is null;
  if n <> 4 then raise exception 'PRUEBA CN1 · 13: «no_se_pudo» no resuelve nada: abiertas %, esperaba 4', n; end if;

  -- Una resuelta que vuelve nace de nuevo (vista_desde = hoy de la pasada) y se reabre.
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-04', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_b));
  if (r ->> 'reabiertas')::int <> 1 then raise exception 'PRUEBA CN1 · 14: %', r; end if;
  select vista_desde into x from public.conta_erp10_cuadre_diferencia where company_id = c and clave = 'recibida|2026|1|5|total';
  if x.vista_desde <> '2026-12-04'::date then raise exception 'PRUEBA CN1 · 15: la reabierta nace de nuevo'; end if;

  -- Reglas de entrada: una fila fuera de lo comparado, una clave repetida y «cuadra» con diferencias no entran.
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-05', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_d)); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 16: una diferencia de un ejercicio no comparado no entra'; end if;
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-05', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_a, f_a)); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 17: una clave repetida no entra'; end if;
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-05', 'estado', 'cuadra', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_a)); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 18: no puede cuadrar con diferencias'; end if;

  -- Una pasada «ahora» no choca con la de la noche y queda aparte.
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', d1, 'origen', 'ahora', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), jsonb_build_array(f_a));
  select count(*) into n from public.conta_erp10_cuadre where company_id = c and noche = d1::date;
  if n <> 2 then raise exception 'PRUEBA CN1 · 19: la de noche y la de «ahora» son dos filas, hay %', n; end if;

  -- Lo que enseña la pantalla.
  r := public.conta_erp10_cuadre_ver(c);
  if jsonb_array_length(r -> 'abiertas') <> 3 or r -> 'ultima' is null then raise exception 'PRUEBA CN1 · 20: ver: abiertas %', jsonb_array_length(r -> 'abiertas'); end if;
  if (r -> 'abiertas' -> 0 ->> 'gravedad')::int <> 1 then raise exception 'PRUEBA CN1 · 21: ver ordena por gravedad: la presentada primero'; end if;
  -- Ni siquiera un administrador con sesión puede llamar a guardar: solo el servicio (una lista vacía «resolvería» todo = aceptar encubierto).
  if has_function_privilege('authenticated', 'public.conta_erp10_cuadre_guardar(jsonb, jsonb)', 'execute') or has_function_privilege('anon', 'public.conta_erp10_cuadre_guardar(jsonb, jsonb)', 'execute') then
    raise exception 'PRUEBA CN1 · 21b: guardar solo es del servicio';
  end if;
  -- Una pasada parcial (solo emitidas) no resuelve lo de recibidas: primero una completa que las deja abiertas.
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-06', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida')), jsonb_build_array(f_a, f_b));
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-06', 'origen', 'ahora', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida')), jsonb_build_array(f_a));
  select count(*) into n from public.conta_erp10_cuadre_diferencia where company_id = c and libro = 'recibida' and resuelta_en is null;
  if n <> 1 then raise exception 'PRUEBA CN1 · 21c: una pasada de emitidas no resuelve recibidas (abiertas %)', n; end if;
  -- Un recuento con importes con decimales o texto no entra; una noche anterior a la última tampoco.
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-07', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida'), 'recuentos', jsonb_build_object('x', 12.5)), '[]'::jsonb); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 21d: los recuentos son enteros'; end if;
  fallo := false;
  begin perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-11-01', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida')), '[]'::jsonb); exception when others then fallo := true; end;
  if not fallo then raise exception 'PRUEBA CN1 · 21e: una noche anterior a la última no entra'; end if;
  -- Un «no_se_pudo» posterior no pisa una noche que ya cuadró ni resuelve nada.
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-08', 'ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida')), jsonb_build_array(f_a));
  r := public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2026-12-08', 'estado', 'no_se_pudo', 'motivo', 'tarde'), '[]'::jsonb);
  select estado into x from public.conta_erp10_cuadre where company_id = c and noche = '2026-12-08' and origen = 'noche';
  if x.estado <> 'no_cuadra' or r ->> 'estado' <> 'no_cuadra' then raise exception 'PRUEBA CN1 · 21f: la noche que ya cuadró no se pisa con un no_se_pudo: %', r; end if;
  select count(*) into n from public.conta_erp10_cuadre_diferencia where company_id = c and clave = f_a ->> 'clave' and resuelta_en is null;
  if n <> 1 then raise exception 'PRUEBA CN1 · 21g: ese no_se_pudo no resuelve nada'; end if;
  -- No hay forma de ocultar: ninguna columna ni función de «aceptar».
  if exists (select 1 from information_schema.columns where table_name in ('conta_erp10_cuadre', 'conta_erp10_cuadre_diferencia') and column_name ~* 'acept|oculta|silenci|ignor') then
    raise exception 'PRUEBA CN1 · 22: no existe aceptar ni ocultar';
  end if;
end $$;

-- Pendientes: la empresa de la noche sin pasada sale; con la noche cerrada no; con 3 fallos no.
do $$
declare
  c uuid; a uuid; n int; noche date := '2031-06-01';
begin
  select id, account_id into c, a from public.company k where not exists (select 1 from public.conta_erp10_vinculo v where v.company_id = k.id and v.modo = 'estimacion') order by id limit 1;
  if c is null then raise exception 'PRUEBA CN1 · 22b: no hay una sociedad sin vínculos de estimación para la prueba.'; end if;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, es_pruebas, largo_subcuenta, desde) values (c, a, true, '99998', false, 8, date '2026-11-01')
    on conflict (company_id) do update set encendida = true, codigo_erp10 = '99998', es_pruebas = false;
  select count(*) into n from public.conta_erp10_cuadre_pendientes(noche) where company_id = c;
  if n <> 0 then raise exception 'PRUEBA CN1 · 23: sin vínculos de estimación no hay nada que cuadrar'; end if;
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado)
    values (a, c, 'estimacion', 'emitida', 'customer_invoice', gen_random_uuid(), 2031, 1, 1, 'sumied', 'vinculado');
  select count(*) into n from public.conta_erp10_cuadre_pendientes(noche) where company_id = c;
  if n <> 1 then raise exception 'PRUEBA CN1 · 24: debe salir pendiente, salen %', n; end if;
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', noche, 'estado', 'no_se_pudo', 'motivo', 'x'), '[]'::jsonb);
  select count(*) into n from public.conta_erp10_cuadre_pendientes(noche) where company_id = c;
  if n <> 1 then raise exception 'PRUEBA CN1 · 25: una caída se reintenta'; end if;
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', noche, 'estado', 'no_se_pudo', 'motivo', 'x', 'intento', 3), '[]'::jsonb);
  select count(*) into n from public.conta_erp10_cuadre_pendientes(noche) where company_id = c;
  if n <> 0 then raise exception 'PRUEBA CN1 · 26: a los 3 intentos se suelta'; end if;
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', c, 'noche', '2031-06-02', 'ejercicios', jsonb_build_array(2031), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida', 'recibida', 'modelo303')), '[]'::jsonb);
  select count(*) into n from public.conta_erp10_cuadre_pendientes('2031-06-02') where company_id = c;
  if n <> 0 then raise exception 'PRUEBA CN1 · 27: con la noche cerrada no vuelve'; end if;
end $$;

select 'PRUEBA CN1 · todo en verde' as resultado;
rollback;
