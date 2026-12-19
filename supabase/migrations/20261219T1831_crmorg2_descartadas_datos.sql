-- supabase/migrations/20261219T1831_crmorg2_descartadas_datos.sql
--
-- CRMORG2 · Organigrama, PR 2: arreglo de datos de una sola vez (docs/conta/crm/organigrama_diseno.md §6.2).
-- Hasta hoy, _conta_crm_responsable_poner dejaba la propuesta pendiente como «descartada», igual que si el usuario la hubiera
-- rechazado. Ahora hay descartada_por ('usuario' o 'sustituida'). A las descartadas de hoy, que la tienen nula:
--   · 'sustituida' cuando el mismo par (cuenta, cliente, área) tiene una vigente o anterior con desde_at = hasta_at de la
--     descartada (la creó el mismo «poner», en la misma transacción: mismo now());
--   · 'usuario' el resto, que es lo prudente (el reparto no las vuelve a proponer).
-- Solo toca filas con estado = 'descartada' y descartada_por nulo; se puede pasar dos veces (la segunda no encuentra ninguna).
-- No toca ninguna otra columna. Nada en el camino del pedido.
--
-- cambia: public.conta_crm_cliente_responsable · prueba: supabase/staging/sql/20261219_crmorg2_aceptar_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261219T1831_crmorg2_descartadas_datos.down.sql

set local lock_timeout = '20s';

update public.conta_crm_cliente_responsable d
   set descartada_por = case
         when exists (
           select 1 from public.conta_crm_cliente_responsable v
            where v.account_id = d.account_id and v.party_id = d.party_id and v.area = d.area
              and v.estado in ('vigente', 'anterior') and v.desde_at = d.hasta_at)
         then 'sustituida' else 'usuario' end
 where d.estado = 'descartada' and d.descartada_por is null;
