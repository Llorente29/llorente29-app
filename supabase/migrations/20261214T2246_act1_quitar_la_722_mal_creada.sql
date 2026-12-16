-- supabase/migrations/20261214T2246_act1_quitar_la_722_mal_creada.sql
--
-- ACT1 (14/12) · LA 722 «GESTORIA» MAL CREADA DE LA AUTÓNOMA, FUERA. En su ficha hay una actividad empresarial con el epígrafe
-- 722 y la descripción «Gestoria», sin número de ERP10 y de baja desde el 06/11/2026: se dio de alta por error el 06/11 (un
-- minuto después de la 799 Gestorías) y se dio de baja el mismo día. La 722 de verdad es la de Transporte de mercancías por
-- carretera (número 4 de ERP10, desde el 24/04/2024), que se queda.
--
-- Medido en producción, solo lectura, el 14/12 a las 22:40 y otra vez el 15/12 con main ya con el FIX2 (#1197): de esa
-- actividad no cuelga NADA. Cero filas en las nueve claves ajenas que apuntan a company_activity (conta_estimacion_emitida,
-- conta_estimacion_grupo, conta_otro_movimiento, conta_banco_regla_est, conta_estimacion_bien, conta_estimacion_amortizacion,
-- conta_estimacion_personal, conta_estimacion_personal_mes y conta_estimacion_actividad_meses), y no la cita ninguna serie. No viene de ERP10 (sin número) y no hay nada que mover.
--
-- Cómo se borra: solo esa fila, por su id, y solo si sigue siendo lo medido (de esa empresa, epígrafe 2_722, sin número de
-- ERP10, de baja) y si sigue sin colgar nada de ella. Si algo no cuadra, PARA con su frase y no borra nada. En una base donde
-- no está (staging, una local), no hace nada y lo dice.
--
-- DESTRUYE (el analizador: «autorizo»): un delete sobre company_activity. Va con «autorizo» y el nombre de este fichero.
-- Vuelta atrás: supabase/vuelta-atras/20261214T2246_act1_quitar_la_722_mal_creada.down.sql (la vuelve a dar de alta igual).

do $$
declare
  v_id constant uuid := '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a';
  v_empresa constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_a public.company_activity;
  v_cuelga integer;
begin
  select * into v_a from public.company_activity where id = v_id;
  if v_a.id is null then
    raise notice 'ACT1 · la 722 mal creada no está en esta base: nada que quitar.';
    return;
  end if;
  if v_a.company_id <> v_empresa or v_a.iae_code is distinct from '2_722' or v_a.erp10_number is not null or v_a.ended_on is null then
    raise exception 'ACT1 · la actividad % ya no es la 722 mal creada que se midió (empresa %, epígrafe %, número de ERP10 %, baja %): no se borra.',
      v_id, v_a.company_id, v_a.iae_code, v_a.erp10_number, v_a.ended_on;
  end if;
  -- Las nueve claves ajenas a company_activity que había en producción el 15/12 (con conta_estimacion_personal_mes del FIX2) y las
  -- dos que añade la 2245 (casi todas son «on delete set null» o «cascade»: borrar no pararía solo, por eso se cuentan aquí).
  select (select count(*) from public.conta_estimacion_emitida where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_grupo where actividad_id = v_id)
       + (select count(*) from public.conta_otro_movimiento where actividad_id = v_id)
       + (select count(*) from public.conta_banco_regla_est where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_bien where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_amortizacion where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_personal where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_personal_mes where actividad_id = v_id)
       + (select count(*) from public.conta_estimacion_actividad_meses where actividad_id = v_id)
       + (select count(*) from public.invoice_series where actividad_id = v_id)
       + (select count(*) from public.conta_servicio where actividad_id = v_id)
    into v_cuelga;
  if v_cuelga > 0 then
    raise exception 'ACT1 · de la 722 mal creada cuelgan % filas: no se borra. Muévelas antes a la actividad correcta.', v_cuelga;
  end if;
  delete from public.company_activity where id = v_id;
  raise notice 'ACT1 · quitada la 722 «Gestoria» mal creada de la autónoma (no colgaba nada de ella).';
end $$;
