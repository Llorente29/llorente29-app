-- scripts/conta/produccion/cuentas/esp4-aviso-emitidas-sin-entrar.sql
-- ESP4 (1900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y solo columnas que existen antes de la tanda.
--   Regla 31: las empresas con la salida a ERP10 encendida, por cuenta (regla 9). La tanda solo añade: no cambia ninguna.

-- quieta: solo la escribe Ajustes › Salida a ERP10 (encender, código)
select 'cuenta ' || z.account_id || ' · empresas con la salida a ERP10 encendida' clave, count(*)::text valor
  from public.conta_erp10_salida_empresa z where z.encendida group by z.account_id order by 1;
