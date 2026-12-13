-- scripts/conta/produccion/cuentas/crm13-canal-rapido.sql
--
-- CRM13 · Las políticas de lectura de los canales (0740) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La
-- tanda solo cambia cuatro políticas de lectura: no cambia ninguna fila. Se mide que siguen siendo cuatro y que las
-- conversaciones creadas antes del corte no se mueven, en toda la base (etiquetado así, regla 9) y por cuenta. Corte
-- fijo: antes del 13/12/2026 a las 00:00 de Madrid (la copia de Bitrix24 y WhatsApp escriben a todas horas). Los
-- mensajes no se cuentan: la copia de los chats de Bitrix24 añade mensajes viejos a conversaciones viejas.
select clave, valor from (
  select 0 o, 'toda la base · políticas de lectura de los canales' clave,
         (select count(*) from pg_policies
           where tablename in ('conta_crm_canal_conversacion', 'conta_crm_canal_mensaje', 'conta_crm_canal_buzon', 'conta_crm_canal_wa')
             and policyname = tablename || '_leer')::text valor
  union all
  select 1, 'toda la base (todas las cuentas) · conversaciones', count(*)::text
    from public.conta_crm_canal_conversacion where creado_at < timestamptz '2026-12-13 00:00:00+01'
  union all
  select 2, 'cuenta ' || c.account_id || ' · conversaciones', count(*)::text
    from public.conta_crm_canal_conversacion c where c.creado_at < timestamptz '2026-12-13 00:00:00+01' group by c.account_id
) t order by o, clave;
