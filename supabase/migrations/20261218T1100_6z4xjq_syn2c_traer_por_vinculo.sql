-- supabase/migrations/20261218T1100_6z4xjq_syn2c_traer_por_vinculo.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261218_syn2c_traer_por_vinculo_prueba.sql
--
-- SYN2c · UNA RECIBIDA QUE SALIÓ DE SUMIED SE RECONOCE AL TRAERLA DE ERP10 POR SU VÍNCULO (18/12).
-- ERP10 admite 20 letras en el n.º de factura (Swagger: NumeroFactura maxLength 20; con 21 y 26 contesta 400, run 50271061083), y
-- las de Glovo traen 26 (ES2026-B000000000064711874). Desde este cambio, Sumied manda a ERP10 las 20 últimas
-- (erp10RecibidaApi.ts, numeroFacturaErp10: B000000000064711874) y la factura sigue en Sumied con su número entero.
-- Al traer de ERP10, conta_estimacion_traer_erp10 reconocía la que ya está en Sumied por su n.º de factura, su total y su N.I.F.:
-- con el n.º corto no la encontraría y daría de alta OTRA recibida igual (el gasto, dos veces). Ahora, si no la encuentra así,
-- la busca por el vínculo de SYN1 (conta_erp10_vinculo: la clave de ERP10 ejercicio + actividad + Numero de la que salió de
-- Sumied), que es justo lo que une un documento con su copia en ERP10. Lo demás, igual: si ya estaba en los libros, «ya_guardada».
--
-- CAMBIA en caliente, misma firma, por sustitución de un texto medido (cuerpo de partida = producción 18/12, md5
-- eaab5ede16022307a698ac602e68cf03, el ancla sale una vez), con respaldo. Se puede pasar dos veces. Ninguna fila. Nada en el
-- camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1100_6z4xjq_syn2c_traer_por_vinculo.down.sql

do $syn2c$
declare
  v_firma constant text := 'public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)';
  v_def text; v_n int;
  v_ancla constant text := '       order by i.created_at limit 1;' || chr(10) || chr(10) || '      if v_ya is not null then';
  v_nuevo constant text :=
    '       order by i.created_at limit 1;' || chr(10) ||
    '      -- SYN2c · La que salió de Sumied por la API: su vínculo con esta clave de ERP10 (ejercicio + actividad + Numero), aunque' || chr(10) ||
    '      -- ERP10 la guarde con otro n.º de factura (pasa de 20 letras: lleva las 20 últimas).' || chr(10) ||
    '      if v_ya is null then' || chr(10) ||
    '        select v.doc_id into v_ya from public.conta_erp10_vinculo v' || chr(10) ||
    '          join public.supplier_invoice i on i.id = v.doc_id and i.account_id = v_account and i.company_id = p_company' || chr(10) ||
    '                                          and i.status not in (''anulada'', ''descartada'') and i.discarded_at is null' || chr(10) ||
    '         where v.company_id = p_company and v.account_id = v_account and v.modo = ''estimacion'' and v.clase = ''recibida''' || chr(10) ||
    '           and v.doc_tabla = ''supplier_invoice'' and v.estado = ''vinculado''' || chr(10) ||
    '           and v.ejercicio = (r->>''ejercicio'')::int and v.actividad = (r->>''actividad'')::int and v.numero = (r->>''numero'')::int' || chr(10) ||
    '         limit 1;' || chr(10) ||
    '      end if;' || chr(10) || chr(10) ||
    '      if v_ya is not null then';
begin
  v_def := pg_get_functiondef(to_regprocedure(v_firma));
  if strpos(v_def, 'SYN2c') > 0 then return; end if;   -- ya pasó
  v_n := (length(v_def) - length(replace(v_def, v_ancla, ''))) / length(v_ancla);
  if v_n <> 1 then
    raise exception 'SYN2c: conta_estimacion_traer_erp10 no es la medida (el ancla sale % veces, y era 1): no se toca.', v_n;
  end if;
  perform public._respaldar_funcion(v_firma, '20261218T1100_6z4xjq_syn2c_traer_por_vinculo');
  execute replace(v_def, v_ancla, v_nuevo);
end $syn2c$;

do $$ begin
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'SYN2c') = 0 then
    raise exception 'SYN2c: conta_estimacion_traer_erp10 no ha quedado cambiada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_estimacion_traer_erp10') <> 1 then
    raise exception 'SYN2c: hay una sobrecarga de conta_estimacion_traer_erp10.';
  end if;
end $$;
