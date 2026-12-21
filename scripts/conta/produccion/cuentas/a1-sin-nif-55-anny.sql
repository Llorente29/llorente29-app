-- scripts/conta/produccion/cuentas/a1-sin-nif-55-anny.sql
--
-- A1d · LO QUE CUENTA LA TANDA (1400), antes y después. SOLO LEE. Lo que FALTA: después, 0. Sin Anny (staging), 0. Medido 21/12: 1.
select clave, valor from (
  -- quieta: clave de 2025 traída el 14/12; la traída solo cambia su tipo_factura
  select 1 o, 'Recibida 55 de 2025 de Anny sin N.I.F. en ERP10 sin su marca en Sumied' clave,
         (select count(*) from public.conta_estimacion_erp10_tipo t
           where t.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and t.ejercicio = 2025 and t.actividad = 2 and t.numero = 55 and coalesce((to_jsonb(t)->>'sin_nif_erp10')::boolean, false) = false)::text valor  -- staging puede no tener la columna
) x order by o;
