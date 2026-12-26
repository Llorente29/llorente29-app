-- La vuelta atrás de 20261226T1700_ek8c0r_recibidas_de_una_vez: quita la función, que solo lee. La pantalla vuelve sola a preguntar factura a factura.
drop function if exists public.conta_recibidas_de_una_vez(uuid, date[], jsonb);
