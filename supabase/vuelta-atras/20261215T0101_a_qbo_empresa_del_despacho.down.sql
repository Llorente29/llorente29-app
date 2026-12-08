-- supabase/vuelta-atras/20261215T0101_a_qbo_empresa_del_despacho.down.sql
-- E6 · vuelta atrás de la 0101: la empresa del despacho de «Asesoría QBO», otra vez vacía, solo si sigue siendo la que
-- puso la 0101 (si su administrador la cambió después en la pantalla, se queda la suya). Va antes que la de la 0100.
update public.accounts
   set despacho_empresa_id = null, updated_at = now()
 where id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and despacho_empresa_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
