-- scripts/conta/produccion/cuentas/act1-actividad-de-cada-factura.sql
--
-- ACT1 · La actividad de cada factura · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2245 añade dos columnas nulas
-- (no escribe ninguna fila); la 2246 quita UNA fila de company_activity: la 722 «Gestoria» mal creada de la autónoma. Se mide:
--   · las actividades de todas las cuentas sin esa fila (huella de tabla entera, regla 9: dicho): no se mueve;
--   · la 722 mal creada: 1 antes, 0 después;
--   · las series y los servicios del catálogo (huella sin la columna nueva): no se mueven;
--   · lo que apunta a una actividad en las nueve tablas que la apuntan: no se mueve (de la 722 mal creada no colgaba nada).
select clave, valor from (
  select 0 o, 'todas las cuentas · actividades sin la 722 mal creada: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.id, a.company_id, a.iae_code, a.erp10_number, a.ended_on, a.is_main), ';' order by a.id)), 12), 'ninguna') valor
    from public.company_activity a where a.id <> '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a'
    -- quieta: las actividades se dan de alta a mano en la ficha de la empresa o al traer de ERP10, unas pocas al mes; si alguien da una de alta mientras se ensaya, el ensayo para y se repite
  union all
  select 1, 'la autónoma · la 722 «Gestoria» mal creada (sin número, de baja)', count(*)::text
    from public.company_activity a where a.id = '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a' and a.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: una sola fila, por su id; solo la quita esta tanda
  union all
  select 2, 'todas las cuentas · series de facturación: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', s.id, s.company_id, s.code, s.is_active), ';' order by s.id)), 12), 'ninguna')
    from public.invoice_series s
    -- quieta: las series se crean a mano en Definiciones, muy de tarde en tarde; si alguien crea una mientras se ensaya, el ensayo para y se repite
  union all
  select 2, 'todas las cuentas · servicios del catálogo: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', s.id, s.company_id, s.clave, s.activo), ';' order by s.id)), 12), 'ninguna')
    from public.conta_servicio s
    -- quieta: el catálogo de la tarifa lo cambia una persona en «Tarifa y paquetes», de tarde en tarde; si lo cambia mientras se ensaya, el ensayo para y se repite
  union all
  select 3, 'todas las cuentas · filas que apuntan a una actividad (9 tablas)',
    -- quieta: cuenta solo las filas con actividad de los libros de estimación (autónomos), que se guardan a mano; si alguien guarda una mientras se ensaya, el ensayo para y se repite
         ((select count(*) from public.conta_estimacion_emitida where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_grupo where actividad_id is not null)
        + (select count(*) from public.conta_otro_movimiento where actividad_id is not null)
        + (select count(*) from public.conta_banco_regla_est where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_bien where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_amortizacion where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_personal where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_personal_mes where actividad_id is not null)
        + (select count(*) from public.conta_estimacion_actividad_meses where actividad_id is not null))::text
) t order by o, clave;
