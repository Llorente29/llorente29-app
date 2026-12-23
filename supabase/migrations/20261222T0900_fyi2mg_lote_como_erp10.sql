-- supabase/migrations/20261222T0900_fyi2mg_lote_como_erp10.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
-- cambia: public._conta_alt8_corregir_recibida · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
-- cambia: public.conta_erp10_cuadre_reservar · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
-- cambia: public.conta_factura_desde_lectura · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
-- cambia: public.conta_recibida_guardar · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
-- cambia: public.conta_recibida_modificar_entera · prueba: supabase/staging/sql/20261222_fyi2mg_lote_como_erp10_prueba.sql
--
-- LOTE22 · LO QUE FALLÓ EN EL ALTA EN BLOQUE DE LA NOCHE DEL 22/12 (REGLA 1: Sumied, como ERP10). Medido en producción y en ERP10 el 22/12:
--   1. FACTURA REPETIDA EN ERP10 (713, 735, 847 y 17: «No se han podido traer las recibidas», 23505). ERP10 tiene dos veces la misma recibida
--      (mismo proveedor, n.º, total, fecha y empresa, con otra clave). ALT8d la marcaba «No es repetida» solo si cambiaba la fecha o la
--      empresa: con la misma fecha, el disparador «Repetida» la rechazaba y tumbaba el lote de 80 y todo lo que venía detrás. Ahora también
--      se marca si la otra la creó Sumied de OTRA clave de ERP10: ERP10 lleva dos y Sumied, las dos.
--   2. RETENCIÓN DEL 1 % (530: 20 recibidas sin su retención). No había tipo de serie del 1 % (actividades en módulos, art. 95.6 del
--      Reglamento del IRPF; 190, clave H subclave 04), solo uno propio de OTRA empresa y vigente desde octubre de 2026. Se añade el de serie;
--      cada empresa mira los suyos, los de la cuenta y los de serie, y a igual % manda el más suyo; y al volver a traer, a la que se quedó
--      sin retención (y nadie ha mirado) se le pone.
--   3. GRUPO DE GASTOS 30 (392: dos bienes de inversión que no entraban). Hasta el 28, ERP10 numera igual en todas las empresas; desde el 29,
--      cada una pone los suyos: en la 1, el 29 es BIEN DE INVERSIÓN; en 22, 388, 392, 17, 530 y 196, el 29 es SUPLIDOS y el 30, BIEN DE
--      INVERSIÓN (medido en /api/grupogastos). Sumied guarda el código de ERP10 tal cual: se añade el 30 y el 29 dice lo que puede ser.
--      Ninguno de los dos va al 130 (como antes el 29).
--   4. CUADRE «NO SE PUDO» (921 y 32): los tres intentos de la noche iban seguidos, dentro del mismo rato malo de ERP10. Ahora, tras un «no se
--      pudo», esa empresa espera 25 minutos y las que aún no se han intentado van antes.
--
-- CAMBIA en caliente seis funciones, misma firma (regla 2), por sustitución de texto medido (cada trozo, una vez exacta; si no, para) y con
-- respaldo. AÑADE una función interna y dos filas de catálogo (withholding_rate de serie 'estimacion_objetiva'; grupo de gastos 30) y cambia la descripción del 29.
-- Ninguna factura se mueve aquí: se corrige al volver a traer. Nada en el camino del pedido. Se puede pasar dos veces (marca «LOTE22»).
-- Vuelta atrás: supabase/vuelta-atras/20261222T0900_fyi2mg_lote_como_erp10.down.sql

-- 1 · El tipo de retención del 1 % de serie (sin «modulos» en su código: «Asignación de cuentas» busca así la cuenta de la empresa que ya
--     tiene el suyo, y con dos se quedaría con la de serie) ───────────────────────────────────────────────────────────────────────────────────────
insert into public.withholding_rate (is_system, code, name, example, rate, model_190_key, model_190_subkey, filed_in, valid_from, valid_to, pgc_hint, legal_ref, verified_at, source_key, sort_order)
select true, 'estimacion_objetiva', 'Actividades en módulos', 'Transportista, albañil, pintor… que tributa por módulos', 1, 'H', '04', '111', '2007-04-01', null, '4751',
       'RD 439/2007, art. 95.6; Orden EHA/3127/2009 (modelo 190), clave H, subclave 04', '2026-12-22', 'rd-439-2007', 25
where not exists (select 1 from public.withholding_rate where is_system and code = 'estimacion_objetiva');

