-- supabase/migrations/20261217T1900_crmp4_correo_copias.sql
--
-- CRM P4 · CC y CCO al contestar un correo desde la bandeja, y «Responder a todos» (estudio de la bandeja frente a
-- Gmail). Hoy el destinatario es siempre el contacto de la conversación y no se puede poner a nadie en copia.
--
--   conta_crm_canal_mensaje.cc / .cco: las copias (en minúsculas, sin repetir) de un correo que sale. La función de
--     Gmail (conta-crm-correo-gmail) las pone en las cabeceras Cc y Bcc al enviarlo.
--   conta_crm_mandar_correo_copias(ficha, texto, cc, cco): como conta_crm_mandar_mensaje por correo, pero con copias.
--     Lo deja en la cola y le pone las copias EN LA MISMA TRANSACCIÓN (el aviso al envío, por pg_net, sale al
--     confirmar): nunca sale sin ellas. Comprueba cada dirección, quita el destinatario y lo repetido (lo que está en
--     CC no va también en CCO) y como mucho 20 en cada una. Las comprobaciones de la ficha y la cuenta son las de
--     _conta_crm_mandar_correo.
--
-- Solo AÑADE: dos columnas que admiten nulos y una función nueva. No cambia conta_crm_mandar_mensaje ni la cola
-- (conta_crm_canal_correo_por_enviar). Nada en el camino del pedido. Sin permisos nuevos de Google.

alter table public.conta_crm_canal_mensaje add column if not exists cc text[];
alter table public.conta_crm_canal_mensaje add column if not exists cco text[];
comment on column public.conta_crm_canal_mensaje.cc is 'CRM P4 · Las direcciones en copia (Cc) de un correo que sale, en minúsculas. Null: ninguna.';
comment on column public.conta_crm_canal_mensaje.cco is 'CRM P4 · Las direcciones en copia oculta (Bcc) de un correo que sale, en minúsculas. Null: ninguna.';

-- Una lista de direcciones, limpia: en minúsculas, sin huecos ni repetidas, cada una con forma de correo.
create or replace function public._conta_crm_correos_limpios(p text[], p_que text) returns text[]
language plpgsql immutable set search_path = public as $$
declare v text[] := '{}'; x text;
begin
  foreach x in array coalesce(p, '{}'::text[]) loop
    x := lower(btrim(x));
    continue when x = '';
    if x !~ '^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]+$' then
      raise exception 'En %, «%» no es una dirección de correo.', p_que, x using errcode = '22023';
    end if;
    if not x = any (v) then v := v || x; end if;
  end loop;
  if cardinality(v) > 20 then raise exception 'En % caben como mucho 20 direcciones.', p_que using errcode = '22023'; end if;
  return v;
end $$;
revoke all on function public._conta_crm_correos_limpios(text[], text) from public, anon;

create or replace function public.conta_crm_mandar_correo_copias(p_registro uuid, p_texto text, p_cc text[], p_cco text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_cc text[] := public._conta_crm_correos_limpios(p_cc, 'CC'); v_cco text[] := public._conta_crm_correos_limpios(p_cco, 'CCO');
        v_id uuid; v_para text;
begin
  v_id := public._conta_crm_mandar_correo(p_registro, null, p_texto);
  select lower(c.contacto) into v_para
    from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion c on c.id = m.conversacion_id and c.account_id = m.account_id
   where m.id = v_id;
  v_cc := array(select x from unnest(v_cc) x where x is distinct from v_para);
  v_cco := array(select x from unnest(v_cco) x where x is distinct from v_para and not x = any (v_cc));
  update public.conta_crm_canal_mensaje
     set cc = nullif(v_cc, '{}'::text[]), cco = nullif(v_cco, '{}'::text[])
   where id = v_id;
  return v_id;
end $$;
comment on function public.conta_crm_mandar_correo_copias(uuid, text, text[], text[]) is
  'CRM P4 · Contestar por correo a una ficha con CC y CCO: lo deja en la cola con sus copias (en la misma transacción) y contesta con el id del mensaje.';
revoke all on function public.conta_crm_mandar_correo_copias(uuid, text, text[], text[]) from public, anon;
grant execute on function public.conta_crm_mandar_correo_copias(uuid, text, text[], text[]) to authenticated, service_role;
