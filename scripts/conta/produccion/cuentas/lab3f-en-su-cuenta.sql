-- scripts/conta/produccion/cuentas/lab3f-en-su-cuenta.sql
--
-- LAB3f · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE.
select 'cuentas con marca' as clave, count(*)::text as valor from public.accounts where product_brand is not null  -- quieta: solo la cambian la tanda y el alta de una cuenta
union all select 'locales con empresa', count(*)::text from public.locations where company_id is not null  -- quieta: solo la cambian la tanda y el alta de un local
union all select 'empresas en la actualización con Cegid', count(*)::text from public.lab_cegid_empresa  -- quieta: solo cambia al pedir una vuelta, a las 7:00 o con el botón
union all select 'trabajadores de esa cuenta', count(*)::text from public.employees where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'  -- quieta: no tiene ninguno hasta la vuelta de las 7:00
order by 1;
