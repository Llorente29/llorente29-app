-- supabase/migrations/20261230T1920_nqf35m_apuntar_sin_sesion.sql
--
-- LAS COMPRAS SEGURAS DE LAS SOCIEDADES NO SE APUNTABAN SOLAS: el cron s01o2-apunta-solo entra sin sesión, y validar una recibida pregunta de quién es
-- (conta_motivos_para_validar → conta_de_quien_es), que solo contesta al servicio o a una persona de la cuenta: «Esa factura no es de tu cuenta». Los autónomos no pasan por
-- ahí. La pasada de las sociedades se dice del servicio mientras apunta, igual que ya hace conta_del_despacho_apuntar_todas (EMC10), y lo deja como estaba.
-- Medido en rollback en producción el 30/12: solo cambia una factura, la 2026/1/2746 (código 1044), que se apunta. Con sesión no cambia nada. Nada en el camino del pedido.
--
-- cambia: _conta_facturas_apuntar_todas · prueba: supabase/staging/sql/20261230_nqf35m_apuntar_sin_sesion_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T1920_nqf35m_apuntar_sin_sesion.down.sql
select public._respaldar_funcion('public._conta_facturas_apuntar_todas()', '20261230T1920_nqf35m_apuntar_sin_sesion');

do $$
declare
  d text := pg_get_functiondef('public._conta_facturas_apuntar_todas()'::regprocedure);
  v1 constant text := $t$declare v_e uuid; v_mal text[] := '{}';$t$;
  v2 constant text := 'else perform public._conta_facturas_apuntar(v_e);';
begin
  if strpos(d, 'request.jwt.claims') > 0 then return; end if;   -- ya pasada
  if (length(d) - length(replace(d, v1, ''))) / length(v1) <> 1 or (length(d) - length(replace(d, v2, ''))) / length(v2) <> 1 then
    raise exception '_conta_facturas_apuntar_todas no es la medida: no se toca.' using errcode = 'P0001'; end if;
  d := replace(d, v1, $t$declare v_e uuid; v_mal text[] := '{}'; v_claims text := current_setting('request.jwt.claims', true);$t$);
  d := replace(d, v2, $t$else
        -- El cron entra sin sesión, y validar una recibida pregunta de quién es: contesta solo al servicio o a una persona de la cuenta (como en EMC10).
        if nullif(v_claims, '') is null then perform set_config('request.jwt.claims', '{"role": "service_role"}', true); end if;
        perform public._conta_facturas_apuntar(v_e);
        perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);$t$);
  execute d;
end $$;
