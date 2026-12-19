-- supabase/staging/sql/20261219_sem1a_semaforo_autonomos_prueba.sql
--
-- SOLO STAGING. Prueba de SEM1a (20261219T1200_nawpxz_sem1a_semaforo_autonomos), con \i dentro de la transacción y ROLLBACK: staging
-- no cambia. Con la asesoría de la semilla P01 (…a0; su administradora …a1) y códigos INVENTADOS (T11):
--   a · añadir: códigos en mayúscula, repetidos y mal escritos → {anadidos, ya_estaban, no_validos}; volver a añadir los mismos no duplica;
--   b · quitar y volver a poner (reabre); las marcas sobreviven;
--   c · marcar varias a la vez, repetir la misma sin cambio, cambiarla (la anterior va al historial), situación inexistente (no marca nada),
--       valor raro, código que no está en la lista;
--   d · desde_lista: los códigos de conta_despacho_empresa entran con origen lista_despacho;
--   e · guardar_lectura: buena (nombre, nif y tipo a sus columnas, el resto en lectura), con error (se queda la buena), tipo 3 → quitado
--       no_es_autonomo, y de nuevo tipo 1 → reabierto;
--   f · RLS: quien es del despacho lo lee; quien no, no ve nada; una persona de otra cuenta no puede llamar a las funciones;
--       guardar_lectura solo la ejecuta service_role.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SEM1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA SEM1a: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
set local statement_timeout = '120s';

do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  v_otra uuid;
  r jsonb; n int; v_msg text; v_t smallint; v_e text; v_o text;
