-- supabase/staging/sql/20261218_cn2_cuadre_noche_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de CN2a (20261218T2230_v3fr3o_cn2_cuadre_noche), que el ensayo pone delante en la misma sesión
-- (con la 2100 de CN1). Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_erp10_cuadre_reserva,
-- public.conta_erp10_cuadre_reservar(date, uuid), public.conta_erp10_cuadre_liberar(uuid), public.conta_erp10_cuadre_avisar(date, boolean), public.conta_erp10_cuadre_por_cuadrar(date) y
-- public.conta_erp10_cuadre_despertar().
--
-- Con tres empresas inventadas con la salida a ERP10 encendida y un vínculo de estimación: reservar da una a una y nunca la misma dos
-- veces; no hay nada más que reservar con todas reservadas; una cuadrada ya no sale; una «no_se_pudo» vuelve hasta 3 veces; una reserva
-- cortada cuenta como intento y a la tercera deja la noche «no_se_pudo»; el correo no sale mientras falte una empresa, sale una vez (con
-- recuentos, sin importes) y una noche toda en verde no manda nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_erp10_cuadre_reservar(date, uuid)') is null or to_regprocedure('public.conta_erp10_cuadre_avisar(date, boolean)') is null then raise exception 'PRUEBA CN2 · 0: falta la 2230 delante.'; end if;
end $$;

do $$
declare
  a uuid; b uuid; c uuid;
  n date := '2026-12-10'; r jsonb; r2 jsonb; r3 jsonb; v jsonb; q int; ped jsonb := jsonb_build_object('ejercicios', jsonb_build_array(2026), 'niveles', jsonb_build_array(1), 'libros', jsonb_build_array('emitida'));
