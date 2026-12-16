-- supabase/vuelta-atras/20261216T1300_d1y8vs_c0_fiscal_del_cobro.down.sql
--
-- Vuelta atrás de la 1300 (C0): se quitan las dos funciones y la columna conta_servicio.sin_retencion. Si ya se marcó algún
-- servicio, esa marca se pierde (la vuelve a poner la tanda de datos del C0).
-- sin prueba con datos: solo quita lo que añade la 1300 (dos funciones y una columna que nace vacía); ida, vuelta e ida probadas en la base local (base-local.sh) el 16/12.
drop function if exists public.conta_fiscal_del_cobro(uuid);
drop function if exists public._conta_fiscal_del_cobro(uuid);
alter table public.conta_servicio drop column if exists sin_retencion;
