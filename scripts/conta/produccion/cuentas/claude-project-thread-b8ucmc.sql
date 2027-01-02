-- scripts/conta/produccion/cuentas/claude-project-thread-b8ucmc.sql
--
-- ENG1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo cambia dos funciones: todo esto tiene que salir igual.
-- Además mide, para Julio (02/01), qué empresas reciben documentos en su carpeta de Drive y no tienen ninguna carpeta que Sumied lea, y cómo va la copia de WhatsApp.
-- Solo números: ni nombres ni importes. Con corte fijo, el 02/01/2027 a las 08:45 UTC.
with k as materialized (select timestamptz '2027-01-02 08:45:00+00' corte),
cx as materialized (select account_id from public.conta_drive_conexion where estado = 'conectada'), -- quieta: solo cambia cuando una persona conecta un Drive
recibe as materialized (
  select g.account_id, g.party_id, count(*) n from public.conta_drive_guardado g, k
   where g.estado = 'guardado' and g.party_id is not null and g.creado_at >= timestamptz '2026-12-01 00:00:00+00' and g.creado_at < k.corte group by 1, 2),
e as materialized (
  select c.id, c.account_id, d.party_id, coalesce(r.n, 0) docs,
         exists (select 1 from public.conta_drive_carpeta q where q.company_id = c.id and q.activa) lee,
         exists (select 1 from public.conta_drive_carpeta q join public.conta_drive_cliente h on h.folder_id = q.folder_id and h.account_id = q.account_id
                  where q.company_id = c.id and q.activa and h.party_id = d.party_id and h.activa) lee_la_suya,
         exists (select 1 from public.conta_drive_cliente h where h.account_id = c.account_id and h.party_id = d.party_id and h.activa) con_carpeta,
         (select a.drive from public.conta_cliente_a_punto a where a.company_id = c.id) a_punto,
         coalesce(s.estado, '') estado, coalesce(s.solo_renta, false) solo_renta,
         exists (select 1 from public.conta_crm_cliente_modelo m where m.account_id = c.account_id and m.party_id = d.party_id and m.quitado_at is null
                  and (m.valid_to is null or m.valid_to >= date '2026-10-01') and m.form_code ~ '(303|130|131|200|202|349)') modelos,
         exists (select 1 from public.journal_entry j, k where j.company_id = c.id and j.entry_date >= date '2026-10-01' and j.status = 'validado' and j.created_at < k.corte) asientos,
         exists (select 1 from public.conta_alta_sociedad z where z.company_id = c.id) de_cegid
    from public.company c join cx on cx.account_id = c.account_id cross join k
    left join lateral (select x.party_id from public.conta_despacho_empresa x where x.company_id = c.id and x.party_id is not null limit 1) d on true
    left join recibe r on r.account_id = c.account_id and r.party_id = d.party_id
    left join public.conta_crm_cliente_estado s on s.party_id = d.party_id
   where c.is_active and c.created_at < k.corte),
t as materialized (select *, (modelos or asientos) and not solo_renta and estado <> 'inactivo' contable from e),
sin_empresa as materialized (
  select r.n, exists (select 1 from public.conta_crm_cliente_modelo m where m.account_id = r.account_id and m.party_id = r.party_id and m.quitado_at is null
                       and (m.valid_to is null or m.valid_to >= date '2026-10-01') and m.form_code ~ '(303|130|131|200|202|349)') modelos
    from recibe r where not exists (select 1 from e where e.account_id = r.account_id and e.party_id = r.party_id)),
w as materialized (select estado, motivo, intentos from public.conta_drive_whatsapp, k where momento_at < k.corte),
b as materialized (select cursores->'ficheros' f, ultima_pasada->'chats' ch, ultimo_error_at, ultima_pasada_at, carga_inicial_at from public.conta_crm_bitrix_copia where encendida), -- quieta: una fila por despacho
p as materialized (
  select i.id from public.supplier_invoice i, k where i.company_id in (select company_id from public.conta_alta_sociedad) and i.status = 'en_revision' and i.discarded_at is null
     and i.raw_document_url is not null and i.invoice_date between date '2026-01-01' and date '2026-09-30' and i.created_at < k.corte),
serv as materialized (
  select l.account_id, l.party_id, l.servicio_id from public.conta_linea l where l.tipo = 'cuota' and l.party_id is not null and (l.hasta is null or l.hasta > date '2027-01-01') and l.created_at < (select corte from k)
  union select c.account_id, c.party_id, x.servicio_id from public.conta_cliente_paquete c join public.conta_paquete_linea x on x.paquete_id = c.paquete_id
         where (c.hasta is null or c.hasta > date '2027-01-01') and c.created_at < (select corte from k)),
