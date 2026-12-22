-- supabase/migrations/20261221T2215_8lziwk_avi1_aviso_al_incluir.sql
--
-- cambia: public._conta_crm_aviso_al_movil() · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public._conta_crm_correo_poner(uuid,uuid,text,text,text,text) · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_correo_ajuste_leer(uuid) · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_correo_ajuste_guardar(uuid,jsonb) · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_correo_cola · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_aviso · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_correo_ajuste · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_correo_pref · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_tarea_persona · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_tarea_punto · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_registro · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_cliente_responsable · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_chat_miembro · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_canal_cola · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_crm_canal_cola_persona · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_despacho_empresa · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_cyn_notificacion · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
-- cambia: public.conta_cobro_aprobador · prueba: supabase/staging/sql/20261221_8lziwk_avi1_aviso_al_incluir_prueba.sql
--
-- AVI1 · AVISAR A QUIEN SE INCLUYE EN CUALQUIER PROCESO (Julio, 21/12: «desde el momento que se incluye a alguien en cualquier proceso, sea lo que
-- sea, reciba una notificación»). Hasta hoy solo se avisaba al responsable de una tarea, a quien se le pasaba una conversación y a quien le tocaba
-- por turno una conversación o una ficha.
--
--   · Un disparador en cada tabla donde se incluye a alguien (12) apunta el alta en conta_crm_alta_pendiente. Va en la tabla y no en cada función: así
--     no se escapa ningún camino (pantalla, regla, plantilla, reparto, traspaso de una baja…).
--   · Al cerrar la transacción se avisa UNA vez por persona, con todo junto: 200 fichas traspasadas son un aviso y un correo, no 200.
--       – En la app y el móvil: siempre (el móvil, si lo tiene encendido), salvo lo que ya avisó otra función en la misma transacción.
--       – Por correo: solo si la incluye UNA PERSONA y según su preferencia (conta_crm_correo_pref.alta) y la del despacho (alta_inmediata). Lo que
--         reparte Sumied solo no manda correo: ya sale en el resumen de la mañana, y una tarea nacida de un correo que manda otro correo haría un bucle.
--   · Nunca a uno mismo, ni a quien no tiene perfil activo en esa cuenta. Ni la copia de Bitrix24, ni las importaciones, ni las fichas del embudo de
--     Cobros (una por recibo; sus tareas sí avisan), ni el chat uno a uno (avisa al escribir), ni la conversación que nace con su dueño.
--   · El correo no lleva importes ni nombres de clientes (como TAV1): el título de la tarea, y de lo demás, qué es. El aviso de la app sí los lleva.
--   · Si algo falla al avisar, lo que se estaba guardando se guarda igual.
--   · Para una carga de datos que no deba avisar: set_config('conta_crm.sin_avisos', '1', true).
--
-- Regla 9: todo por account_id. Se puede pasar dos veces. No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2215_8lziwk_avi1_aviso_al_incluir.down.sql

set local lock_timeout = '20s';

