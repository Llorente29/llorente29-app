-- supabase/migrations/20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.sql
-- cambia: public.conta_erp10_por_salir · prueba: supabase/staging/sql/20261226_fkssnv_frc1_asiento_visto_y_fianzas_prueba.sql
--
-- FRC1 · DOS COSAS QUE LA SALIDA A ERP10 DEJABA PARA HACER A MANO. Medido el 26/12 en producción.
--   1. LA PRIMERA RECIBIDA CON RETENCIÓN DE UNA SOCIEDAD esperaba a que una persona la sacara con el botón y diera el mes por igualado (A28). Ahora la
--      saca la cola, sola, y Sumied lee en ERP10 el asiento que ha hecho: si es el suyo, lo apunta aquí (asiento_visto_en) y las demás salen solas; si no,
--      queda por mirar (por_mirar) y no sale otra. Lo hace la función conta-erp10-cola (erp10Sacar.ts, erp10Escribir.ts).
--   2. LA FIANZA QUE LLEGA COMO FACTURA DE PROVEEDOR no lleva I.V.A., y no es una factura que esté esperando su registro: su asiento son solo cuentas de
--      tercero (40, 41, 43, 44) y de fianzas (26, 56). La salida la paraba («no tiene su registro de IVA»). Desde esta sale como asiento. Hoy es una en
--      toda la base (la de 700,51 € de Frango). Con cualquier otra cuenta (un gasto, un I.V.A.) sigue parada, igual que antes.
--
-- AÑADE: la columna asiento_visto_en a conta_erp10_envio (vacía en todas).
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción (una vez exacta; si no, para) y con respaldo.
-- autorizo: 20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.sql (Julio, 26/12 7:58: «no se pueden quedar pendientes»; 19/12 17:58: los hilos aplican solos).
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas.down.sql

alter table public.conta_erp10_envio add column if not exists asiento_visto_en timestamptz;
comment on column public.conta_erp10_envio.asiento_visto_en is
  'FRC1 · Cuándo leyó Sumied en ERP10 el asiento que hizo de esta factura y vio que es el suyo. Solo las recibidas con retención o con inversión del sujeto pasivo. null = sin mirar.';

do $$
declare
  k_firma constant text := 'public.conta_erp10_por_salir(uuid,date)';
  k_antes constant text := 'case when lb.entry_id is null and b.source_type in (''supplier_invoice'', ''customer_invoice'', ''sales_day'')' || chr(10) ||
    '                  then ''Es una factura y no tiene su registro de IVA: no sale hasta que lo tenga.'' end,';
  v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(k_firma));
  if v_def is null then raise exception 'FRC1: no está %.', k_firma; end if;
  if strpos(v_def, 'FRC1') > 0 then return; end if;   -- ya pasó
  v_n := (length(v_def) - length(replace(v_def, k_antes, ''))) / length(k_antes);
  if v_n <> 1 then raise exception 'FRC1: % no es la medida (el trozo sale % veces, y era 1): no se toca.', k_firma, v_n; end if;
  v_def := replace(v_def, k_antes,
    '-- FRC1: una fianza que llega como factura de proveedor (solo cuentas de tercero y de fianzas) no lleva I.V.A.: sale como asiento.' || chr(10) ||
    '             case when lb.entry_id is null and b.source_type in (''supplier_invoice'', ''customer_invoice'', ''sales_day'')' || chr(10) ||
    '                       and not (b.source_type = ''supplier_invoice'' and coalesce((' || chr(10) ||
    '                         select bool_and(ca.code ~ ''^(40|41|43|44|26|56)'') and bool_or(ca.code ~ ''^(26|56)'')' || chr(10) ||
    '                           from public.journal_line jl join public.company_account ca on ca.id = jl.company_account_id and ca.account_id = jl.account_id' || chr(10) ||
    '                          where jl.entry_id = b.id and jl.account_id = v_c.account_id), false))' || chr(10) ||
    '                  then ''Es una factura y no tiene su registro de IVA: no sale hasta que lo tenga.'' end,');
  perform public._respaldar_funcion(k_firma, '20261226T1300_fkssnv_frc1_asiento_visto_y_fianzas');
  execute v_def;
end $$;
