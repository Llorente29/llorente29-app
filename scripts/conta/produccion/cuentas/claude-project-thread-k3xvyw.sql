-- scripts/conta/produccion/cuentas/claude-project-thread-k3xvyw.sql
--
-- REN5 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo recuentos (T11). No cambia ninguna fila: todo tiene que salir igual.
-- Se cuentan solo las de antes del ensayo, para que una renta que abra alguien mientras tanto no lo pare.
select clave, valor from (values
  (1, 'todas las cuentas · declaraciones de renta de antes de hoy', (select count(*) from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-24 00:00:00+01')),
  (2, 'todas las cuentas · personas de renta de antes de hoy', (select count(*) from public.conta_renta_persona where creado_at < timestamptz '2026-12-24 00:00:00+01')),
  (3, 'todas las cuentas · datos de renta de antes de hoy', (select count(*) from public.conta_renta_dato where creado_at < timestamptz '2026-12-24 00:00:00+01'))
) t(o, clave, valor) order by o;
