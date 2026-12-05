-- scripts/conta/produccion/cuentas/a20f-ficha-502.sql
--
-- A20f (0700) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, códigos y números (T11).
--   1. El 502 en QBO: de qué ficha (s = la sociedad, t = el titular) · ¿la ficha tiene NIF, calle, CP y población? · ¿NIF y nombre
--      de Cegid? Medido el 03/12: s · no · no. Con la tanda: t · sí · sí.
--   2. Filas de cobro de QBO con código · huella código=party (cambia solo la del 502).
--   3. Revisiones vivas de noviembre por serie: cuántas · céntimos (no cambian: una por otra, mismo total).
--   4. Vistos buenos vivos de noviembre (no cambian).
select clave, valor from (
  -- quieta: solo la escriben «Atar», las tandas y la lectura de Bitrix24/GoCardless, que no cambia la ficha del 502 en minutos
  select 1 o, 'El 502 en QBO · ficha · pasa la emisión · NIF y nombre de Cegid' clave,
    coalesce((select case c.party_id when 'e89f74ef-98ff-4b1d-a4e1-783048fb7a37' then 's' when '8a87f966-11d3-433c-a46c-a3b6ff00851b' then 't' else 'otra' end
                     || ' · ' || case when coalesce(btrim(p.tax_id), '') <> '' and coalesce(btrim(cf.fiscal_street), '') <> '' and coalesce(btrim(cf.fiscal_postal_code), '') <> ''
                                       and coalesce(btrim(cf.fiscal_city), '') <> '' then 'sí' else 'no' end
                     || ' · ' || case when p.tax_id = public.party_nif(k.nif) and coalesce(cf.legal_name, p.name) = btrim(k.nombre_fiscal) then 'sí' else 'no' end
                from public.conta_cobro_cliente c join public.party p on p.id = c.party_id left join public.customer_fiscal cf on cf.party_id = p.id
                left join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = 502
               where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente = 502), 'ninguna') valor
  union all
  -- quieta: como la 1
  select 2, 'Filas de cobro de QBO con código · cuántas · huella código=party',
    (select count(*) || ' · ' || md5(string_agg(codigo_cliente || '=' || party_id, '|' order by codigo_cliente, party_id))
       from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente is not null)
  union all
  -- quieta: solo la escriben la tanda y «Revisar las facturas», que nadie pulsa durante el ensayo ni el real
  select 3, 'Revisiones vivas de noviembre · serie: cuántas · céntimos',
    (select string_agg(serie || ': ' || n || ' · ' || c, '; ' order by serie)
       from (select serie, count(*) n, sum(round(total * 100))::bigint c from public.conta_factura_revision
              where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null group by 1) x)
  union all
  -- quieta: solo los escribe «Todo correcto» / «Emitir», que nadie pulsa durante el ensayo ni el real
  select 4, 'Vistos buenos vivos de noviembre · serie: facturas · total',
    coalesce((select string_agg(serie || ': ' || facturas || ' · ' || total, '; ' order by serie) from public.conta_factura_visto_bueno
               where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mes = date '2026-11-01' and sustituido_at is null), 'ninguno')
) q order by o;
