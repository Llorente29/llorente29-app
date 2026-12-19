-- scripts/conta/produccion/cuentas/sem-sin-sociedades.sql
--
-- SEM · sin sociedades en el semáforo (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1500 cambia el cuerpo de conta_semaforo_desde_lista y quita del semáforo las filas que son sociedad; no crea ni borra ninguna.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 15:00:00+00' group by c.account_id   -- quieta: la 1500 no crea ninguna
  union all
  select 2, 'todas las cuentas · filas del semáforo', count(*)::text from public.conta_semaforo_autonomo   -- quieta: solo la escribe una persona del despacho desde la pantalla; igual antes y después
  union all
  select 3, 'todas las cuentas · filas del semáforo vivas', count(*)::text from public.conta_semaforo_autonomo where quitado_en is null   -- quieta: solo la escribe una persona del despacho; 5 antes, 1 después (Anny)
) t order by o, clave;