select public._respaldar_funcion('public._conta_crm_aviso_al_movil()', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._respaldar_funcion('public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._respaldar_funcion('public.conta_crm_correo_ajuste_leer(uuid)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._respaldar_funcion('public.conta_crm_correo_ajuste_guardar(uuid,jsonb)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');

-- ── 1 · Lo que se añade ──────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_aviso add column if not exists url text;
comment on column public.conta_crm_aviso.url is 'AVI1 · Qué pantalla abre, si no lo dicen objeto y objeto_id (la ficha de un cliente, una notificación…).';
alter table public.conta_crm_correo_ajuste add column if not exists alta_inmediata boolean not null default true;
alter table public.conta_crm_correo_pref add column if not exists alta boolean not null default true;
alter table public.conta_crm_correo_cola drop constraint if exists conta_crm_correo_cola_tipo_check;
alter table public.conta_crm_correo_cola add constraint conta_crm_correo_cola_tipo_check check (tipo in ('resumen', 'vencida', 'alta'));

create table if not exists public.conta_crm_alta_pendiente (
  id bigint generated always as identity primary key,
  tx bigint not null default txid_current(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null,
  por uuid,
  clase text not null,
  orden smallint not null,
  objeto text,
  objeto_id uuid not null,
  registro_id uuid,
  url text not null,
  texto text not null,
  texto_correo text not null
);
comment on table public.conta_crm_alta_pendiente is
  'AVI1 · A quién se ha incluido y en qué, solo mientras dura la transacción: al cerrarla, _conta_crm_alta_avisar avisa y la vacía.';
create index if not exists conta_crm_alta_pendiente_tx_idx on public.conta_crm_alta_pendiente (tx);
alter table public.conta_crm_alta_pendiente enable row level security;
revoke all on public.conta_crm_alta_pendiente from public, anon, authenticated;
grant all on public.conta_crm_alta_pendiente to service_role;

-- ── 2 · Apuntar el alta ──────────────────────────────────────────────────────────────────────────────────────────
-- texto y texto_correo siguen a «Fulano te ha puesto …».
create or replace function public._conta_crm_alta_apuntar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid(); v_user uuid; v_clase text; v_orden smallint := 1; v_objeto text; v_id uuid; v_reg uuid; v_url text; v_txt text; v_mail text; r record;
begin
  if coalesce(current_setting('conta_crm.sin_avisos', true), '') = '1' or coalesce(current_setting('conta_crm.origen', true), '') = 'copia_bitrix' then return null; end if;
  begin
    case tg_table_name
    when 'conta_crm_tarea' then
      if new.responsable_id is null or new.hecha_at is not null or new.archivado_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      v_user := new.responsable_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.id; v_reg := new.registro_id;
      v_txt := 'de responsable de la tarea «' || new.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_tarea_persona' then
      if tg_op = 'UPDATE' and new.papel is not distinct from old.papel and new.user_id is not distinct from old.user_id then return null; end if;
      select t.titulo, t.registro_id into r from public.conta_crm_tarea t where t.id = new.tarea_id and t.hecha_at is null and t.archivado_at is null;
      if not found then return null; end if;
      v_user := new.user_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.tarea_id; v_reg := r.registro_id;
      v_orden := case new.papel when 'colaborador' then 3 else 4 end;
      v_txt := 'de ' || new.papel || ' en la tarea «' || r.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_tarea_punto' then
      if new.responsable_id is null or new.hecho_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      select t.titulo, t.registro_id into r from public.conta_crm_tarea t where t.id = new.tarea_id and t.hecha_at is null and t.archivado_at is null;
      if not found then return null; end if;
      v_user := new.responsable_id; v_clase := 'tarea'; v_objeto := 'tarea'; v_id := new.tarea_id; v_reg := r.registro_id; v_orden := 2;
      v_txt := 'en el paso «' || left(new.texto, 200) || '» de la tarea «' || r.titulo || '»'; v_mail := v_txt;
    when 'conta_crm_registro' then
      if new.responsable_id is null or new.archivado_at is not null then return null; end if;
      if tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id then return null; end if;
      if tg_op = 'INSERT' and (new.externo_crm is not null or coalesce(new.origen, '') in ('importacion', 'copia_bitrix', 'bitrix', 'cobros')) then return null; end if;
      select e.nombre into r from public.conta_crm_embudo e where e.id = new.embudo_id;
      v_user := new.responsable_id; v_clase := 'ficha'; v_objeto := 'registro'; v_id := new.id; v_reg := new.id; v_url := '/conta/crm?ficha=' || new.id;
      v_txt := 'de responsable de «' || new.titulo || '»' || coalesce(' (' || r.nombre || ')', '');
      v_mail := 'de responsable de una ficha' || coalesce(' de «' || r.nombre || '»', '');
    when 'conta_crm_cliente_responsable' then
      if new.estado <> 'vigente' or new.user_id is null then return null; end if;
      if tg_op = 'UPDATE' and old.estado = 'vigente' and new.user_id is not distinct from old.user_id then return null; end if;
      select p.name into r from public.party p where p.id = new.party_id and p.account_id = new.account_id;
      v_user := new.user_id; v_clase := 'cliente'; v_id := new.party_id; v_url := '/conta/crm/clientes/' || new.party_id;
      v_mail := 'de responsable de un cliente' || case when new.area = 'general' then '' else ' (' || new.area || ')' end;
      v_txt := 'de responsable del cliente «' || coalesce(r.name, 'sin nombre') || '»' || case when new.area = 'general' then '' else ' (' || new.area || ')' end;
    when 'conta_crm_canal_conversacion' then
      -- Solo cuando la pasa una persona: lo que reparte la cola ya lo avisa la cola.
      if v_yo is null or new.responsable is null or new.estado = 'cerrada' then return null; end if;
      if tg_op = 'UPDATE' and new.responsable is not distinct from old.responsable then return null; end if;
      v_user := new.responsable; v_clase := 'conversacion'; v_objeto := 'conversacion'; v_id := new.id; v_reg := new.registro_id;
      v_url := '/conta/crm?conversacion=' || new.id;
      v_txt := 'de responsable de la conversación con ' || coalesce(nullif(btrim(new.nombre), ''), new.contacto); v_mail := 'de responsable de una conversación de la bandeja';
    when 'conta_crm_chat_miembro' then
      select c.tipo, public._conta_crm_chat_nombre(c.id) nombre into r from public.conta_crm_chat c where c.id = new.chat_id and c.archivado_at is null;
      if not found or r.tipo = 'directo' then return null; end if;
      v_user := new.user_id; v_clase := 'chat'; v_objeto := 'chat'; v_id := new.chat_id; v_url := '/conta/crm/chat?chat=' || new.chat_id;
      v_txt := 'en el chat «' || coalesce(r.nombre, 'de grupo') || '»'; v_mail := v_txt;
    when 'conta_crm_canal_cola_persona' then
      select c.nombre into r from public.conta_crm_canal_cola c where c.id = new.cola_id;
      v_user := new.user_id; v_clase := 'cola'; v_id := new.cola_id; v_url := '/conta/crm'; v_orden := 2;
      v_txt := 'en la cola «' || coalesce(r.nombre, 'de la bandeja') || '»'; v_mail := v_txt;
    when 'conta_crm_canal_cola' then
      if new.encargado is null or (tg_op = 'UPDATE' and new.encargado is not distinct from old.encargado) then return null; end if;
      v_user := new.encargado; v_clase := 'cola'; v_id := new.id; v_url := '/conta/crm';
      v_txt := 'de encargado de la cola «' || new.nombre || '»'; v_mail := v_txt;
    when 'conta_despacho_empresa' then
      if new.responsable_id is null or (tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id) then return null; end if;
      select coalesce(nullif(c.trade_name, ''), c.legal_name) nombre into r from public.company c where c.id = new.company_id;
      if r.nombre is null then select p.name nombre into r from public.party p where p.id = new.party_id and p.account_id = new.account_id; end if;
      v_user := new.responsable_id; v_clase := 'empresa'; v_id := new.id; v_url := '/conta';
      v_txt := 'de responsable de la empresa «' || coalesce(r.nombre, new.codigo, 'sin nombre') || '»'; v_mail := 'de responsable de una empresa del despacho';
    when 'conta_cyn_notificacion' then
      if new.responsable_id is null or new.contestada_at is not null or (tg_op = 'UPDATE' and new.responsable_id is not distinct from old.responsable_id) then return null; end if;
      v_user := new.responsable_id; v_clase := 'notificacion'; v_id := new.id; v_url := '/conta/despacho/certificados';
      v_txt := 'de responsable de la notificación de ' || new.organismo || ' «' || new.asunto || '»'; v_mail := 'de responsable de una notificación de ' || new.organismo;
    when 'conta_cobro_aprobador' then
      select coalesce(nullif(c.trade_name, ''), c.legal_name) nombre into r from public.company c where c.id = new.company_id;
      v_user := new.user_id; v_clase := 'aprobacion'; v_id := new.company_id; v_url := '/conta/ventas/clientes-y-cuotas/cuotas-del-mes';
      v_txt := 'para aprobar las cuotas de «' || coalesce(r.nombre, 'la empresa') || '»'; v_mail := v_txt;
    else return null;
    end case;
    if v_user is not distinct from v_yo or not public._conta_crm_usuario_activo(new.account_id, v_user) then return null; end if;
    insert into public.conta_crm_alta_pendiente (account_id, user_id, por, clase, orden, objeto, objeto_id, registro_id, url, texto, texto_correo)
    values (new.account_id, v_user, v_yo, v_clase, v_orden, v_objeto, v_id, v_reg, coalesce(v_url, '/conta/crm/tareas?tarea=' || v_id), v_txt, v_mail);
  exception when others then
    raise log 'AVI1 · no se ha podido apuntar el alta en %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;

-- ── 3 · Avisar, una vez por persona, al cerrar la transacción ────────────────────────────────────────────────────
create or replace function public._conta_crm_alta_avisar() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; f record; v_filas public.conta_crm_alta_pendiente[]; v_quien text; v_txt text; v_n int; v_nuevas int; v_sup uuid; v_correo boolean := false; v_lista text; v_nombre text;
begin
  begin
    -- Lo mismo dicho dos veces (el paso y la ayuda en su tarea) es un alta: se queda la que más dice.
    with quitadas as (delete from public.conta_crm_alta_pendiente where tx = txid_current() returning *),
         unicas as (select distinct on (q.account_id, q.user_id, q.clase, q.objeto_id) q.* from quitadas q order by q.account_id, q.user_id, q.clase, q.objeto_id, q.orden, q.id)
    select array_agg(row(u.*)::public.conta_crm_alta_pendiente order by u.id) into v_filas from unicas u;
    if v_filas is null then return null; end if;

    for g in select x.account_id, x.user_id, x.por, count(*)::int n from unnest(v_filas) x group by 1, 2, 3 loop
      v_quien := public._conta_crm_persona_nombre(g.account_id, g.por);
      v_sup := public._conta_crm_suplente_de(g.account_id, g.user_id);
      -- a) La app (y con ella el móvil): lo que nadie ha avisado ya en esta misma transacción.
      select count(*) into v_nuevas from unnest(v_filas) x where x.account_id = g.account_id and x.user_id = g.user_id and x.por is not distinct from g.por
         and not exists (select 1 from public.conta_crm_aviso a where a.account_id = x.account_id and a.user_id = x.user_id and a.creado_at = now() and a.objeto_id = x.objeto_id);
      for f in
        select x.objeto, x.objeto_id, x.registro_id, x.url, v_quien || ' te ha puesto ' || x.texto texto from unnest(v_filas) x
         where v_nuevas between 1 and 3 and x.account_id = g.account_id and x.user_id = g.user_id and x.por is not distinct from g.por
           and not exists (select 1 from public.conta_crm_aviso a where a.account_id = x.account_id and a.user_id = x.user_id and a.creado_at = now() and a.objeto_id = x.objeto_id)
        union all
        select null, null, null, '/conta/crm/hoy', v_quien || ' te ha puesto en ' || v_nuevas || ' sitios: ' || string_agg(c.txt, ', ' order by c.n desc, c.txt)
          from (select count(*) n, count(*) || ' ' || case x.clase when 'tarea' then 'tareas' when 'ficha' then 'fichas' when 'cliente' then 'clientes' when 'conversacion' then 'conversaciones'
                         when 'chat' then 'chats' when 'cola' then 'colas' when 'empresa' then 'empresas' when 'notificacion' then 'notificaciones' else 'aprobaciones' end txt
                  from unnest(v_filas) x where x.account_id = g.account_id and x.user_id = g.user_id and x.por is not distinct from g.por
                   and not exists (select 1 from public.conta_crm_aviso a where a.account_id = x.account_id and a.user_id = x.user_id and a.creado_at = now() and a.objeto_id = x.objeto_id)
                 group by x.clase) c
         where v_nuevas > 3 having count(*) > 0
      loop
        insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id, url)
        values (g.account_id, g.user_id, f.registro_id, left(f.texto, 1000), f.objeto, f.objeto_id, f.url);
        if v_sup is not null and v_sup is distinct from g.por then
          insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id, url)
          values (g.account_id, v_sup, f.registro_id, left('Cubres a ' || public._conta_crm_persona_nombre(g.account_id, g.user_id) || ': ' || f.texto, 1000), f.objeto, f.objeto_id, f.url);
        end if;
      end loop;
      -- b) El correo: solo si la ha incluido una persona.
      if g.por is not null then
        select string_agg('• Te ha puesto ' || y.texto_correo || case when g.n <= 3 then ': https://app.sumied.com' || y.url else '' end, E'\n' order by y.id), max(y.texto_correo)
          into v_lista, v_txt
          from (select x.* from unnest(v_filas) x where x.account_id = g.account_id and x.user_id = g.user_id and x.por is not distinct from g.por order by x.id limit 40) y;
        v_nombre := public._conta_crm_persona_nombre(g.account_id, g.user_id);
        if public._conta_crm_correo_poner(g.account_id, g.user_id, 'alta',
             'Sumied · ' || v_quien || ' te ha puesto ' || case when g.n = 1 then v_txt else 'en ' || g.n || ' sitios' end,
             'Hola, ' || v_nombre || E'.\n\n' || v_quien || E' te ha incluido en Sumied:\n' || v_lista || case when g.n > 40 then E'\n• Y ' || (g.n - 40) || ' más' else '' end
               || E'\n\nLo tienes en Sumied, en la campana. Este correo es interno; puedes apagarlo en CRM › Tareas › Avisos.',
             'alta-' || g.user_id || '-' || g.account_id || '-' || txid_current()) then
          v_correo := true;
        end if;
      end if;
    end loop;
    if v_correo then perform public._conta_crm_correo_despertar(); end if;
  exception when others then
    raise log 'AVI1 · no se ha podido avisar de un alta: %', sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists conta_crm_alta_pendiente_avisar on public.conta_crm_alta_pendiente;
