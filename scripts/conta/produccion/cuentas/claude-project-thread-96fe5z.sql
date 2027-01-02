-- scripts/conta/produccion/cuentas/claude-project-thread-96fe5z.sql
--
-- CNO1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no toca ningún dato: todo tiene que salir igual.
select clave, valor from (
  select 1 o, 'códigos confirmados' clave, count(*)::text valor -- quieta: la función que confirma no existe antes de la tanda
    from public.lab_cambio where campo = 'cno' and motivo = 'CNO confirmado' and cuando < timestamptz '2027-01-02 12:00:00+00'
  union all select 2, 'filas del catálogo de ocupaciones', count(*)::text from public.lab_catalogo where catalogo = 'ocupacion' -- quieta: el catálogo oficial solo cambia con una migración
) t order by o, clave;
