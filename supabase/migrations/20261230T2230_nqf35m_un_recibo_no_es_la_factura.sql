-- supabase/migrations/20261230T2230_nqf35m_un_recibo_no_es_la_factura.sql
--
-- UN RECIBO NO ES LA FACTURA. Antes de subir al Cegid de una sociedad una factura del despacho se mira que no esté ya en sus libros, en otro asiento, por su importe en la cuenta del
-- despacho (EMC13). Un recibo devuelto, o el pago de un recibo cuando la que se sube es un abono, mueve ese mismo importe y la paraba para siempre: «Puede estar ya en sus libros».
-- Un asiento solo de banco y proveedor, sin gasto ni IVA, no es una factura: por su importe ya no la para. Si dice su número, sigue parándola.
-- Medido en rollback en producción el 30/12, con todas las pendientes: cambian cuatro (códigos 1418 y 697) y ninguna más. Nada en el camino del pedido.
--
-- cambia: _conta_del_despacho_ya_en_cegid · prueba: supabase/staging/sql/20261230_nqf35m_un_recibo_no_es_la_factura_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261230T2230_nqf35m_un_recibo_no_es_la_factura.down.sql
select public._respaldar_funcion('public._conta_del_despacho_ya_en_cegid(uuid)', '20261230T2230_nqf35m_un_recibo_no_es_la_factura');

do $$
declare
  d text := pg_get_functiondef('public._conta_del_despacho_ya_en_cegid(uuid)'::regprocedure);
  v1 constant text := 'not bool_or(n.prov) and bool_or(n.banco and n.igual) and bool_or(n.gasto) as directo';
  v2 constant text := 'x.importe and not (k.dias > 20';
begin
  if strpos(d, 'z.pago') > 0 then return; end if;   -- ya pasada
  if (length(d) - length(replace(d, v1, ''))) / length(v1) <> 1 or (length(d) - length(replace(d, v2, ''))) / length(v2) <> 1 then
    raise exception '_conta_del_despacho_ya_en_cegid no es la medida: no se toca.' using errcode = 'P0001'; end if;
  d := replace(d, v1, v1 || $t$,
               -- Solo banco y proveedor, sin gasto ni IVA: un recibo pagado o devuelto, no una factura.
               bool_and(n.prov or n.banco) and bool_or(n.prov) and bool_or(n.banco) as pago$t$);
  d := replace(d, v2, 'x.importe and not z.pago and not (k.dias > 20');
  execute d;
end $$;
