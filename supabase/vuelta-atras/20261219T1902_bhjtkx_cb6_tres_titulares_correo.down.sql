-- supabase/vuelta-atras/20261219T1902_bhjtkx_cb6_tres_titulares_correo.down.sql
--
-- CB6 · Vuelta atrás de la tanda 3: las tres fichas vuelven a no tener correo de factura (la tanda solo lo puso donde no había).
set local lock_timeout = '20s';
update public.customer_fiscal set email = null
 where party_id in ('948ba2a1-dccf-4a1e-a0a9-ef75c88c9b19', 'b77262ec-c913-4046-8f23-0827b75179c3', 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76') and email is not null;
