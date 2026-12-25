-- supabase/vuelta-atras/20261225T0300_yg4p2r_rev3_tickets_a_cegid.down.sql
-- REV3 · la vuelta atrás: las dos funciones, como estaban, y fuera la llave. Lo que ya haya subido a Cegid se queda allí (la conexión no deja borrar) con su vínculo en Sumied.
select public._restaurar_funcion(f, '20261225T0300_yg4p2r_rev3_tickets_a_cegid')
  from unnest(array['public.conta_erp10_recibidas_pendientes(integer)', 'public._conta_erp10_gastos_sin_entrar(interval)']) f;
drop function if exists public._conta_iva_gasto_sube_en(uuid);
alter table public.conta_erp10_traida_libros_cuenta drop column if exists iva_gasto_sube_en;
