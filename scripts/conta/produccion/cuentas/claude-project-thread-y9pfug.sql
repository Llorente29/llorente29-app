-- scripts/conta/produccion/cuentas/claude-project-thread-y9pfug.sql
--
-- GDR1 · Guardar en Drive (2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 solo añade cuatro tablas, funciones y un reloj: no mueve nada de lo que había. Se mide, por cuenta (regla 9) y con un
-- corte fijo (17/12/2026 a las 20:00 de Madrid), los mensajes de correo del CRM con adjuntos (lo que GDR1 podrá copiar, sin
-- retroactivo: nace apagada y desde su encendido), y el total de toda la base, que sale aunque el CRM esté vacío.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · mensajes de correo con adjuntos' clave, count(*)::text valor
    from public.conta_crm_canal_mensaje m where m.adjuntos is true and m.momento_at < timestamptz '2026-12-17 20:00:00+01' group by m.account_id
  union all
  select 2, 'todas las cuentas · mensajes del CRM', count(*)::text from public.conta_crm_canal_mensaje where momento_at < timestamptz '2026-12-17 20:00:00+01'
) x order by o, clave;
