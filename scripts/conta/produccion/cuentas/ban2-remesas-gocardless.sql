-- scripts/conta/produccion/cuentas/ban2-remesas-gocardless.sql
--
-- BAN2 · «Revisar el banco»: las remesas de GoCardless · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1835 añade
-- una columna que admite nulos, una tabla y funciones nuevas, y no escribe ningún dato: se mide que no se mueve nada de lo
-- que ya hay (lo revisado de BAN1, las remesas de GoCardless con su casado del plan general, lo casado del plan general y
-- los otros gastos del libro), con un corte de fecha fijo para que lo que otro proceso escriba a mitad del ensayo no lo pare
-- (el #241). La tabla nueva no se cuenta aquí: antes del real no existe, y nada la rellena hasta que alguien abre la
-- pantalla. Siempre una fila con todas las cuentas juntas (huella de tabla entera, regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · lo revisado del banco (BAN1): filas · huella (movimiento, estado)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', v.movement_id, v.estado, v.documento_ids), ';' order by v.movement_id)), 12), 'ninguno') valor
    from public.conta_banco_revision v where v.cuando < timestamptz '2026-12-13 18:35:00+01'
  union all
  select 0, null, 'todas las cuentas · remesas de GoCardless: filas · huella (payout, importe, comisión, casado)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.company_id, p.gc_id, p.importe, p.comision, p.match_id), ';' order by p.company_id, p.gc_id)), 12), 'ninguna')
    from public.conta_gc_payout p where p.leido_at < timestamptz '2026-12-13 18:35:00+01'
  union all
  select 0, null, 'todas las cuentas · lo casado del plan general: filas',
         count(*)::text from public.bank_match where created_at < timestamptz '2026-12-13 18:35:00+01'
  union all
  select 0, null, 'todas las cuentas · otros ingresos / gastos: filas · suma de líneas',
         count(distinct m.id) || ' · ' || coalesce(sum(l.importe), 0)::text
    from public.conta_otro_movimiento m left join public.conta_otro_movimiento_linea l on l.movimiento_id = m.id
   where m.creado_en < timestamptz '2026-12-13 18:35:00+01'
  union all
  select 1, v.account_id, 'cuenta ' || v.account_id || ' · lo revisado del banco', count(*)::text
    from public.conta_banco_revision v where v.cuando < timestamptz '2026-12-13 18:35:00+01' group by v.account_id
) t order by o, account_id, clave;
