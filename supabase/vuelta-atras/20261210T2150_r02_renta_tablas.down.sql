-- supabase/vuelta-atras/20261210T2150_r02_renta_tablas.down.sql
--
-- R02 · Vuelta atrás de las tablas de Renta: quita todo lo que añadió la 2150 y nada más. Al final se vuelven a
-- clasificar los permisos de ERP10 (si están) para que no quede ninguna fila de conta_acceso_recurso de lo que ya no existe.
-- Los cierres primero y en orden: borrar tablas con clave ajena a accounts y conta_crm_registro toma cierre sobre
-- ellas, y tomarlo a mitad de la tanda chocó con otras sesiones (timeout y 40P01 en staging, run 48644313708).
set local lock_timeout = '20s';
lock table public.accounts, public.conta_crm_registro in share row exclusive mode;
drop table if exists public.conta_renta_caso_prueba;
drop table if exists public.conta_renta_calculo;
drop table if exists public.conta_renta_arrastre;
drop table if exists public.conta_renta_valor_operacion;
drop table if exists public.conta_renta_inmueble;
drop table if exists public.conta_renta_dato_cambio;
drop table if exists public.conta_renta_dato;
drop table if exists public.conta_renta_persona;
drop table if exists public.conta_renta_declaracion;
drop table if exists public.conta_renta_casilla;
drop table if exists public.conta_renta_parametro;
drop function if exists public._conta_renta_tocar();
drop function if exists public._conta_renta_dato_historial();
drop function if exists public._conta_renta_inmutable();
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
