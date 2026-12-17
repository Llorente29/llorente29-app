-- scripts/conta/produccion/cuentas/conta-crm-p4-cc.sql
--
-- CRM P4 (1900) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1900 añade dos columnas que admiten nulos y dos funciones: no debe mover ni un mensaje (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_crm_canal_mensaje' as clave, count(m.id)::text as valor
  from public.accounts c
  left join public.conta_crm_canal_mensaje m on m.account_id = c.id and m.momento_at < timestamptz '2026-12-17 00:00:00+01'
 group by c.id
 order by 1;
