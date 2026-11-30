-- supabase/migrations/20261130T0702_r23h_guardar_clientes_sin_pisar.sql
-- cambia: public.conta_crm_guardar_clientes · prueba: supabase/staging/sql/20261130_r23h_datos_clientes_prueba.sql
--
-- R23h · La lectura de cada noche de Bitrix24 deja de pisar el nombre (party.name) y el NIF (party.tax_id) de las fichas
-- que ya existen (Julio, 30/11: la ficha de cliente de Sumied es la única dueña de sus datos fiscales; aprobado).
-- conta_crm_guardar_clientes, con la MISMA firma (respaldada antes con _respaldar_funcion), cambia solo en eso:
--   · antes, cada vez que cambiaba la ficha de Bitrix24, copiaba encima el nombre y el NIF (y quitaba el NIF si el CRM lo
--     daba por no válido);
--   · ahora, a una ficha que ya existe solo le pone el NIF si no tiene ninguno. Si Bitrix24 trae un nombre fiscal o un NIF
--     cambiado y la ficha dice otra cosa, sale como aviso de choque en «Pendiente de revisar» (tipo bitrix_cambiado,
--     el de la pestaña, con origen «lectura»; _conta_crm_choques_apuntar, la 0701), que se cierra solo cuando se corrige
--     la ficha (_conta_crm_choques_cerrar, aquí y al guardar desde «Datos de los clientes») o con «Ya lo he revisado».
--   · Una ficha nueva, como antes (la 0551).
-- Lo demás, byte a byte como la 0551 (en producción desde el real del #884: el md5 del cuerpo es
-- 4b4551d5208a3bd8b74e9d4b2e80092a, el mismo en producción y en la 0551, medido el 30/11). Necesita la 0701 delante. No cambia ninguna
-- fila al aplicarse. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T0702_r23h_guardar_clientes_sin_pisar.down.sql

select public._respaldar_funcion('public.conta_crm_guardar_clientes(uuid,text,jsonb)', '20261130T0702_r23h_guardar_clientes_sin_pisar');