begin
  select a.id into v_otra from public.accounts a where a.id <> v_d and a.tax_advisor_since is null order by a.id limit 1;
  if v_otra is null then raise exception 'PRUEBA SEM1a: no hay otra cuenta para la prueba de RLS.'; end if;

  -- Como la administradora del despacho.
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  -- a · añadir
  r := public.conta_semaforo_anadir(v_d, array['9001', ' 9022 ', '09001', '9078', '7A-1', '', 'a12', '1234567890', '000']);
  if (r ->> 'anadidos')::int <> 3 or (r ->> 'ya_estaban')::int <> 0 or (r -> 'no_validos') <> '["7A-1","A12","1234567890","000"]'::jsonb then
    raise exception 'PRUEBA SEM1a (a1): % ', r; end if;
  r := public.conta_semaforo_anadir(v_d, array['9001', '9050']);
  if (r ->> 'anadidos')::int <> 1 or (r ->> 'ya_estaban')::int <> 1 then raise exception 'PRUEBA SEM1a (a2): %', r; end if;
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo like '90%';
  if n <> 4 then raise exception 'PRUEBA SEM1a (a3): esperaba 4 y hay %', n; end if;

  -- c · marcar
  r := public.conta_semaforo_marcar(v_d, '9001', '{"caja":"no","prorrata":{"valor":"no","nota":"lo dijo Anny"},"existencias":"si"}'::jsonb);
  if (r ->> 'marcadas')::int <> 3 then raise exception 'PRUEBA SEM1a (c1): %', r; end if;
  r := public.conta_semaforo_marcar(v_d, '9001', '{"caja":"no"}'::jsonb);
  if (r ->> 'marcadas')::int <> 0 or (r ->> 'sin_cambio')::int <> 1 then raise exception 'PRUEBA SEM1a (c2): %', r; end if;
  select count(*) into n from public.conta_semaforo_marca_historial where account_id = v_d and codigo = '9001';
  if n <> 0 then raise exception 'PRUEBA SEM1a (c3): repetir una marca no debe tocar el historial (hay %)', n; end if;
  r := public.conta_semaforo_marcar(v_d, '9001', '{"caja":{"valor":"si","nota":"ya la usa"}}'::jsonb);
  if (r ->> 'marcadas')::int <> 1 then raise exception 'PRUEBA SEM1a (c4): %', r; end if;
  select count(*) into n from public.conta_semaforo_marca_historial where account_id = v_d and codigo = '9001' and situacion = 'caja' and valor = 'no';
  if n <> 1 then raise exception 'PRUEBA SEM1a (c5): la marca anterior debía ir al historial (hay %)', n; end if;
  select valor, marcado_por::text into v_e, v_o from public.conta_semaforo_marca where account_id = v_d and codigo = '9001' and situacion = 'caja';
  if v_e <> 'si' or v_o <> v_adm::text then raise exception 'PRUEBA SEM1a (c6): valor % por %', v_e, v_o; end if;
  begin perform public.conta_semaforo_marcar(v_d, '9001', '{"recargo":"no","inventada":"no"}'::jsonb); raise exception 'PRUEBA SEM1a (c7): debía fallar';
  exception when sqlstate '22023' then null; end;
  select count(*) into n from public.conta_semaforo_marca where account_id = v_d and codigo = '9001' and situacion = 'recargo';
  if n <> 0 then raise exception 'PRUEBA SEM1a (c8): con una situación inexistente no se marca ninguna'; end if;
  begin perform public.conta_semaforo_marcar(v_d, '9001', '{"recargo":"quizá"}'::jsonb); raise exception 'PRUEBA SEM1a (c9): debía fallar';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_semaforo_marcar(v_d, 'ZZ9', '{"recargo":"no"}'::jsonb); raise exception 'PRUEBA SEM1a (c10): debía fallar';
  exception when sqlstate 'P0002' then null; end;
  begin perform public.conta_semaforo_marcar(v_d, '9001', '{}'::jsonb); raise exception 'PRUEBA SEM1a (c11): debía fallar';
  exception when sqlstate '22023' then null; end;

  -- b · quitar y volver a poner
  r := public.conta_semaforo_quitar(v_d, '9022');
  if (r ->> 'quitado') <> 'true' then raise exception 'PRUEBA SEM1a (b1): %', r; end if;
  r := public.conta_semaforo_quitar(v_d, '9022');
  if (r ->> 'quitado') <> 'false' then raise exception 'PRUEBA SEM1a (b2): quitar dos veces no cambia nada: %', r; end if;
  select quitado_motivo into v_e from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9022';
  if v_e <> 'a_mano' then raise exception 'PRUEBA SEM1a (b3): %', v_e; end if;
  r := public.conta_semaforo_anadir(v_d, array['9022']);
  if (r ->> 'anadidos')::int <> 1 then raise exception 'PRUEBA SEM1a (b4): %', r; end if;
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9022' and quitado_en is null and quitado_motivo is null;
  if n <> 1 then raise exception 'PRUEBA SEM1a (b5): volver a poner debía reabrirlo'; end if;

  -- f · una persona de otra cuenta (la administradora no es de v_otra): refusa
  begin perform public.conta_semaforo_anadir(v_otra, array['9005']); raise exception 'PRUEBA SEM1a (f1): debía fallar';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_semaforo_quitar(v_otra, '9005'); raise exception 'PRUEBA SEM1a (f2): debía fallar';
  exception when sqlstate '42501' then null; end;
  -- … ni siquiera si la cuenta no es un despacho aunque sea suya: v_otra no tiene tax_advisor_since.

  -- guardar_lectura no la ejecuta quien está conectado.
  begin perform public.conta_semaforo_guardar_lectura(v_d, '9001', '{"tipoContabilidad":1}'::jsonb, null); raise exception 'PRUEBA SEM1a (f3): debía fallar';
  exception when sqlstate '42501' then null; end;
  execute 'reset role';

  -- d · desde_lista (como la administradora)
  insert into public.conta_despacho_empresa (account_id, codigo, origen) values (v_d, '9900', 'erp10'), (v_d, '9001', 'erp10') on conflict do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.conta_semaforo_desde_lista(v_d);
  execute 'reset role';
  if (r ->> 'anadidos')::int < 1 then raise exception 'PRUEBA SEM1a (d1): %', r; end if;
  select origen into v_o from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9900';
  if v_o is distinct from 'lista_despacho' then raise exception 'PRUEBA SEM1a (d2): origen %', v_o; end if;
  select origen into v_o from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9001';
  if v_o <> 'pegado' then raise exception 'PRUEBA SEM1a (d3): 9001 ya estaba y conserva su origen, y es %', v_o; end if;

  -- e · guardar_lectura (como service_role)
  execute 'set local role service_role';
  r := public.conta_semaforo_guardar_lectura(v_d, '9001', jsonb_build_object('nombre', 'EMPRESA INVENTADA SL', 'nif', 'X0000001A', 'tipoContabilidad', 1,
        'ejercicios', jsonb_build_array(2026, 2025), 'evidencias', jsonb_build_object('ue_compras', jsonb_build_object('n', 23)), 'actividades', '[]'::jsonb), null);
  if (r ->> 'es_autonomo') <> 'true' then raise exception 'PRUEBA SEM1a (e1): %', r; end if;
  execute 'reset role';
  select a.nombre, a.tipo_contabilidad, a.lectura #>> '{evidencias,ue_compras,n}'
    into v_e, v_t, v_o from public.conta_semaforo_autonomo a where a.account_id = v_d and a.codigo = '9001';
  if v_e <> 'EMPRESA INVENTADA SL' or v_t <> 1 or v_o <> '23' then raise exception 'PRUEBA SEM1a (e2): % % %', v_e, v_t, v_o; end if;
  if exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = v_d and a.codigo = '9001' and (a.lectura ? 'nombre' or a.lectura ? 'nif' or a.lectura ? 'tipoContabilidad')) then
    raise exception 'PRUEBA SEM1a (e3): nombre, nif y tipo van a sus columnas, no a la lectura'; end if;
  -- con error: se queda la lectura buena y su fecha
  perform public.conta_semaforo_guardar_lectura(v_d, '9001', null, 'ERP10 tardó más de 50 s');
  if not exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = v_d and a.codigo = '9001' and a.error = 'ERP10 tardó más de 50 s' and a.leido_en is not null and a.nombre is not null) then
    raise exception 'PRUEBA SEM1a (e4): el error debe anotarse sin borrar la lectura buena'; end if;
  perform public.conta_semaforo_guardar_lectura(v_d, '9001', '{"tipoContabilidad":1,"evidencias":{}}'::jsonb, null);
  if exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = v_d and a.codigo = '9001' and a.error is not null) then raise exception 'PRUEBA SEM1a (e5): una lectura buena borra el error'; end if;
  -- tipo que falta: «sin dato», no cambia si es autónomo
  r := public.conta_semaforo_guardar_lectura(v_d, '9050', '{"evidencias":{}}'::jsonb, null);
  if (r -> 'es_autonomo') <> 'null'::jsonb or exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = v_d and a.codigo = '9050' and a.quitado_en is not null) then
    raise exception 'PRUEBA SEM1a (e5b): sin TipoContabilidad no se quita a nadie: %', r; end if;
  -- tipo 3: no es autónomo
  perform public.conta_semaforo_guardar_lectura(v_d, '9050', '{"tipoContabilidad":3,"evidencias":{}}'::jsonb, null);
  select quitado_motivo into v_e from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9050';
  if v_e is distinct from 'no_es_autonomo' then raise exception 'PRUEBA SEM1a (e6): %', v_e; end if;
  perform public.conta_semaforo_guardar_lectura(v_d, '9050', '{"tipoContabilidad":1,"evidencias":{}}'::jsonb, null);
  select quitado_motivo into v_e from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9050';
  if v_e is not null then raise exception 'PRUEBA SEM1a (e7): con tipo 1 se reabre, y es %', v_e; end if;
  -- uno quitado a mano NO se reabre solo con una lectura buena
  perform public.conta_semaforo_guardar_lectura(v_d, '9078', '{"tipoContabilidad":1,"evidencias":{}}'::jsonb, null);
  update public.conta_semaforo_autonomo set quitado_en = now(), quitado_motivo = 'a_mano' where account_id = v_d and codigo = '9078';
  perform public.conta_semaforo_guardar_lectura(v_d, '9078', '{"tipoContabilidad":2,"evidencias":{}}'::jsonb, null);
  select quitado_motivo into v_e from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9078';
  if v_e <> 'a_mano' then raise exception 'PRUEBA SEM1a (e8): %', v_e; end if;
  begin perform public.conta_semaforo_guardar_lectura(v_d, 'NOEXISTE', '{"tipoContabilidad":1}'::jsonb, null); raise exception 'PRUEBA SEM1a (e9): debía fallar';
  exception when sqlstate 'P0002' then null; end;
  execute 'reset role';

  -- f · RLS: quien no es del despacho no ve nada; la administradora sí
  insert into public.conta_semaforo_autonomo (account_id, codigo) values (v_otra, '9005');
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_otra;
  if n <> 0 then raise exception 'PRUEBA SEM1a (f4): la administradora ve % filas de otra cuenta', n; end if;
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d;
  if n < 4 then raise exception 'PRUEBA SEM1a (f5): la administradora debe ver sus filas (ve %)', n; end if;
  select count(*) into n from public.conta_semaforo_marca_historial where account_id = v_d;
  if n < 1 then raise exception 'PRUEBA SEM1a (f6): ve el historial de su despacho (ve %)', n; end if;
  begin insert into public.conta_semaforo_autonomo (account_id, codigo) values (v_d, '9077'); raise exception 'PRUEBA SEM1a (f7): escribir directo debía fallar';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  execute 'set local role anon';
  begin perform count(*) from public.conta_semaforo_autonomo; raise exception 'PRUEBA SEM1a (f8): anon no lee';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  raise notice 'PRUEBA SEM1a: todo bien.';
end $$;
rollback;