create constraint trigger conta_crm_alta_pendiente_avisar after insert on public.conta_crm_alta_pendiente
  deferrable initially deferred for each row execute function public._conta_crm_alta_avisar();

-- ── 4 · Los doce sitios ──────────────────────────────────────────────────────────────────────────────────────────
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_tarea for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea_persona;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_tarea_persona for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea_punto;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_tarea_punto for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_registro;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_registro for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_cliente_responsable;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_cliente_responsable for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_conversacion;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_canal_conversacion for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_chat_miembro;
create trigger conta_crm_z_alta after insert on public.conta_crm_chat_miembro for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_cola_persona;
create trigger conta_crm_z_alta after insert on public.conta_crm_canal_cola_persona for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_cola;
create trigger conta_crm_z_alta after insert or update on public.conta_crm_canal_cola for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_despacho_empresa;
create trigger conta_crm_z_alta after insert or update on public.conta_despacho_empresa for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_cyn_notificacion;
create trigger conta_crm_z_alta after insert or update on public.conta_cyn_notificacion for each row execute function public._conta_crm_alta_apuntar();
drop trigger if exists conta_crm_z_alta on public.conta_cobro_aprobador;
create trigger conta_crm_z_alta after insert on public.conta_cobro_aprobador for each row execute function public._conta_crm_alta_apuntar();

