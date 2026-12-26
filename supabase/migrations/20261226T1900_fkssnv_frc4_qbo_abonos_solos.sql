-- supabase/migrations/20261226T1900_fkssnv_frc4_qbo_abonos_solos.sql
--
-- FRC4 · LOS ABONOS DE PROVEEDOR DE QBO SUBEN SOLOS A CEGID, COMO LOS DE FRANGO. Solo QBO INTEGRITY (58e574ec-…). Ni nombres ni NIF (T11).
-- Estaban apagados (ESP7, 22/12) porque ERP10 les hace mal el asiento. Desde FRC2 (#1775, desplegado) Sumied lo corrige al entrar y lo vuelve a leer; en Frango
-- entraron 8 el 26/12, todos bien.
-- No manda nada al aplicarse. Medido el 26/12: el único abono de QBO contabilizado desde octubre (01/12, 423,33 €) ya está en Cegid (2/420, enlazado a mano): la
-- cola solo lo apunta. Los que se aprueben desde ahora salen solos; antes de mandar cada uno, la cola mira en Cegid que no esté, también con otro número.
-- Nada de antes del 26/10/2026 (la fecha desde la que QBO sale a Cegid): PARA si esa fecha fuera anterior al 01/10/2026.
--
-- autorizo: 20261226T1900_fkssnv_frc4_qbo_abonos_solos.sql (Julio, 26/12 17:26: «si hazlo», a encender la subida automática a Cegid de los abonos de proveedor de QBO).
-- destruye: update en conta_erp10_salida_empresa (abonos_solos de QBO). Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1900_fkssnv_frc4_qbo_abonos_solos.down.sql (los apaga otra vez; lo que ya haya entrado se queda).

do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'FRC4: aquí no está la empresa: nada que hacer.'; return; end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_e and encendida and desde >= date '2026-10-01') then
    raise exception 'FRC4: la salida a ERP10 de QBO no está encendida, o empieza antes del 01/10/2026. No se toca nada.';
  end if;
  update public.conta_erp10_salida_empresa set abonos_solos = true where company_id = v_e and not abonos_solos;
end $$;