q as materialized (
  select u.*, exists (select 1 from serv v where v.account_id = u.account_id and v.party_id = u.party_id) cuota,
         exists (select 1 from serv v join public.conta_servicio z on z.id = v.servicio_id where v.account_id = u.account_id and v.party_id = u.party_id
                  and z.nombre || ' ' || coalesce(z.incluye, '') || ' ' || z.clave ~* '(contab|fiscal|impuest|iva|aut[oó]nom|sociedad|empresa)') lleva,
         exists (select 1 from serv v join public.conta_servicio z on z.id = v.servicio_id where v.account_id = u.account_id and v.party_id = u.party_id
                  and z.nombre || ' ' || z.clave ~* '(labor|n[oó]min|emplead|trabajador)') laboral
    from (select account_id, party_id, docs, estado, solo_renta, true empresa from t where not lee and not contable
          union all select r.account_id, r.party_id, r.n, coalesce(s.estado, ''), coalesce(s.solo_renta, false), false
            from recibe r left join public.conta_crm_cliente_estado s on s.party_id = r.party_id -- quieta: se calcula de noche
           where not exists (select 1 from e where e.account_id = r.account_id and e.party_id = r.party_id)) u)
select clave, valor::text from (
  select 1 o, 'asientos' clave, count(*) valor from public.journal_entry where created_at < timestamptz '2027-01-02 08:45:00+00'
  union all select 2, 'empresas con Drive conectado', count(*) from t
  union all select 3, 'sin carpeta en lectura', count(*) from t where not lee
  union all select 4, 'sin lectura · con ficha de cliente', count(*) from t where not lee and party_id is not null
  union all select 5, 'sin lectura · inactivas', count(*) from t where not lee and estado = 'inactivo'
  union all select 6, 'sin lectura · solo renta', count(*) from t where not lee and solo_renta
  union all select 7, 'sin lectura · con modelos', count(*) from t where not lee and modelos
  union all select 8, 'sin lectura · con asientos desde octubre', count(*) from t where not lee and asientos
  union all select 9, 'sin lectura · contables', count(*) from t where not lee and contable
  union all select 10, 'sin lectura · reciben documentos', count(*) from t where not lee and docs > 0
  union all select 11, 'sin lectura · documentos', coalesce(sum(docs), 0) from t where not lee
  union all select 12, 'sin lectura · contables que reciben', count(*) from t where not lee and contable and docs > 0
  union all select 13, 'sin lectura · contables · documentos', coalesce(sum(docs), 0) from t where not lee and contable
  union all select 14, 'sin lectura · contables que reciben · de Cegid', count(*) from t where not lee and contable and docs > 0 and de_cegid
  union all select 15, 'sin lectura · contables con su carpeta apuntada', count(*) from t where not lee and contable and con_carpeta
  union all select 16, 'sin lectura · contables · sin preparar', count(*) from t where not lee and contable and a_punto is null
  union all select 17, 'sin lectura · contables · por buscar', count(*) from t where not lee and contable and a_punto = 'por_buscar'
  union all select 18, 'sin lectura · contables · sin carpeta', count(*) from t where not lee and contable and a_punto = 'sin_carpeta'
  union all select 19, 'sin lectura · contables · dudosa', count(*) from t where not lee and contable and a_punto = 'dudosa'
  union all select 20, 'sin lectura · contables · encontrada o a mano', count(*) from t where not lee and contable and a_punto in ('encontrada', 'a_mano')
  union all select 21, 'leen · reciben documentos', count(*) from t where lee and docs > 0
  union all select 22, 'leen · otra carpeta que la que recibe', count(*) from t where lee and docs > 0 and not lee_la_suya
  union all select 23, 'leen · otra carpeta · documentos', coalesce(sum(docs), 0) from t where lee and not lee_la_suya
  union all select 24, 'clientes que reciben documentos', count(*) from recibe
  union all select 25, 'documentos guardados', coalesce(sum(n), 0) from recibe
  union all select 26, 'sin empresa en Sumied · clientes que reciben', count(*) from sin_empresa
  union all select 27, 'sin empresa en Sumied · documentos', coalesce(sum(n), 0) from sin_empresa
  union all select 28, 'sin empresa en Sumied · con modelos', count(*) from sin_empresa where modelos
  union all select 29, 'sin empresa en Sumied · con modelos · documentos', coalesce(sum(n), 0) from sin_empresa where modelos
  union all select 30, 'whatsapp · mensajes', count(*) from w
  union all select 31, 'whatsapp · completos', count(*) from w where estado = 'completo'
  union all select 32, 'whatsapp · faltan', count(*) from w where estado = 'falta'
  union all select 33, 'whatsapp · faltan por el cliente', count(*) from w where estado = 'falta' and motivo in ('sin_cliente', 'varios_clientes')
  union all select 34, 'whatsapp · mirando', count(*) from w where estado = 'mirando'
  union all select 35, 'whatsapp · mirando con intentos', count(*) from w where estado = 'mirando' and intentos > 0
  union all select 36, 'bitrix · copias encendidas', count(*) from b
  union all select 37, 'bitrix · ficheros, empezada la vuelta atrás', count(*) from b where f is not null
  union all select 38, 'bitrix · ficheros, hasta el día', coalesce(max(to_char((f->>'hasta')::timestamptz, 'YYYYMMDD')::bigint), 0) from b
  union all select 39, 'bitrix · última pasada, chats cortada', count(*) from b where (ch->>'cortada')::boolean
  union all select 40, 'bitrix · última pasada, sesiones', coalesce(max((ch->>'sesiones')::bigint), -1) from b
  union all select 41, 'bitrix · con error hoy', count(*) from b, k where ultimo_error_at >= k.corte - interval '8 hours'
  union all select 42, 'bitrix · día de la última pasada', coalesce(max(to_char(ultima_pasada_at, 'YYYYMMDDHH24MI')::bigint), 0) from b
  union all select 43, 'bitrix · sin acabar la carga inicial', count(*) from b where carga_inicial_at is null
  union all select 44, 'lectura · céntimos de dólar este mes', coalesce(sum(round(100 * (public._conta_drive_gasto(account_id)->>'gastado')::numeric)), 0)::bigint from cx
  union all select 45, 'lectura · ficheros leídos este mes', coalesce(sum((public._conta_drive_gasto(account_id)->>'lecturas')::bigint), 0) from cx
  union all select 46, 'lectura · tope en dólares', coalesce(sum(round((public._conta_drive_gasto(account_id)->>'tope')::numeric)), 0)::bigint from cx
  union all select 47, 'de enero a septiembre · por revisar con documento', count(*) from p
  union all select 48, 'de enero a septiembre · chocan con lo ya apuntado', count(*) from p where public.conta_recibida_repetida(p.id) is not null
  union all select 49, 'sin llevar · activas con empresa', count(*) from q where empresa and estado <> 'inactivo' and not solo_renta
  union all select 50, 'sin llevar · activas con empresa y cuota', count(*) from q where empresa and estado <> 'inactivo' and not solo_renta and cuota
  union all select 51, 'sin llevar · activas con empresa y cuota de contabilidad o impuestos', count(*) from q where empresa and estado <> 'inactivo' and not solo_renta and lleva
  union all select 52, 'reciben con empresa', count(*) from q where empresa and docs > 0
  union all select 53, 'reciben con empresa · inactivas', count(*) from q where empresa and docs > 0 and estado = 'inactivo'
  union all select 54, 'reciben con empresa · con cuota', count(*) from q where empresa and docs > 0 and cuota
  union all select 55, 'reciben con empresa · con cuota de contabilidad o impuestos', count(*) from q where empresa and docs > 0 and lleva
  union all select 56, 'reciben con empresa · con laboral', count(*) from q where empresa and docs > 0 and laboral
  union all select 57, 'reciben sin empresa', count(*) from q where not empresa
  union all select 58, 'reciben sin empresa · inactivos', count(*) from q where not empresa and estado = 'inactivo'
  union all select 59, 'reciben sin empresa · solo renta', count(*) from q where not empresa and solo_renta
  union all select 60, 'reciben sin empresa · con cuota', count(*) from q where not empresa and cuota
  union all select 61, 'reciben sin empresa · con cuota de contabilidad o impuestos', count(*) from q where not empresa and lleva
  union all select 62, 'reciben sin empresa · con laboral', count(*) from q where not empresa and laboral
  union all select 63, 'documentos de los que tienen cuota de contabilidad o impuestos', coalesce(sum(docs), 0) from q where lleva
  union all select 64, 'bitrix · error de permiso', count(*) from public.conta_crm_bitrix_copia where encendida and ultimo_error ~* 'permis|scope|denied' -- quieta: una fila por despacho
  union all select 65, 'bitrix · error de tiempo o de límite', count(*) from public.conta_crm_bitrix_copia where encendida and ultimo_error ~* 'time|limit|tard|aborted' -- quieta: una fila por despacho
  union all select 66, 'bitrix · error de la base', count(*) from public.conta_crm_bitrix_copia where encendida and ultimo_error ~* '^(_?conta_|rpc)' -- quieta: una fila por despacho
  union all select 67, 'bitrix · minuto del error', coalesce(max(to_char(ultimo_error_at, 'YYYYMMDDHH24MI')::bigint), 0) from public.conta_crm_bitrix_copia where encendida -- quieta: una fila por despacho
) t order by o;
