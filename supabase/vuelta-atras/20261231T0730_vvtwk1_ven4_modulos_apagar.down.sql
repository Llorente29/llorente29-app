-- supabase/vuelta-atras/20261231T0730_vvtwk1_ven4_modulos_apagar.down.sql
-- sin prueba con datos: nombra empresas que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN4 · Vuelve a encender la salida de las dos empresas. Siguen de prueba: era así antes de apagarlas.
update public.conta_erp10_salida_empresa set encendida = true, cambiado_en = now(), cambiado_por_nombre = 'Sumied (vuelta atrás de VEN4)'
 where company_id in ('87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8') and not encendida;
