-- AUT1 · vuelta atrás de 20261213T0746: la empresa de la autónoma vuelve a no tener régimen (nulo = plan general), como antes.
-- sin prueba con datos: cambia una sola fila, la de la empresa de la autónoma, que solo está en producción; en staging la
-- prueba (20261213_aut1_regimen_y_grupos_prueba.sql, paso 8) la ejecuta y no toca nada. La mide el ensayo con la cuenta.
update public.company_tax_profile
   set tax_regime = null
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and tax_regime = 'directa_simplificada';
