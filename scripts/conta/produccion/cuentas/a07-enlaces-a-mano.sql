-- scripts/conta/produccion/cuentas/a07-enlaces-a-mano.sql
--
-- A07 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1010 pone en conta_gc_cliente la ficha del enlace atado a mano de la autónoma y quita ese cliente de GoCardless de la otra ficha
-- casada sola. Se mide: de la autónoma, cuántos siguen distintos (0 después) y el cliente de Cegid de sus cobros de noviembre (como lo
-- lee la relación del mes: mandato → conta_gc_cliente.party_id → conta_cobro_cliente.codigo_cliente); y que QBO no se mueve (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · clientes de GoCardless atados a mano con otra ficha en conta_gc_cliente' clave,
         count(*)::text valor
    from public.conta_gc_enlace e join public.conta_gc_cliente g on g.company_id = e.company_id and g.gc_id = e.gc_cliente_id
   where e.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and e.estado = 'atado' and e.por = 'persona' and e.party_id is not null and g.party_id is distinct from e.party_id
    -- quieta: nadie lee GoCardless de la autónoma ni ata a mano mientras se ensaya (lo avisa Julio); 13 el 02/12, la 1010 los deja en 0
  union all
  select 0, 'autónoma · fichas casadas solas con un cliente de GoCardless atado a mano a otra', count(*)::text
    from public.conta_cobro_cliente c join public.conta_gc_enlace e on e.company_id = c.company_id and e.gc_cliente_id = c.gc_cliente_id
   where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and e.estado = 'atado' and e.por = 'persona' and c.party_id <> e.party_id and c.gc_casado_por is distinct from 'persona'
    -- quieta: nadie lee GoCardless de la autónoma mientras se ensaya; 1 el 02/12, la 1010 la deja en 0
  union all
  select 0, 'autónoma · cobros de noviembre por mandato: con código de cliente · sin código · huella', 
         count(cod) || ' · ' || (count(*) - count(cod)) || ' · ' || left(md5(string_agg(gc_id || '=' || coalesce(cod::text, '-'), ';' order by gc_id)), 12)
    from (select c.gc_id, (select cc.codigo_cliente from public.conta_gc_mandato mm join public.conta_gc_cliente gcl on gcl.company_id = mm.company_id and gcl.gc_id = mm.gc_cliente_id
                           join public.conta_cobro_cliente cc on cc.company_id = mm.company_id and cc.party_id = gcl.party_id
                           where mm.company_id = c.company_id and mm.gc_id = c.mandato_gc_id) cod
            from public.conta_gc_cobro c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.fecha >= date '2026-11-01' and c.fecha < date '2026-12-01'
             and c.estado in ('confirmed', 'paid_out') and c.mandato_gc_id is not null) x
    -- quieta: noviembre ya está cobrado y nadie lee GoCardless de la autónoma mientras se ensaya; 66 · 21 el 02/12, la 1010 los deja en 87 · 0 (14 cobros pasan del 18 al 739)
  union all
  select 1, 'QBO · conta_gc_cliente: filas · huella de su ficha', count(*) || ' · ' || left(md5(string_agg(g.gc_id || '=' || coalesce(g.party_id::text, '-'), ';' order by g.gc_id)), 12)
    from public.conta_gc_cliente g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    -- quieta: la 1010 no toca QBO; si alguien lee GoCardless de QBO a mitad del ensayo, para y se repite
  union all
  select 1, 'QBO · conta_cobro_cliente: filas · huella de su cliente de GoCardless', count(*) || ' · ' || left(md5(string_agg(c.party_id::text || '=' || coalesce(c.gc_cliente_id, '-'), ';' order by c.party_id)), 12)
    from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    -- quieta: la 1010 no toca QBO
) t order by o, clave;
