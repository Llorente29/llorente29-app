-- scripts/conta/produccion/cuentas/claude-project-thread-lgso6r.sql
--
-- GC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 solo cambia una función de lectura (conta_lista_clientes): ninguna fila de clientes, cobros ni GoCardless debe moverse
-- (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · fichas del CRM' as clave, count(g.party_id)::text as valor
  from public.accounts c left join public.conta_gestoria_cliente g on g.account_id = c.id
 group by c.id
union all
select 'cuenta ' || c.id || ' · cobro por cliente', count(k.party_id)::text
  from public.accounts c left join public.conta_cobro_cliente k on k.account_id = c.id
 group by c.id
order by 1;
