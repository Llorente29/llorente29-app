-- scripts/conta/produccion/cuentas/claude-project-thread-96fe5z.sql
--
-- CNO1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no toca ningún dato: todo tiene que salir igual.
select clave, valor from (
  select 1 o, 'códigos CNO puestos en contratos' clave, count(*)::text valor
    from public.lab_contrato_condicion where cno is not null and vigente_desde < date '2027-01-02' -- quieta: un alta nueva tiene fecha posterior
  union all select 2, 'filas del catálogo de ocupaciones', count(*)::text from public.lab_catalogo where catalogo = 'ocupacion'
) t order by o, clave;
