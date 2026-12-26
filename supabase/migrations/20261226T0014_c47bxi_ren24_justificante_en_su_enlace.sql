-- supabase/migrations/20261226T0014_c47bxi_ren24_justificante_en_su_enlace.sql
--
-- REN24 · Cuando la renta se ha presentado desde Sumied, el cliente abre su mismo enlace y ve que está presentada, con su justificante. Con su clave, como siempre.
-- Solo cambia conta_renta_enlace_entrar, y solo para las que tienen un envío presentado. No cambia ninguna fila ni avisa a nadie.
-- cambia: public.conta_renta_enlace_entrar(text,text) · prueba: supabase/staging/sql/20261226_ren24_lista_para_presentar_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T0014_c47bxi_ren24_justificante_en_su_enlace.down.sql

select public._respaldar_funcion('public.conta_renta_enlace_entrar(text,text)', '20261226T0014_c47bxi_ren24_justificante_en_su_enlace');

create or replace function public.conta_renta_enlace_entrar(p_token text, p_clave text default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  e public.conta_renta_enlace; d public.conta_renta_declaracion; v_clave text; v_marca jsonb; v_cierre text; v_nombre text; v_envio jsonb;
begin
  select * into e from public.conta_renta_enlace where token = p_token for update;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select jsonb_build_object('despacho', coalesce(nullif(btrim(c.trade_name), ''), nullif(btrim(c.legal_name), ''), a.name), 'color', a.despacho_color_principal) into v_marca
    from public.accounts a left join public.company c on c.id = a.despacho_empresa_id and c.account_id = a.id where a.id = e.account_id;
  if e.anulado_at is not null or e.caduca_at <= now() then return v_marca || jsonb_build_object('estado', 'caducado'); end if;
  if e.bloqueado_at is not null then return v_marca || jsonb_build_object('estado', 'bloqueado'); end if;
  select * into d from public.conta_renta_declaracion where id = e.declaracion_id;
  select s.cierre into v_cierre from public.conta_crm_registro r join public.conta_crm_paso s on s.id = r.paso_id where r.id = d.crm_registro_id;
  -- REN24 · Presentada desde Sumied: entra igual, con su clave, y ve su justificante. El resto sigue cerrado.
  select jsonb_build_object('estado', 'presentada', 'ejercicio', d.ejercicio, 'resultado_cents', x.resultado_cents, 'csv', x.csv, 'presentada_at', d.presentada_at, 'ruta', x.ruta_pdf) into v_envio
    from public.conta_renta_envio x where x.declaracion_id = d.id and x.estado = 'presentada' and d.estado = 'presentada';
  if v_envio is null and (d.estado in ('presentada', 'rectificada') or v_cierre is not null) then return v_marca || jsonb_build_object('estado', 'cerrado'); end if;
  if nullif(btrim(p_clave), '') is null then return v_marca || jsonb_build_object('estado', 'pide_clave'); end if;
  select public._conta_renta_clave(p.tax_id), nullif(btrim(p.name), '') into v_clave, v_nombre from public.party p where p.id = d.titular_party_id and p.account_id = d.account_id;
  if v_clave is null or v_clave is distinct from upper(regexp_replace(p_clave, '[^0-9A-Za-z]', '', 'g')) then
    update public.conta_renta_enlace set fallos = fallos + 1, bloqueado_at = case when fallos + 1 >= 5 then now() end where id = e.id returning * into e;
    return v_marca || jsonb_build_object('estado', case when e.bloqueado_at is null then 'clave_mal' else 'bloqueado' end, 'quedan', greatest(5 - e.fallos, 0));
  end if;
  update public.conta_renta_enlace set fallos = 0, abierto_at = coalesce(abierto_at, now()) where id = e.id and (fallos > 0 or abierto_at is null);
  if v_envio is not null then return v_marca || v_envio || jsonb_build_object('nombre', v_nombre); end if;
  return v_marca || jsonb_build_object('estado', 'dentro', 'enlace', e.id, 'nombre', v_nombre, 'ejercicio', d.ejercicio, 'caduca_at', e.caduca_at)
    || coalesce((select jsonb_build_object('respuestas', q.borrador, 'enviado_at', q.enviado_at) from public.conta_renta_respuesta q where q.declaracion_id = d.id), jsonb_build_object('respuestas', '{}'::jsonb, 'enviado_at', null))
    || jsonb_build_object('papeles', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'pregunta', p.pregunta, 'nombre', p.nombre, 'bytes', p.bytes, 'visto', p.visto_at is not null) order by p.creado_at, p.id), '[]'::jsonb)
         from public.conta_renta_papel p where p.declaracion_id = d.id and p.subido_at is not null and p.quitado_at is null));
end $$;
