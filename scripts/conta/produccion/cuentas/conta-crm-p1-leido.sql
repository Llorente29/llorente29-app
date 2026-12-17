-- scripts/conta/produccion/cuentas/conta-crm-p1-leido.sql
--
-- CRM P1 (1150) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1150 solo añade dos tablas y dos funciones: no debe mover ni una conversación ni un mensaje (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · conta_crm_canal_conversacion' as clave, count(v.id)::text as valor
  from public.accounts c
  left join public.conta_crm_canal_conversacion v on v.account_id = c.id and v.creado_at < timestamptz '2026-12-17 00:00:00+01'
 group by c.id
 order by 1;
