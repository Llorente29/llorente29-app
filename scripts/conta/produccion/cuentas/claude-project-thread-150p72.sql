-- scripts/conta/produccion/cuentas/claude-project-thread-150p72.sql
--
-- Precio por meses y estado confirmado · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna tabla y, con la tabla nueva
-- vacía, lo que cambia tiene que dar lo mismo: la vista, una fila por cuota y por paquete; y cada cuota, su importe de siempre.
select clave, valor from (
  -- quieta: compara dos recuentos en la misma lectura; una cuota nueva a mitad del ensayo cuenta en los dos.
  select 1 o, 'la vista tiene una fila por cuota y por paquete' clave,
         case when (select count(*) from public.conta_consulta_asignacion) = (select count(*) from public.conta_linea) + (select count(*) from public.conta_cliente_paquete) then 'sí' else 'no' end valor
  union all
  -- quieta: siempre es 0, porque compara cada cuota con su propio importe, haya las que haya.
  select 2, 'cuotas al mes que valen este mes otra cosa que su importe puesto', count(*)::text from public.conta_linea l
   where l.importe_propio is not null and l.periodo = 'mes' and l.desde <= date_trunc('month', now())::date and (l.hasta is null or l.hasta >= date_trunc('month', now())::date)
     and public.conta_linea_al_mes(l.id, date_trunc('month', now())::date) is distinct from l.importe_propio
) t order by o;
