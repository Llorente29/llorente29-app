-- scripts/conta/produccion/cuentas/claude-project-thread-37rd5o.sql
--
-- NOE1 (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 no debe mover ni una fila: conta_crm_no_escribir (vacía) y los mensajes del CRM, por cuenta (regla 9).
select 'cuenta ' || c.id || ' · conta_crm_no_escribir' as clave, count(n.contacto)::text as valor
  from public.accounts c left join public.conta_crm_no_escribir n on n.account_id = c.id and n.at < timestamptz '2026-12-29 00:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · conta_crm_canal_mensaje', count(m.id)::text
  from public.accounts c left join public.conta_crm_canal_mensaje m on m.account_id = c.id and m.momento_at < timestamptz '2026-12-29 00:00:00+01' group by c.id
 order by 1;
