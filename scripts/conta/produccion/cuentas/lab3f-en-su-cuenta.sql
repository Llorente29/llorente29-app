-- scripts/conta/produccion/cuentas/lab3f-en-su-cuenta.sql
--
-- LAB3f · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE.
select 'cuentas con marca' as clave, count(*)::text as valor from public.accounts where product_brand is not null
union all select 'locales con empresa', count(*)::text from public.locations where company_id is not null
union all select 'empresas en la actualización con Cegid', count(*)::text from public.lab_cegid_empresa
union all select 'trabajadores de esa cuenta', count(*)::text from public.employees where account_id = 'a175c0b8-2eaf-4285-9688-53042910a86e'
order by 1;