-- 2 · El grupo de gastos 30 y lo que es el 29 ─────────────────────────────────────────────────────────────────────────────────────
insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130, no_computa, recargo)
values ('gastos', '30', 'BIEN DE INVERSIÓN', 'Compras de bienes de inversión', null, false, false)
on conflict (tipo, codigo) do nothing;
update public.conta_grupo_estimacion set descripcion = 'SUPLIDOS O BIEN DE INVERSIÓN (según la empresa en ERP10)'
 where tipo = 'gastos' and codigo = '29' and descripcion = 'BIEN DE INVERSIÓN';

-- 2b · Qué tipos de retención valen para una empresa en una fecha: los suyos, los de la cuenta y los de serie, nunca los de otra empresa; y a
--      igual % y modelo, el más suyo (empresa, cuenta, serie), para que un tipo de serie nuevo no estorbe al que ya se usaba.
create or replace function public._conta_retencion_vale(w public.withholding_rate, p_account uuid, p_company uuid, p_fecha date) returns boolean
 language sql stable set search_path to 'public' as $$
  select (w.is_system or (w.account_id = p_account and (w.company_id is null or w.company_id = p_company)))
     and (w.valid_from is null or w.valid_from <= p_fecha) and (w.valid_to is null or w.valid_to >= p_fecha)
     and not exists (select 1 from public.withholding_rate o
                      where not o.is_system and o.account_id = p_account and (o.company_id is null or o.company_id = p_company) and o.id <> w.id
                        and o.rate = w.rate and o.filed_in is not distinct from w.filed_in
                        and (o.valid_from is null or o.valid_from <= p_fecha) and (o.valid_to is null or o.valid_to >= p_fecha)
                        and (w.is_system or (w.company_id is null and o.company_id is not null)));
$$;
revoke all on function public._conta_retencion_vale(public.withholding_rate, uuid, uuid, date) from public, anon, authenticated;
comment on function public._conta_retencion_vale(public.withholding_rate, uuid, uuid, date) is 'LOTE22 · ¿Vale este tipo de retención para esta empresa en esta fecha? Los suyos, los de la cuenta y los de serie; a igual % y modelo, el más suyo.';

-- 3 · Las funciones ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.lote22_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'LOTE22: no está %.', p_firma; end if;
  if strpos(v_def, 'LOTE22') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> 1 then raise exception 'LOTE22: % no es la medida («%» sale % veces, y era 1): no se toca.', p_firma, p_cambios[i][1], v_n; end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261222T0900_fyi2mg_lote_como_erp10');
  execute v_def;
end $$;

-- 3a · Traer de ERP10: la repetida de ERP10 entra, y la retención mira los tipos de su empresa.
select pg_temp.lote22_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['                  and (o.invoice_date is distinct from v_fecha or o.company_id <> p_company))' || chr(10),
        '                  -- LOTE22 · o la misma fecha, si la otra la creó Sumied de OTRA clave de ERP10: ERP10 lleva las dos.' || chr(10) ||
        '                  and (o.invoice_date is distinct from v_fecha or o.company_id <> p_company' || chr(10) ||
        '                       or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = ''recibida''' || chr(10) ||
        '                                    and k.documento_id = o.id and k.como = ''nueva'')))' || chr(10)],
  array['         where (w.is_system or w.account_id = v_account) and w.code <> ''capital'' and w.rate > 0' || chr(10),
        '         where public._conta_retencion_vale(w, v_account, p_company, v_fecha) and w.code <> ''capital'' and w.rate > 0  -- LOTE22' || chr(10)]
]);

