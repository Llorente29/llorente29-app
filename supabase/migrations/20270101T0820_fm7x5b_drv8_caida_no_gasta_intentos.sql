-- supabase/migrations/20270101T0820_fm7x5b_drv8_caida_no_gasta_intentos.sql
-- cambia: public._conta_drive_apuntar(uuid,jsonb) · prueba: supabase/staging/sql/20270101_fm7x5b_drv8_caida_no_gasta_intentos_prueba.sql
--
-- DRV8 · Un fichero de Drive no gasta intentos mientras la lectura está caída. El 31/12 la lectura estuvo parada ocho horas por el tope de gasto de la API y
-- cada pasada sumaba en «intentos». Con 24 o más, el primer fallo por tiempo daba el fichero por perdido sin que ninguno de esos intentos fuera suyo.
-- Ahora, un fallo de caída que no sea por tiempo (tope de gasto, clave, límite, proveedor) deja el contador como estaba. El tiempo agotado y los fallos del
-- documento cuentan como antes.
--
-- CAMBIA, con su respaldo, _conta_drive_apuntar (misma firma). No escribe en ninguna fila que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270101T0820_fm7x5b_drv8_caida_no_gasta_intentos.down.sql

select public._respaldar_funcion('public._conta_drive_apuntar(uuid,jsonb)', '20270101T0820_fm7x5b_drv8_caida_no_gasta_intentos');
create or replace function public._conta_drive_apuntar(p_carpeta uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_del_documento integer := 0; v_intento integer := 1; v_clase text; v_causa text;
begin
  -- DRV3 · El porqué del fallo lo acaba de dejar la lectura en la llegada.
  if p->>'estado' = 'error' then
    select b.read_failure, b.read_failure_cause into v_clase, v_causa from public.document_inbox b
     where b.id = nullif(p->>'inbox_id', '')::uuid and b.read_failure_at > now() - interval '10 minutes';
    if v_clase = 'documento' then v_del_documento := 1; end if;
    -- DRV8 · Con la lectura caída, el intento no es del fichero. Salvo el tiempo agotado, que sí puede serlo.
    if v_clase = 'caida' and coalesce(v_causa, 'tiempo') <> 'tiempo' then v_intento := 0; end if;
  end if;
  insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, creado_en_drive, inbox_id, estado, texto, intentos, intentos_documento)
  select c.id, c.account_id, c.company_id, p->>'drive_id', coalesce(p->>'md5', ''), p->>'nombre', left(p->>'ruta', 500),
         nullif(p->>'creado', '')::timestamptz, nullif(p->>'inbox_id', '')::uuid, p->>'estado', left(p->>'texto', 1000), v_intento, v_del_documento
    from public.conta_drive_carpeta c where c.id = p_carpeta
  on conflict (carpeta_id, drive_id, md5) do update
     set inbox_id = coalesce(excluded.inbox_id, conta_drive_fichero.inbox_id), estado = excluded.estado, texto = excluded.texto,
         intentos = conta_drive_fichero.intentos + excluded.intentos, visto_at = now(),
         intentos_documento = conta_drive_fichero.intentos_documento + excluded.intentos_documento;
end $$;
revoke all on function public._conta_drive_apuntar(uuid, jsonb) from public, anon, authenticated;
grant execute on function public._conta_drive_apuntar(uuid, jsonb) to service_role;