create or replace function public.conta_crm_guardar_clientes(p_account uuid, p_crm text, p_clientes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb; f jsonb; v_p jsonb; v_claves text[]; v_ids text[]; v_clave_p text; v_tipo_p text; v_id_p text; v_partes uuid[]; v_party uuid; v_huella text; v_antes text;
        v_nif text; v_nif_crm text; v_motivo text; v_otro uuid; v_ext jsonb; v_juntados int := 0; v_nuevos int := 0; v_cambiados int := 0; v_iguales int := 0;
        v_errores jsonb := '[]'::jsonb; v_otras jsonb; v_nueva_fiscal boolean; v_nombre_fiscal jsonb; v_porque text; v_emisor uuid; v_es_bitrix boolean := p_crm = 'bitrix24'; v_ficha_antes jsonb;
begin
  if not exists (select 1 from public.accounts where id = p_account) then raise exception 'La cuenta no existe.' using errcode = 'P0002'; end if;
  if coalesce(p_crm, '') !~ '^[a-z0-9_]+$' then raise exception 'Falta el CRM.' using errcode = '22023'; end if;
  for c in select * from jsonb_array_elements(coalesce(p_clientes, '[]'::jsonb)) loop
    v_p := c->'principal';
    -- La clave de cada ficha: su tipo y su id externo.
    v_claves := array(select coalesce(nullif(x->>'tipoFicha', ''), 'empresa') || ':' || coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId')
                        from jsonb_array_elements(coalesce(c->'fichas', '[]'::jsonb)) x where coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId', '') <> '');
    v_ids := array(select coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId') from jsonb_array_elements(coalesce(c->'fichas', '[]'::jsonb)) x
                    where coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId', '') <> '');
    v_tipo_p := coalesce(nullif(v_p->>'tipoFicha', ''), 'empresa');
    v_id_p := coalesce(nullif(v_p->>'idExterno', ''), v_p->>'bitrixId');
    v_clave_p := v_tipo_p || ':' || v_id_p;
    if coalesce(v_id_p, '') = '' or cardinality(v_claves) = 0 then continue; end if;
    begin
      v_huella := md5(c::text);
      v_motivo := nullif(c->>'motivo', '');
      v_nif := nullif(public.party_nif(nullif(c->>'nif', '')), '');
      v_nif_crm := nullif(public.party_nif(nullif(v_p->>'nif', '')), '');
      v_ext := case when jsonb_typeof(c->'idExtranjero') = 'object' then c->'idExtranjero' end;
      v_emisor := (select id from public.company where id::text = coalesce(v_p->>'emisorSegunCrm', v_p->>'emisorSegunBitrix') and account_id = p_account);
      -- El cliente: el de sus fichas (si ya estaban) o, si no, el de su NIF.
      select coalesce(array_agg(distinct x.party_id), '{}') into v_partes from (
        select party_id from public.conta_gestoria_ficha where account_id = p_account and crm = p_crm and de_empresa = '' and (tipo_ficha || ':' || id_externo) = any(v_claves)
        union select party_id from public.conta_gestoria_cliente where account_id = p_account and crm = p_crm and (tipo_ficha || ':' || id_externo) = any(v_claves)) x;
      if cardinality(v_partes) > 1 then
        -- G01b (07/11) · Sin la unión aplicada, no se junta nada.
        if c->>'clave' not like 'nif:%' then
          raise exception 'sus % fichas de % ya son % clientes distintos en Sumied', cardinality(v_claves), public._conta_crm_nombre(p_crm), cardinality(v_partes) using errcode = 'P0001';
        end if;
        -- Con ella, los clientes ya creados por separado se juntan en uno: el que ya tenía la ficha principal; si no, el que
        -- más tiene colgado de la gestoría (líneas, mandatos, GoCardless); si no, el más antiguo. Los otros, retirados.
        select x into v_party from unnest(v_partes) x
         order by (exists (select 1 from public.conta_gestoria_cliente g where g.party_id = x and g.crm = p_crm and (g.tipo_ficha || ':' || g.id_externo) = v_clave_p))::int desc,
                  ((select count(*) from public.conta_linea l where l.party_id = x) + (select count(*) from public.conta_mandato m where m.party_id = x)
                   + (select count(*) from public.conta_gc_cliente k where k.party_id = x)) desc,
                  (select p.created_at from public.party p where p.id = x), x
         limit 1;
        foreach v_otro in array v_partes loop
          if v_otro <> v_party then
            perform public._conta_gestoria_juntar(p_account, v_party, v_otro,
              'el mismo NIF en ' || public._conta_crm_nombre(p_crm) || ' (fichas ' || array_to_string(v_ids, ', ') || ')');
            v_juntados := v_juntados + 1;
          end if;
        end loop;
        v_partes := array[v_party];
      end if;
      v_party := v_partes[1];
      -- Por su NIF, solo con la unión aplicada (clave «nif:…»): sin aplicar no se une nada, ni a escondidas.
      if v_party is null and v_nif is not null and c->>'clave' like 'nif:%' then
        select id into v_party from public.party where account_id = p_account and tax_id = v_nif;
        if exists (select 1 from public.conta_gestoria_cliente g where g.party_id = v_party and g.id_externo is not null
                    and (g.crm <> p_crm or (g.tipo_ficha || ':' || g.id_externo) <> all(v_claves))) then
          raise exception 'su NIF ya es de otro cliente de Sumied, con otra ficha de %', public._conta_crm_nombre(p_crm) using errcode = 'P0001';
        end if;
      end if;
      select g.huella, g.ficha into v_antes, v_ficha_antes from public.conta_gestoria_cliente g where g.party_id = v_party;
      if v_party is null then
        insert into public.party (account_id, name, tax_id, source, created_by_name)
        values (p_account, coalesce(nullif(trim(v_p->>'nombre'), ''),
                  case when v_tipo_p = 'contacto' then 'Contacto ' else 'Empresa ' end || v_id_p || ' de ' || public._conta_crm_nombre(p_crm)), v_nif, 'crm', public._conta_crm_nombre(p_crm))
        returning id into v_party;
        v_nuevos := v_nuevos + 1;
      elsif v_antes is distinct from v_huella then
        -- R23h (Julio, 30/11) · La ficha de Sumied es la dueña: a una que ya existe, la lectura ya no le pisa el nombre
        -- (party.name) ni el NIF (party.tax_id). Solo pone el NIF si la ficha no tiene ninguno. Si Bitrix24 trae un nombre
        -- fiscal o un NIF cambiado y la ficha dice otra cosa, sale un aviso de choque (se cierra solo al corregir la ficha).
        update public.party set tax_id = coalesce(tax_id, v_nif), updated_at = now()
         where id = v_party and account_id = p_account and tax_id is null and v_nif is not null;
        perform public._conta_crm_choques_apuntar(p_account, v_party, p_crm, v_tipo_p, v_id_p, v_ficha_antes, v_p);
        perform public._conta_crm_choques_cerrar(v_party);
        v_cambiados := v_cambiados + 1;
      else
        v_iguales := v_iguales + 1;
        perform public._conta_crm_choques_cerrar(v_party);
        update public.conta_gestoria_cliente set leido_at = now() where party_id = v_party;
        update public.conta_gestoria_ficha set leido_at = now()
         where account_id = p_account and crm = p_crm and de_empresa = '' and (tipo_ficha || ':' || id_externo) = any(v_claves);
        continue;
      end if;
      -- G01c · Un identificador fiscal extranjero (el RIF de Venezuela): su tipo y su país. Lo demás, como estaba.
      -- R23f · El nombre fiscal, sin el administrador (entre paréntesis) ni «SOLO LABORAL»: eso va a la nota interna.
      v_nombre_fiscal := public.conta_nombre_fiscal_partir(v_p->>'nombre');
      insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, tax_id_type, country_code, notes)
      values (v_party, p_account, v_nombre_fiscal->>'nombre', nullif(v_p->>'calle', ''), nullif(v_p->>'cp', ''), nullif(v_p->>'poblacion', ''), nullif(v_p->>'provincia', ''),
              v_ext->>'tipo', coalesce(v_ext->>'pais', 'ES'), v_nombre_fiscal->>'nota')
      -- R23f (Julio, 30/11) · La ficha de Sumied es la dueña de sus datos fiscales: a una que ya existe, la lectura del CRM
      -- no le pisa ni el nombre fiscal ni la dirección. Solo la ficha nueva los toma del CRM (la dirección, abajo).
      on conflict (party_id) do update set
        tax_id_type = case when v_ext is not null then excluded.tax_id_type else customer_fiscal.tax_id_type end,
        country_code = case when v_ext is not null then excluded.country_code else customer_fiscal.country_code end,
        updated_at = now()
      returning (xmax = 0) into v_nueva_fiscal;
      if v_nueva_fiscal then perform public._conta_cliente_direccion(v_party, v_p); end if;
      -- Las otras fichas del cliente, para la ficha («Lo que dice tu CRM»).
      select coalesce(jsonb_agg(jsonb_build_object('idExterno', coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId'), 'tipoFicha', coalesce(nullif(x->>'tipoFicha', ''), 'empresa'),
               'nombre', x->>'nombre', 'situacion', x->'situacion', 'situacionTexto', x->'situacionTexto')), '[]'::jsonb)
        into v_otras from jsonb_array_elements(c->'fichas') x
       where coalesce(nullif(x->>'tipoFicha', ''), 'empresa') || ':' || coalesce(nullif(x->>'idExterno', ''), x->>'bitrixId') <> v_clave_p;
      -- bitrix_id, solo mientras dura el cambio y en las empresas de Bitrix24 (lo que lee lo publicado).
      insert into public.conta_gestoria_cliente (party_id, account_id, crm, tipo_ficha, id_externo, bitrix_id, situacion, servicios, forma_pago_crm, forma_pago_bitrix,
                                                 emisor_segun_crm, emisor_segun_bitrix, ficha, huella, leido_at)
      values (v_party, p_account, p_crm, v_tipo_p, v_id_p, case when v_es_bitrix and v_tipo_p = 'empresa' then v_id_p end, nullif(c->>'situacion', ''),
              coalesce(array(select jsonb_array_elements_text(coalesce(v_p->'servicios', '[]'::jsonb))), '{}'), nullif(v_p->>'formaPago', ''), nullif(v_p->>'formaPago', ''),
              v_emisor, v_emisor, v_p || jsonb_build_object('otrasFichas', v_otras, 'motivo', v_motivo), v_huella, now())
      on conflict (party_id) do update set crm = excluded.crm, tipo_ficha = excluded.tipo_ficha, id_externo = excluded.id_externo, bitrix_id = excluded.bitrix_id,
        situacion = excluded.situacion, servicios = excluded.servicios, forma_pago_crm = excluded.forma_pago_crm, forma_pago_bitrix = excluded.forma_pago_bitrix,
        emisor_segun_crm = excluded.emisor_segun_crm, emisor_segun_bitrix = excluded.emisor_segun_bitrix, ficha = excluded.ficha, huella = excluded.huella, leido_at = now();
      for f in select * from jsonb_array_elements(c->'fichas') loop
        insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, de_empresa, bitrix_id, party_id, situacion, ficha, huella, leido_at)
        values (p_account, p_crm, coalesce(nullif(f->>'tipoFicha', ''), 'empresa'), coalesce(nullif(f->>'idExterno', ''), f->>'bitrixId'), '',
                case when v_es_bitrix and coalesce(nullif(f->>'tipoFicha', ''), 'empresa') = 'empresa' then coalesce(nullif(f->>'idExterno', ''), f->>'bitrixId') end,
                v_party, nullif(f->>'situacion', ''), f, md5(f::text), now())
        on conflict (account_id, crm, tipo_ficha, id_externo, de_empresa) do update set party_id = excluded.party_id, situacion = excluded.situacion,
          ficha = excluded.ficha, huella = excluded.huella, leido_at = now();
      end loop;
      -- Una ficha que ya no es de este cliente deja de colgar de él (la recoge el suyo). Sus personas de contacto, no: las guarda guardar_personas.
      delete from public.conta_gestoria_ficha
       where account_id = p_account and party_id = v_party and crm = p_crm and de_empresa = '' and (tipo_ficha || ':' || id_externo) <> all(v_claves);
    exception when others then
      v_porque := case when sqlstate = '23505' and sqlerrm like '%ux_party_nif%' then 'su NIF ya es de otro cliente de Sumied'
                       when sqlstate = '23505' then 'choca con otro cliente de Sumied (' || sqlerrm || ')'
                       else sqlerrm end;
      v_errores := v_errores || jsonb_build_array(jsonb_build_object('idsExternos', to_jsonb(v_ids), 'bitrixIds', to_jsonb(v_ids), 'tipoFicha', v_tipo_p, 'principal', v_clave_p,
        'nombre', v_p->>'nombre', 'emisor', coalesce(v_p->>'emisorSegunCrm', v_p->>'emisorSegunBitrix'), 'codigo', sqlstate, 'porque', v_porque));
    end;
  end loop;
  return jsonb_build_object('nuevos', v_nuevos, 'cambiados', v_cambiados, 'iguales', v_iguales, 'juntados', v_juntados, 'errores', v_errores);
end $$;
comment on function public.conta_crm_guardar_clientes(uuid, text, jsonb) is
  'G01c · R23f (el nombre fiscal y la dirección solo en la ficha nueva, cada parte en su campo; a la que existe no los pisa) · R23h (a la que existe tampoco le pisa party.name ni party.tax_id: si Bitrix24 trae otro, aviso de choque) · Guarda los clientes leídos de un CRM (cada uno con sus fichas: empresas y contactos), con la unión por NIF si está aplicada y el identificador fiscal extranjero. Solo el servidor.';
revoke all on function public.conta_crm_guardar_clientes(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_guardar_clientes(uuid, text, jsonb) to service_role;
