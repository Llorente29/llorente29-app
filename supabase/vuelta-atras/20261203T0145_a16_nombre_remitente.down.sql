-- A16 · vuelta atrás de 20261203T0145: lo que lee la pantalla y la puerta del envío, desde su respaldo (sin el nombre del
-- remitente); fuera la función que lo guarda y las tres columnas. Las facturas vuelven a salir con el nombre de la empresa.
select public._restaurar_funcion('public.conta_envio_factura_empezar(uuid,boolean,text)', '20261203T0145_a16_nombre_remitente');
select public._restaurar_funcion('public.conta_envio_facturas_del_mes(uuid,text)', '20261203T0145_a16_nombre_remitente');
drop function if exists public.conta_envio_gmail_nombre(uuid, text, text);
alter table public.conta_envio_gmail
  drop column if exists nombre_remitente,
  drop column if exists nombre_remitente_at,
  drop column if exists nombre_remitente_por;
