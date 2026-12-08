-- scripts/conta/produccion/cuentas/foodint-contraasientos-misma-fecha.sql
--
-- Foodint · los dos contraasientos del banco con la fecha de su anulado (0300) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. Sin nombres ni NIF: cuentas, fechas, saldos y huellas. La 0300 cambia la fecha de 2 asientos de la empresa
-- 658728c0-… (Foodint) y rehace la huella de los de detrás en la cadena. Se mide (regla 9):
--   · el saldo de la 57200001 cada día del 05/11 al 30/11 (el del Mayor del banco y el del cuadre de Bancos: validado o
--     anulado, sin el de cierre). Con la tanda cambia del 05/11 al 12/11 (+21,16) y del 16/11 al 18/11 (+31,50); el 30/11,
--     no. Después de la vuelta atrás, como antes;
--   · a 30/11, el de la 62800000 y la 41000026 (las de enfrente): no cambia;
--   · la fecha de los dos contraasientos y la huella de la cadena de la empresa;
--   · lo demás de la cuenta, que no se mueve.
-- Corte fijo: lo validado antes del 08/12/2026 a las 11:30 de Madrid (Bancos de Foodint sigue conciliando noviembre; lo
-- anulado conserva su validated_at). Lo creado o validado durante el ensayo no entra.
select clave, valor from (
  select 1 o, 'Foodint · 57200001 · saldo a ' || to_char(d, 'YYYY-MM-DD') clave,
         (select to_char(coalesce(sum(l.debit - l.credit), 0), 'FM999999990.00')
            from public.journal_line l
            join public.company_account k on k.id = l.company_account_id
            join public.journal_entry e on e.id = l.entry_id
           where k.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and k.code = '57200001'
             and e.status in ('validado', 'anulado') and e.source_type <> 'closing' and e.entry_date <= d::date
             and e.validated_at < timestamptz '2026-12-08 11:30:00+01') valor
    from generate_series(date '2026-11-05', date '2026-11-30', interval '1 day') d
  union all
  select 2, 'Foodint · ' || k.code || ' · saldo a 2026-11-30',
         to_char(coalesce(sum(l.debit - l.credit), 0), 'FM999999990.00')
    from public.company_account k
    join public.journal_line l on l.company_account_id = k.id
    join public.journal_entry e on e.id = l.entry_id
   where k.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and k.code in ('62800000', '41000026')
     and e.status in ('validado', 'anulado') and e.source_type <> 'closing' and e.entry_date <= date '2026-11-30'
     and e.validated_at < timestamptz '2026-12-08 11:30:00+01'
   group by k.code
  union all
  select 3, 'Foodint · contraasiento nº ' || c.number || ' · fecha · la de su anulado',
         c.entry_date || ' · ' || a.entry_date
    from public.journal_entry c join public.journal_entry a on a.id = c.reverses_entry_id
   where c.id in ('6af96b04-9bb5-4f95-921c-c13634e04e8a', 'c8b7e68e-a7ca-4656-83df-56e456bbf5e5')
    -- quieta: dos filas por su id; solo las cambia esta tanda
  union all
  select 4, 'Foodint · cadena de asientos: cuántos · huella (fecha, eslabón, huellas)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || entry_date || '|' || coalesce(chain_seq::text, '') || '|' || coalesce(prev_hash, '')
                    || '|' || coalesce(hash, ''), ';' order by id)), 12), 'ninguno')
    from public.journal_entry
   where company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and chain_seq is not null and validated_at < timestamptz '2026-12-08 11:30:00+01'
  union all
  select 5, 'la cuenta · asientos de las demás empresas: cuántos · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(id || '|' || entry_date || '|' || coalesce(hash, '') || '|' || status, ';' order by id)), 12), 'ninguno')
    from public.journal_entry
   where account_id = '51ad1792-6629-4ef7-833a-b57b09a86710' and company_id <> '658728c0-fcd7-46ef-a860-d4e5e6eb21d9'
     and created_at < timestamptz '2026-12-08 11:30:00+01'
) t order by o, clave;
