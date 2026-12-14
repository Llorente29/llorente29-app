-- scripts/conta/produccion/cuentas/age1-conciliacion-estimacion.sql
--
-- AGE1 · Soltar los 5 casados de la autónoma · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0800 suelta 5 casados
-- (bank_match a «deshecho», su movimiento a «pendiente», su payout sin casado) de UNA empresa y no toca ningún asiento: se
-- mide lo casado, los movimientos y los payouts de todas las cuentas, y de la autónoma sus 5 casados, sus movimientos, sus
-- payouts y sus 64 asientos. Con un corte de fecha fijo para que lo que otro proceso escriba a mitad del ensayo no lo pare
-- (el #241). Siempre una fila con todas las cuentas juntas (huella de tabla entera, regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · lo casado: filas · huella (id, estado, asiento)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.status, m.journal_entry_id), ';' order by m.id)), 12), 'ninguno') valor
    from public.bank_match m where m.created_at < timestamptz '2026-12-14 08:00:00+01'
  union all
  select 0, null, 'todas las cuentas · payouts de GoCardless: filas · huella (gc_id, casado)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.company_id, p.gc_id, p.match_id), ';' order by p.company_id, p.gc_id)), 12), 'ninguno')
    -- quieta salvo la lectura de GoCardless de cada noche (añade payouts nuevos, no cambia el casado de los de antes).
    from public.conta_gc_payout p where p.llegada < date '2026-12-14'
  union all
  select 1, m.account_id, 'cuenta ' || m.account_id || ' · casados vivos', count(*)::text
    from public.bank_match m where m.created_at < timestamptz '2026-12-14 08:00:00+01' and m.status = 'vivo' group by m.account_id
  union all
  select 2, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'la autónoma · sus 5 casados por estado',
         coalesce(string_agg(status || ' ' || n, ', ' order by status), 'ninguno')
    from (select status, count(*) n from public.bank_match where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
            and created_at < timestamptz '2026-12-14 08:00:00+01' group by 1) x
  union all
  select 2, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'la autónoma · movimientos del banco por estado',
         coalesce(string_agg(status || ' ' || n, ', ' order by status), 'ninguno')
    -- quieta: con el código del PR publicado, el agente ya no cambia el estado de sus movimientos.
    from (select status, count(*) n from public.bank_movement where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
            and created_at < timestamptz '2026-12-14 08:00:00+01' group by 1) x
  union all
  select 2, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'la autónoma · asientos: filas · huella (no se tocan)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', e.id, e.status, e.series, e.number, e.chain_seq, e.hash), ';' order by e.id)), 12), 'ninguno')
    from public.journal_entry e where e.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and e.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
      and e.created_at < timestamptz '2026-12-14 08:00:00+01'
) t order by o, account_id, clave;
