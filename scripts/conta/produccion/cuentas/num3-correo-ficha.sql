-- scripts/conta/produccion/cuentas/num3-correo-ficha.sql
--
-- NUM3 · Correo de la ficha desde Cegid · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0540 pone el correo de Cegid en
-- la ficha fiscal de los clientes de las 58 facturas de diciembre de la autónoma que no lo tienen (52 esperados) y apunta cada
-- uno; su vuelta atrás los quita. Se mide: las fichas de esos clientes con y sin correo, las fichas fiscales de la cuenta de la
-- autónoma y sus facturas de diciembre (que no cambian). Ningún correo en la salida: solo números.
with i as (
  select distinct ci.party_id from public.customer_invoice ci
   where ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ci.fiscal_year = 2026 and ci.status <> 'borrador'
     and ((ci.series_code = '1' and ci.number between 633 and 689) or (ci.series_code = '3' and ci.number = 18)))
    -- quieta: números ya emitidos el 16/12 en series que no se repiten; no aparece ninguna factura nueva con esos números
select clave, valor from (
  select 0 o, 'autónoma dc43e21d · clientes de las facturas de diciembre' clave, count(*)::text valor from i
  union all
  select 1, 'autónoma dc43e21d · de ellos, con correo en la ficha fiscal', count(*)::text
    from i join public.customer_fiscal cf on cf.party_id = i.party_id where nullif(btrim(cf.email), '') is not null
    -- quieta: solo los clientes de esas facturas; su correo solo lo cambia la tanda (es lo que se mide)
  union all
  select 2, 'cuenta de la autónoma · fichas fiscales', count(*)::text
    from public.customer_fiscal cf where cf.account_id = (select account_id from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
     and cf.created_at < timestamptz '2026-12-16 05:00:00+00'
  union all
  select 3, 'autónoma dc43e21d · facturas de diciembre (serie 1 633–689 y 3/18)', count(*)::text
    from public.customer_invoice ci where ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ci.fiscal_year = 2026 and ci.status <> 'borrador'
     and ((ci.series_code = '1' and ci.number between 633 and 689) or (ci.series_code = '3' and ci.number = 18))
    -- quieta: números ya emitidos el 16/12 en series que no se repiten
) t order by o, clave;
