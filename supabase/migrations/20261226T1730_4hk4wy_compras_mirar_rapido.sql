-- supabase/migrations/20261226T1730_4hk4wy_compras_mirar_rapido.sql
--
-- TIEMPOS (Julio, 26/12) · Los números del menú (Facturas, Bancos…) y «Recibidas por mirar» salían «No se ha podido cargar»:
-- conta_pendientes llama a compras_mirar, y esta tardaba 9 s en QBO (5.185 proveedores) cuando el límite es 8 s.
-- Medido en producción, en una transacción revertida: compras_mirar 9.000 ms → 6 ms; conta_pendientes 8.633 ms → 227 ms.
-- Hoy, 1.686 respuestas 500 de conta_pendientes.
--
-- Causa: en la lista de fichas, el filtro «jsonb_array_length(compras_ficha_le_falta(s.id)) > 0» se evaluaba ANTES que el de
-- «tiene compras abiertas», así que compras_ficha_le_falta corría para los 5.185 proveedores en vez de para los pocos candidatos.
-- Arreglo: los candidatos se sacan primero (OFFSET 0 impide que el planificador mezcle los filtros) y solo a ellos se les pregunta.
--
-- cambia: public.compras_mirar · prueba: supabase/staging/sql/20261226_4hk4wy_compras_mirar_rapido_prueba.sql
--   MISMA firma y cuerpo vigente con dos trozos cambiados (reemplazo exacto: si un trozo no está una sola vez, no se toca nada).
--   Mismo resultado fila a fila: solo cambia el orden en que se mira. Respaldo antes, para la vuelta atrás.
--
-- No toca ningún dato. Nada en el camino del pedido.

select public._respaldar_funcion('public.compras_mirar(uuid)', '20261226T1730_4hk4wy_compras_mirar_rapido');

do $do$
declare
  v_def text := pg_get_functiondef('public.compras_mirar(uuid)'::regprocedure);
  v_a1 text := $viejo$from (select s.id, s.name, public.compras_ficha_le_falta(s.id) falta from supplier s
           where s.account_id = p_cuenta$viejo$;
  v_n1 text := $nuevo$from (select c.id, c.name, public.compras_ficha_le_falta(c.id) falta
            from (select s.id, s.name from supplier s
           where s.account_id = p_cuenta$nuevo$;
  v_a2 text := $viejo$where g.supplier_id = s.id and p.path in ('factura', 'pendiente_factura', 'liquidacion')))) x$viejo$;
  v_n2 text := $nuevo$where g.supplier_id = s.id and p.path in ('factura', 'pendiente_factura', 'liquidacion')))
            offset 0) c) x$nuevo$;
begin
  if strpos(v_def, 'offset 0) c) x') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_a1, ''))) / length(v_a1) <> 1
     or (length(v_def) - length(replace(v_def, v_a2, ''))) / length(v_a2) <> 1 then
    raise exception 'TIEMPOS: compras_mirar no es la medida (sus trozos no están una sola vez): no se toca.';
  end if;
  execute replace(replace(v_def, v_a1, v_n1), v_a2, v_n2);
end $do$;
