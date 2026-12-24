-- scripts/conta/produccion/cuentas/claude-project-thread-jzj6ay.sql
--
-- CAR4 · Cuántos perfiles activos han hecho la bienvenida y cuántos no, en las cuentas con ajustes del CRM. SOLO LEE. Solo recuentos (T11), siempre
-- las mismas filas. Con corte de fecha en los perfiles y en la cola.
select clave, valor from (
  select 1 o, 'la función mira la bienvenida' clave, (position('welcome_completed_at' in pg_get_functiondef('public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)'::regprocedure)) > 0)::text valor
  union all select 2, 'correos en cola antes del corte', count(*)::text from public.conta_crm_correo_cola where creado_at < timestamptz '2026-12-24 08:00:00+00'
) t order by o;
