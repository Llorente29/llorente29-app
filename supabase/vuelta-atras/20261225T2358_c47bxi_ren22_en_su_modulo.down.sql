-- supabase/vuelta-atras/20261225T2358_c47bxi_ren22_en_su_modulo.down.sql
--
-- REN22 · la vuelta atrás: se quitan de la lista de accesos; la tabla y las funciones las quita la de la T2355.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_fiscal', 'conta_renta_fiscal_pedir', 'conta_renta_fiscal_guardar', 'conta_renta_fiscales');
