-- scripts/conta/produccion/cuentas/fx27-qbo-concepto-cuota.sql
--
-- QBO · FX27, el concepto de una cuota · LO QUE CUENTA LA TANDA (0800), antes y después. SOLO LEE. Sin QBO (staging), 0. Sin nombres ni identificadores:
-- la cuota, por el md5 de su id (el repositorio es público). Medido el 26/12: 0 → 1.
-- quieta: el concepto de una cuota solo lo elige una persona
select 'QBO: la cuota sin concepto, ya con el de la gestoría mensual' clave, count(*)::text valor
  from public.conta_cegid_concepto_elegido
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and que = 'suscripcion' and concepto = '00001' and md5(gc_id) = '695a5f763d75dc2d2dd3d956d8dbf9fa';
