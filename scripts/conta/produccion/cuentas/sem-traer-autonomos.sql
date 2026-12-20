-- scripts/conta/produccion/cuentas/sem-traer-autonomos.sql
--
-- SEM · traer autónomos (1800) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1800 solo cambia el cuerpo de conta_semaforo_desde_lista; no crea ni borra filas.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 18:00:00+00' group by c.account_id   -- quieta: la 1800 no crea ninguna
  union all
  select 2, 'todas las cuentas · filas del semáforo', count(*)::text from public.conta_semaforo_autonomo   -- quieta: solo la escribe una persona del despacho desde la pantalla
  union all
  select 3, 'todas las cuentas · filas de la lista del despacho', count(*)::text from public.conta_despacho_empresa   -- quieta: la 1800 no la toca; la escribe la lectura de ERP10
) t order by o, clave;
