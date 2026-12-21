-- supabase/migrations/20261221T1400_8a6jsf_a1_sin_nif_erp10_55.sql
--
-- A1d (21/12) · Anny al céntimo con ERP10 (REGLA 1). La recibida n.º 55 de 2025 (actividad 2) también está en ERP10 SIN N.I.F. (como su
-- repetida n.º 62, ya marcada en 1310). Hasta hoy no se comparaba: el vínculo equivocado la dejaba «solo en ERP10» (arreglado en 1300).
-- 2025 no se toca en ERP10 (Julio 21/12): Sumied guarda la marca sin_nif_erp10 de esa clave. Solo la lee el cuadre. Nada va a clientes.
-- LA GUARDA: exactamente esa clave (tipo 5) o para sin cambiar nada.
--
-- cambia: public.conta_estimacion_erp10_tipo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'A1d: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  select count(*) into v_n from public.conta_estimacion_erp10_tipo
   where company_id = v_anny and ejercicio = 2025 and actividad = 2 and numero = 55 and tipo_factura = 5;
  if v_n <> 1 then raise exception 'A1d: se esperaba la recibida 55 de 2025 de Anny (tipo 5) y hay %. No se cambia nada.', v_n; end if;
  update public.conta_estimacion_erp10_tipo set sin_nif_erp10 = true
   where company_id = v_anny and ejercicio = 2025 and actividad = 2 and numero = 55 and not sin_nif_erp10;
end $$;
