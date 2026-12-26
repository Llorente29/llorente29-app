-- supabase/migrations/20261225T2100_c47bxi_ren18_tarea_guia.sql
--
-- REN18 · LA TAREA CON LA GUÍA DE RENTA, para Anny y Julio, en Sumied y en Bitrix24 (Julio, 25/12: «una tarea en bitrix/sumied crm, explicando el proceso y el
-- funcionamiento del módulo de punta a punta», «lo pones en los dos, a Anny y a mí»).
--   · Una sola tarea en el CRM del despacho, con sus pasos y el enlace a la guía en PDF (public/descargas/guia-renta.pdf). La copia de ESPJ la lleva a Bitrix24.
--   · A quién: por su nombre entre el equipo en activo de Bitrix24 de esa cuenta. Tiene que salir uno, y solo uno, de cada; si no, para y no crea nada.
--   · La cuenta es la de la tarea guía «Cobro de enero». Donde no está esa tarea (staging, local), no hace nada.
-- Solo añade: una tarea, sus pasos y su copia. No escribe a ningún cliente. Pasarla dos veces no la repite.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2100_c47bxi_ren18_tarea_guia.down.sql

create or replace function pg_temp.ren18_uno(p_cuenta uuid, p_nombre text) returns text language plpgsql as $$
declare v text[];
begin
  select array_agg(b.bitrix_id) into v from public.conta_crm_bitrix_usuario b
   where b.account_id = p_cuenta and b.activo and b.tipo = 'employee' and split_part(lower(btrim(b.nombre)), ' ', 1) = p_nombre;
  if coalesce(cardinality(v), 0) <> 1 then
    raise exception 'REN18 · con el nombre «%» hay % personas en activo en Bitrix24, y tiene que haber una.', p_nombre, coalesce(cardinality(v), 0);
  end if;
  return v[1];
end $$;

do $$
declare
  t constant uuid := '5e18a000-0000-4000-8000-000000000018'; v_cuenta uuid; b_anny text; b_julio text; u_anny uuid; u_julio uuid;
begin
  select account_id into v_cuenta from public.conta_crm_tarea where id = 'bdd354ce-2c4d-42e5-90b4-1ccc334d8d88';
  if v_cuenta is null and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'REN18 · esto es producción y no encuentro la tarea «Cobro de enero»: no sé en qué cuenta va.';
  end if;
  if v_cuenta is null then raise notice 'REN18 · aquí no está el CRM del despacho: no se crea nada.'; return; end if;
  if exists (select 1 from public.conta_crm_tarea where id = t) then raise notice 'REN18 · la tarea ya está.'; return; end if;

  b_anny := pg_temp.ren18_uno(v_cuenta, 'anny'); b_julio := pg_temp.ren18_uno(v_cuenta, 'julio');
  u_anny := public._conta_crm_usuario_de_bitrix(v_cuenta, b_anny); u_julio := public._conta_crm_usuario_de_bitrix(v_cuenta, b_julio);
  if u_julio is null then raise exception 'REN18 · Julio no está unido a su usuario de Sumied.'; end if;
  if u_anny is null then raise exception 'REN18 · Anny no está unida a su usuario de Sumied.'; end if;
  if u_anny = u_julio then raise exception 'REN18 · Anny y Julio salen con el mismo usuario.'; end if;

  insert into public.conta_crm_tarea (id, account_id, titulo, detalle, responsable_id, area)
  values (t, v_cuenta, 'Guía de Renta: cómo funciona de punta a punta',
'Cómo se lleva una renta en Sumied, desde decidir a quién se la hacemos hasta apuntarla como presentada.

La guía completa, con una captura de cada pantalla: https://app.sumied.com/descargas/guia-renta.pdf

Los pasos de abajo son el recorrido. Hacedlo una vez con una renta vuestra y marcad cada paso al terminarlo. Lo que no se entienda o falte, escribidlo aquí.

Lo que Sumied no hace:
- No presenta la renta en Hacienda. Se presenta en Renta WEB y en Sumied se apunta.
- No trae los datos fiscales de Hacienda. Hay que contrastarlos allí.
- No cobra desde el enlace del cliente. Solo enseña el precio para que lo apruebe.
- No manda nada solo. El enlace lo envía una persona y los recordatorios están apagados.', u_anny, 'renta');

  insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel) values (t, u_julio, v_cuenta, 'colaborador');

  insert into public.conta_crm_tarea_punto (account_id, tarea_id, orden, lista, texto, donde_texto, donde_ruta) values
    (v_cuenta, t, 1, 'Preparar la campaña', 'Leer la guía y mirar el inicio: arriba dice lo siguiente que toca (Renta › Inicio)', 'Renta › Inicio', '/conta/renta'),
    (v_cuenta, t, 2, 'Preparar la campaña', 'Revisar los precios y el último día para reservar (Renta › Tarifas)', 'Renta › Tarifas', '/conta/renta/tarifas'),
    (v_cuenta, t, 3, 'Preparar la campaña', 'Confirmar a quién se la hacemos y apartar a quien no la hace (Renta › Clientes)', 'Renta › Clientes', '/conta/renta/clientes'),
    (v_cuenta, t, 4, 'Preparar la campaña', 'Traer los PDF de las rentas de 2025 y preparar las pre-rentas (Renta › Declaraciones, botones de arriba)', 'Renta › Declaraciones', '/conta/renta/declaraciones'),
    (v_cuenta, t, 5, 'Con cada cliente', 'Crear su enlace, copiar el mensaje y mandárselo para que conteste y suba su documentación (panel de la renta › Lo que manda el cliente)', 'Panel de la renta › Lo que manda el cliente', '/conta/renta/declaraciones'),
    (v_cuenta, t, 6, 'Con cada cliente', 'Revisar lo que ha mandado, pasarlo a la renta y completar ingresos, familia y deducciones (panel de la renta)', 'Panel de la renta', '/conta/renta/declaraciones'),
    (v_cuenta, t, 7, 'Con cada cliente', 'Contrastar el resultado con Renta WEB y con los datos fiscales de Hacienda', 'Renta WEB', null),
    (v_cuenta, t, 8, 'Con cada cliente', 'Enseñarle el resultado y el precio en su enlace, y esperar a que los apruebe (panel de la renta › Su visto bueno)', 'Panel de la renta › Su visto bueno', '/conta/renta/declaraciones'),
    (v_cuenta, t, 9, 'Con cada cliente', 'Presentarla en Renta WEB y apuntar en Sumied el día, el resultado y el justificante (panel de la renta › Presentada)', 'Panel de la renta › Presentada', '/conta/renta/declaraciones'),
    (v_cuenta, t, 10, 'Cada semana', 'Mirar qué se queda parado y repartir las rentas sin responsable (Renta › Inicio)', 'Renta › Inicio', '/conta/renta'),
    (v_cuenta, t, 11, 'Cada semana', 'Decidir si se encienden los recordatorios: antes se ve el correo y a cuántos les llegaría (Renta › Recordatorios)', 'Renta › Recordatorios', '/conta/renta/recordatorios');

  perform public.conta_crm_tarea_espejo_crear(t, array[b_anny, b_julio]);

  if (select count(*) from public.conta_crm_tarea_punto where tarea_id = t) <> 11 or not exists (select 1 from public.conta_crm_tarea_espejo where tarea_id = t and encendido) then
    raise exception 'REN18 · la tarea no ha quedado entera.';
  end if;
end $$;