-- 3b · Al volver a traer: la retención que se perdió por no tener tipo, también con cuota (no solo la de 0 €). La de cuota, solo si sigue
--      con el aviso que dejó la traída: si una persona la miró y la dejó sin retención, no se toca. Sus líneas (las que tenga AHORA, también si
--      alguien cambió el reparto) se escriben otra vez, porque llevan la retención en proporción.
select pg_temp.lote22_cambiar('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', array[
  array['  -- La retención con su % y sin cuota: su tipo y 0 € (si hay un solo tipo de ese %).' || chr(10),
$t$  -- La retención con su %: su tipo y su cuota, si hay un solo tipo de ese %. LOTE22: antes, solo la de 0 €; la que tenía cuota y no
  -- encontró tipo al traerla se quedaba sin retención para siempre. Con cuota, solo si sigue el aviso que dejó la traída.
$t$],
  array[' and coalesce(v_pct, 0) <> 0 and v_cret = 0 then' || chr(10),
$t$ and coalesce(v_pct, 0) <> 0
     and (v_cret = 0 or (si.needs_review and si.notes ~ ' Trae una retención de [0-9.]+ € que no tiene tipo en Sumied: mírala\.$')) then
$t$],
  array['(w.is_system or w.account_id = p_account)', 'public._conta_retencion_vale(w, p_account, p_company, si.invoice_date)'],
  array['      update public.supplier_invoice set withholding_rate_id = v_ret_ids[1], withholding_amount = 0 where id = v_doc;' || chr(10),
$t$      update public.supplier_invoice set withholding_rate_id = v_ret_ids[1], withholding_amount = v_cret where id = v_doc;
      if v_cret <> 0 then
        -- Ya no hay nada que mirar: se quita el aviso que dejó la traída (y solo ese).
        update public.supplier_invoice set needs_review = false,
               notes = regexp_replace(notes, ' Trae una retención de [0-9.]+ € que no tiene tipo en Sumied: mírala\.$', '') where id = v_doc;
        perform public._conta_estimacion_lineas_escribir(g.id, null, x.lineas)
           from public.conta_estimacion_grupo g
           cross join lateral (select jsonb_agg(jsonb_build_object('grupo', l.grupo, 'concepto', l.concepto, 'base', l.base, 'iva', l.iva, 'recargo', l.recargo) order by l.posicion) lineas
                                 from public.conta_estimacion_linea l where l.grupo_id = g.id) x
         where g.account_id = p_account and g.company_id = p_company and g.documento = 'recibida' and g.documento_id = v_doc and x.lineas is not null;
      end if;
$t$]
]);

-- 3b2 · Las que buscan la retención por su %: leer un PDF y guardar o modificar una recibida. Con el tipo de serie nuevo, la empresa que ya
--       tenía el suyo del 1 % encontraría dos y no sabría elegir; y las demás de la cuenta ya no cogen el de esa empresa.
select pg_temp.lote22_cambiar('public.conta_factura_desde_lectura(uuid,uuid)', array[
  array['     where (r.is_system or r.account_id = v_in.account_id) and r.code',
        '     where public._conta_retencion_vale(r, v_in.account_id, v_in.company_id, v_ret_fecha) and r.code  -- LOTE22' || chr(10) || '          ']]);
select pg_temp.lote22_cambiar('public.conta_recibida_guardar(uuid,jsonb,text)', array[
  array['         where w.rate = v_tipo and (w.is_system or w.account_id = v_f.account_id)' || chr(10),
        '         where w.rate = v_tipo and public._conta_retencion_vale(w, v_f.account_id, v_f.company_id, coalesce(v_n.invoice_date, current_date))  -- LOTE22' || chr(10)]]);
select pg_temp.lote22_cambiar('public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text)', array[
  array['         where w.rate = v_tipo and (w.is_system or w.account_id = v.account_id)' || chr(10),
        '         where w.rate = v_tipo and public._conta_retencion_vale(w, v.account_id, v.company_id, n.invoice_date)  -- LOTE22' || chr(10)]]);

-- 3c · El cuadre de la noche: tras un «no se pudo», 25 minutos de espera; y antes, las que no se han intentado.
select pg_temp.lote22_cambiar('public.conta_erp10_cuadre_reservar(date,uuid)', array[
  array['     where r.company_id is null or r.desde < now() - interval ''10 minutes''' || chr(10) || '     order by p.company_id' || chr(10),
        '     where (r.company_id is null or r.desde < now() - interval ''10 minutes'')' || chr(10) ||
        '       -- LOTE22 · ERP10 falla a ratos: los tres intentos seguidos caían en el mismo rato malo (921 y 32, 22/12).' || chr(10) ||
        '       and not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = p.company_id and c.origen = ''noche'' and c.noche = v_noche' || chr(10) ||
        '                          and c.estado = ''no_se_pudo'' and c.terminado_en > now() - interval ''25 minutes'')' || chr(10) ||
        '     order by p.intentos, p.company_id' || chr(10)]
]);

do $$
declare f text;
begin
  foreach f in array array['public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', 'public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', 'public.conta_erp10_cuadre_reservar(date,uuid)',
                           'public.conta_factura_desde_lectura(uuid,uuid)', 'public.conta_recibida_guardar(uuid,jsonb,text)', 'public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text)'] loop
    if strpos(pg_get_functiondef(f::regprocedure), 'LOTE22') = 0 then raise exception 'LOTE22: % no ha quedado cambiada.', f; end if;
  end loop;
  if (select count(*) from public.withholding_rate where is_system and code = 'estimacion_objetiva' and rate = 1 and filed_in = '111') <> 1 then
    raise exception 'LOTE22: tiene que quedar un tipo de serie del 1 %%.';
  end if;
  if not exists (select 1 from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = '30') then raise exception 'LOTE22: falta el grupo de gastos 30.'; end if;
end $$;
