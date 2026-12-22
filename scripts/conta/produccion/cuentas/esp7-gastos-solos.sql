-- scripts/conta/produccion/cuentas/esp7-gastos-solos.sql
-- ESP7 (2330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y solo columnas que existen antes de la tanda.
--   Regla 31: las empresas con la salida a ERP10 encendida, por cuenta (regla 9). La tanda no escribe en ninguna fila que exista.

-- quieta: solo la escribe Ajustes › Salida a ERP10 (encender, código)
select 'cuenta ' || c.id || ' · empresas con la salida a ERP10 encendida' as clave, count(z.company_id) filter (where z.encendida)::text as valor
  from public.accounts c left join public.conta_erp10_salida_empresa z on z.account_id = c.id group by c.id order by 1;