begin
  -- Tres sociedades cualquiera de staging, con la salida a ERP10 encendida y un vínculo de estimación inventado (todo se deshace).
  select id into a from public.company where public.cuenta_puede_salir(account_id) order by id limit 1 offset 0;
  select id into b from public.company where public.cuenta_puede_salir(account_id) order by id limit 1 offset 1;
  select id into c from public.company where public.cuenta_puede_salir(account_id) order by id limit 1 offset 2;
  if c is null then raise exception 'PRUEBA CN2 · 1: hacen falta tres sociedades en la base.'; end if;
  delete from public.conta_erp10_salida_empresa where company_id in (a, b, c);
  delete from public.conta_erp10_cuadre where company_id in (a, b, c);
  delete from public.conta_erp10_libro_ingresos where company_id in (a, b, c);
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos)
    select id, account_id, 'libro_ingresos', '1', '{"*": "01"}'::jsonb from public.company where id in (a, b, c);
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, es_pruebas, codigo_erp10)
    select id, account_id, true, false, (row_number() over (order by id))::text from public.company where id in (a, b, c);
  insert into public.conta_erp10_vinculo (company_id, account_id, modo, clase, doc_tabla, doc_id, origen)
    select id, account_id, 'estimacion', 'emitida', 'customer_invoice', gen_random_uuid(), 'sumied' from public.company where id in (a, b, c);
  -- Solo estas tres cuentan en la prueba (el resto de la base se apaga hasta el rollback).
  update public.conta_erp10_salida_empresa set encendida = false where company_id not in (a, b, c);

  -- Reservar: una a una, nunca la misma dos veces.
  r := public.conta_erp10_cuadre_reservar(n); r2 := public.conta_erp10_cuadre_reservar(n); r3 := public.conta_erp10_cuadre_reservar(n);
  if r is null or r2 is null or r3 is null or (r ->> 'company_id') in ((r2 ->> 'company_id'), (r3 ->> 'company_id')) or (r2 ->> 'company_id') = (r3 ->> 'company_id') then raise exception 'PRUEBA CN2 · 1: reservar da tres distintas: % % %', r, r2, r3; end if;
  if public.conta_erp10_cuadre_reservar(n) is not null then raise exception 'PRUEBA CN2 · 2: con las tres reservadas no queda nada.'; end if;
  -- Cuadrar ahora: una reservada fresca no se coge.
  if public.conta_erp10_cuadre_reservar(n, (r ->> 'company_id')::uuid) is not null then raise exception 'PRUEBA CN2 · 3: «ahora» sobre una reservada fresca.'; end if;

  -- Una cuadra: ya no sale. Otra cae (intento 1) y vuelve; la tercera se queda reservada.
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', r ->> 'company_id', 'noche', n) || ped || '{"recuentos": {"emitida.sumied": 5, "emitida.erp10": 5}}'::jsonb);
  perform public.conta_erp10_cuadre_liberar((r ->> 'company_id')::uuid);
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', r2 ->> 'company_id', 'noche', n, 'estado', 'no_se_pudo', 'motivo', 'ERP10 no contesta', 'intento', 1));
  perform public.conta_erp10_cuadre_liberar((r2 ->> 'company_id')::uuid);
  v := public.conta_erp10_cuadre_reservar(n);
  if v is null or v ->> 'company_id' <> r2 ->> 'company_id' or (v ->> 'intento')::int <> 2 then raise exception 'PRUEBA CN2 · 4: la caída vuelve con intento 2: %', v; end if;

  -- El correo no sale mientras falte una empresa (la reservada de la tercera y la caída que vuelve).
  v := public.conta_erp10_cuadre_avisar(n);
  if (v ->> 'enviado')::boolean or v ->> 'motivo' <> 'faltan empresas por cuadrar' then raise exception 'PRUEBA CN2 · 5: %', v; end if;

  -- Las dos caen del todo (intento 3); la reservada cortada de la tercera: reserva vieja con 3 intentos → no_se_pudo.
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', r2 ->> 'company_id', 'noche', n, 'estado', 'no_se_pudo', 'motivo', 'ERP10 no contesta', 'intento', 3));
  perform public.conta_erp10_cuadre_liberar((r2 ->> 'company_id')::uuid);
  update public.conta_erp10_cuadre_reserva set desde = now() - interval '15 minutes', intentos = 3 where company_id = (r3 ->> 'company_id')::uuid;
  if public.conta_erp10_cuadre_reservar(n) is not null then raise exception 'PRUEBA CN2 · 6: no queda nada que reservar (la cortada 3 veces se cierra sola).'; end if;
  select count(*) into q from public.conta_erp10_cuadre where noche = n and estado = 'no_se_pudo';
  if q <> 2 then raise exception 'PRUEBA CN2 · 7: dos «no_se_pudo» esta noche, hay %', q; end if;
  if exists (select 1 from public.conta_erp10_cuadre_reserva where company_id = (r3 ->> 'company_id')::uuid) then raise exception 'PRUEBA CN2 · 8: la reserva cortada se borra.'; end if;

  -- El correo: sale una vez, con recuentos y sin importes; la segunda vez no repite.
  v := public.conta_erp10_cuadre_avisar(n);
  if not (v ->> 'enviado')::boolean or (v ->> 'no_se_pudo')::int <> 2 or (v ->> 'empresas')::int <> 3 then raise exception 'PRUEBA CN2 · 9: %', v; end if;
  v := public.conta_erp10_cuadre_avisar(n);
  if (v ->> 'enviado')::boolean then raise exception 'PRUEBA CN2 · 10: el correo de la noche sale una sola vez: %', v; end if;
  select count(*) into q from public.system_alert_queue where kind = 'cuadre_erp10' and debounce_kind = 'cuadre_erp10-2026-12-10';
  if q <> 1 then raise exception 'PRUEBA CN2 · 11: un solo aviso en la cola, hay %', q; end if;

  -- Una noche toda en verde no manda nada.
  update public.conta_erp10_salida_empresa set encendida = false where company_id in (b, c);
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', a, 'noche', '2026-12-11') || ped);
  v := public.conta_erp10_cuadre_avisar('2026-12-11');
  if (v ->> 'enviado')::boolean or v ->> 'motivo' <> 'todo cuadra' then raise exception 'PRUEBA CN2 · 12: %', v; end if;

  -- Última vuelta (p_final): lo que no llegó a cuadrar se dice «no se llegó» y el correo sale; una empresa sin modo de libro no cuenta.
  update public.conta_erp10_salida_empresa set encendida = true where company_id in (b, c);
  delete from public.conta_erp10_libro_ingresos where company_id = c;
  select count(*) into q from public.conta_erp10_cuadre_por_cuadrar('2026-12-12');
  if q <> 2 then raise exception 'PRUEBA CN2 · 12b: sin libro de ingresos no se cuadra; deben faltar 2 (a y b), hay %', q; end if;
  v := public.conta_erp10_cuadre_avisar('2026-12-12');
  if (v ->> 'enviado')::boolean then raise exception 'PRUEBA CN2 · 12c: aún faltan empresas: %', v; end if;
  v := public.conta_erp10_cuadre_avisar('2026-12-12', true);
  if not (v ->> 'enviado')::boolean or (v ->> 'no_se_pudo')::int <> 2 then raise exception 'PRUEBA CN2 · 12d: en la última vuelta sale aunque falten: %', v; end if;

  -- Las funciones son solo del servicio.
  if has_function_privilege('authenticated', 'public.conta_erp10_cuadre_reservar(date, uuid)', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_avisar(date, boolean)', 'execute')
     or has_function_privilege('anon', 'public.conta_erp10_cuadre_liberar(uuid)', 'execute') then raise exception 'PRUEBA CN2 · 13: solo el servicio.'; end if;
  if has_table_privilege('authenticated', 'public.conta_erp10_cuadre_reserva', 'select') then raise exception 'PRUEBA CN2 · 14: la reserva es solo del servicio.'; end if;
  raise notice 'PRUEBA CN2: comprobaciones en verde';
end $$;
rollback;