-- ── 5 · Lo que cambia: el móvil abre lo que dice el aviso; el correo conoce «alta» ───────────────────────────────
create or replace function public._conta_crm_aviso_al_movil() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_titulo text; v_url text;
begin
  begin
    v_titulo := case new.objeto when 'chat' then 'Chat' when 'tarea' then 'Tarea' when 'conversacion' then 'Bandeja'
                                when 'registro' then 'Ficha' else 'CRM' end;
    v_url := coalesce(new.url, case new.objeto when 'chat' then '/conta/crm/chat?chat=' || new.objeto_id
                             when 'tarea' then '/conta/crm/tareas?tarea=' || new.objeto_id
                             when 'conversacion' then '/conta/crm?conversacion=' || new.objeto_id
                             when 'registro' then '/conta/crm?ficha=' || new.objeto_id
                             else '/conta/crm' end);
    perform public._conta_crm_push_encolar(new.account_id, new.user_id, 'Sumied · ' || v_titulo, new.texto, v_url, new.id);
  exception when others then
    raise log 'CRM22 · el aviso % no ha podido salir al móvil: %', new.id, sqlerrm;
  end;
  return null;
end $$;

create or replace function public._conta_crm_correo_poner(p_cuenta uuid, p_user uuid, p_tipo text, p_asunto text, p_texto text, p_clave text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_a record; v_p record; v_n int;
begin
  if p_user is null then return false; end if;
  select coalesce(a.resumen_activo, true) resumen_activo, coalesce(a.vencida_inmediata, true) vencida_inmediata, coalesce(a.alta_inmediata, true) alta_inmediata
    into v_a from (select 1) x left join public.conta_crm_correo_ajuste a on a.account_id = p_cuenta;
  select coalesce(bool_and(coalesce(r.resumen, true)), true) resumen, coalesce(bool_and(coalesce(r.vencida, true)), true) vencida, coalesce(bool_and(coalesce(r.alta, true)), true) alta
    into v_p from (select 1) x left join public.conta_crm_correo_pref r on r.user_id = p_user and r.account_id = p_cuenta;
  if p_tipo = 'resumen' and not (v_a.resumen_activo and v_p.resumen) then return false; end if;
  if p_tipo = 'vencida' and not (v_a.vencida_inmediata and v_p.vencida) then return false; end if;
  if p_tipo = 'alta' and not (v_a.alta_inmediata and v_p.alta) then return false; end if;
  if not public.cuenta_puede_salir(p_cuenta) then return false; end if;
  if not exists (select 1 from public.user_profiles up join auth.users u on u.id = up.user_id
                  where up.user_id = p_user and up.account_id = p_cuenta and up.active and up.suspended_at is null and nullif(btrim(u.email::text), '') is not null) then
    return false;
  end if;
  insert into public.conta_crm_correo_cola (account_id, user_id, tipo, asunto, texto, clave)
  values (p_cuenta, p_user, p_tipo, left(p_asunto, 200), p_texto, p_clave) on conflict (clave) do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

create or replace function public.conta_crm_correo_ajuste_leer(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.conta_crm_correo_ajuste; p public.conta_crm_correo_pref;
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  select * into a from public.conta_crm_correo_ajuste where account_id = p_cuenta;
  select * into p from public.conta_crm_correo_pref where account_id = p_cuenta and user_id = auth.uid();
  return jsonb_build_object('es_admin', public.current_user_is_admin_of(p_cuenta),
    'resumen_activo', coalesce(a.resumen_activo, true), 'hora', coalesce(a.hora, 8), 'solo_laborables', coalesce(a.solo_laborables, true),
    'dias_adelante', coalesce(a.dias_adelante, 2), 'vencida_inmediata', coalesce(a.vencida_inmediata, true), 'alta_inmediata', coalesce(a.alta_inmediata, true),
    'mi_resumen', coalesce(p.resumen, true), 'mi_vencida', coalesce(p.vencida, true), 'mi_alta', coalesce(p.alta, true));
end $$;

-- Una pantalla de antes no manda alta_inmediata: se queda lo que hubiera.
create or replace function public.conta_crm_correo_ajuste_guardar(p_cuenta uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_h int := coalesce((p_datos ->> 'hora')::int, 8); v_d int := coalesce((p_datos ->> 'dias_adelante')::int, 2);
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  if not public.current_user_is_admin_of(p_cuenta) then raise exception 'Solo un administrador cambia los avisos del despacho.' using errcode = '42501'; end if;
  if v_h not between 0 and 23 then raise exception 'La hora va de 0 a 23.' using errcode = '22023'; end if;
  if v_d not between 0 and 14 then raise exception 'Los días de adelanto van de 0 a 14.' using errcode = '22023'; end if;
  insert into public.conta_crm_correo_ajuste as t (account_id, resumen_activo, hora, solo_laborables, dias_adelante, vencida_inmediata, alta_inmediata, cambiado_at, cambiado_por)
  values (p_cuenta, coalesce((p_datos ->> 'resumen_activo')::boolean, true), v_h, coalesce((p_datos ->> 'solo_laborables')::boolean, true), v_d,
          coalesce((p_datos ->> 'vencida_inmediata')::boolean, true), coalesce((p_datos ->> 'alta_inmediata')::boolean, true), now(), auth.uid())
  on conflict (account_id) do update set resumen_activo = excluded.resumen_activo, hora = excluded.hora, solo_laborables = excluded.solo_laborables,
    dias_adelante = excluded.dias_adelante, vencida_inmediata = excluded.vencida_inmediata,
    alta_inmediata = coalesce((p_datos ->> 'alta_inmediata')::boolean, t.alta_inmediata), cambiado_at = now(), cambiado_por = auth.uid();
  return public.conta_crm_correo_ajuste_leer(p_cuenta);
end $$;

-- Mi preferencia de «alta» (aparte: añadir un parámetro a conta_crm_correo_pref_guardar sería otra función, regla 2).
create or replace function public.conta_crm_correo_alta_guardar(p_cuenta uuid, p_alta boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Esa cuenta no es tuya.' using errcode = '42501'; end if;
  insert into public.conta_crm_correo_pref (user_id, account_id, alta) values (auth.uid(), p_cuenta, coalesce(p_alta, true))
  on conflict (user_id, account_id) do update set alta = excluded.alta;
  return public.conta_crm_correo_ajuste_leer(p_cuenta);
end $$;

revoke all on function public._conta_crm_alta_apuntar(), public._conta_crm_alta_avisar(), public._conta_crm_aviso_al_movil() from public, anon, authenticated;
revoke all on function public._conta_crm_correo_poner(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.conta_crm_correo_ajuste_leer(uuid), public.conta_crm_correo_ajuste_guardar(uuid, jsonb), public.conta_crm_correo_alta_guardar(uuid, boolean) from public, anon;
grant execute on function public.conta_crm_correo_ajuste_leer(uuid), public.conta_crm_correo_ajuste_guardar(uuid, jsonb), public.conta_crm_correo_alta_guardar(uuid, boolean) to authenticated;
