-- supabase/migrations/20261229T1630_d5szpu_alt12_centimos_de_erp10.sql
-- cambia: conta_alta_sociedad_comprobar, conta_traer_cargar, _conta_traer_seguir, _conta_traer_lo_nuevo, conta_erp10_cambio_igualar, conta_motivos_para_validar, journal_entry_inalterable · prueba: supabase/staging/sql/20261229_d5szpu_alt12_centimos_de_erp10_prueba.sql
--
-- ALT12 · UN ASIENTO QUE EN ERP10 NO CUADRA POR CÉNTIMOS ENTRA TAL CUAL, CON SU MARCA, TAMBIÉN EN EL ALTA DE UNA SOCIEDAD Y EN LO NUEVO DE CADA DÍA.
--   · Es la misma regla de la 20261222T0700 («Importar empresa», Julio 22/12): lo que ERP10 tiene descuadrado por redondeo no se corrige allí; Sumied es su espejo.
--     Hasta 0,10 € por asiento entra sin tocar ningún importe, con la marca «descuadre-de-diez» en sus motivos (debe, haber y diferencia). Más de 0,10 € para, como hasta ahora.
--   · Cuatro sociedades con actividad en 2026 no entran por esto: 1 asiento, 1 asiento, 83 y 140, casi todos de 0,01 €.
--   · Solo lo traído de ERP10 (source_type «migrated») y solo con la marca, que la pone _conta_traer_marcar_descuadre mientras el asiento es un borrador recién traído. Un asiento hecho en
--     Sumied sigue exigiendo el céntimo. El cierre del mes ya respeta esa marca (conta_cierre_bloque_asientos, 20261222T0700).
--   · Un asiento no pasa a «traído» ni deja de serlo desde la API: hasta ahora podía, y con la marca puesta a mano se saltaría el céntimo (journal_entry_inalterable).
--   · Al igualar un asiento cambiado en ERP10, el de siempre se queda con la marca del recién traído, o sin ella si allí ya cuadra.
--   · Las siete funciones llevan su respaldo y solo cambian en su trozo. Esta migración no toca ninguna fila.
-- Vuelta atrás: supabase/vuelta-atras/20261229T1630_d5szpu_alt12_centimos_de_erp10.down.sql
set local lock_timeout = '10s';

/* La marca de un asiento recién traído que en ERP10 no cuadra por céntimos. Si cuadra, no hace nada; si es más de 0,10 €, tampoco: entonces no se podrá validar. */
create or replace function public._conta_traer_marcar_descuadre(p_asiento uuid) returns void language sql security definer set search_path = public as $$
  update public.journal_entry e
     set reasons = coalesce(e.reasons, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('decision', 'descuadre-de-diez',
           'porque', format('Viene descuadrado de ERP10 por %s € (debe %s, haber %s); se trae tal cual', s.debe - s.haber, s.debe, s.haber),
           'debe', s.debe, 'haber', s.haber, 'diferencia', s.debe - s.haber))
    from (select coalesce(sum(l.debit), 0) debe, coalesce(sum(l.credit), 0) haber from public.journal_line l where l.entry_id = p_asiento) s
   where e.id = p_asiento and e.source_type = 'migrated' and e.status = 'borrador' and s.debe <> s.haber and abs(s.debe - s.haber) <= 0.10
     and not coalesce(e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb
$$;
revoke all on function public._conta_traer_marcar_descuadre(uuid) from public, anon, authenticated;
grant execute on function public._conta_traer_marcar_descuadre(uuid) to service_role;

do $$
declare r record; v_def text;
begin
  for r in select * from (values
    -- El alta de una sociedad: la comprobación de lo leído.
    ('public.conta_alta_sociedad_comprobar(uuid,uuid)',
     $a$when (c->>'descuadrados')::int > 0 then 'descuadrada'$a$,
     $b$when (c->>'descuadre_mayor')::numeric > 10 then 'descuadrada'$b$),   -- ALT12: en céntimos
    -- La carga: solo lo que viene de ERP10.
    ('public.conta_traer_cargar(uuid,text,jsonb,text)',
     $a$    if v_debe <> v_haber or (v_n < 2 and v_debe <> 0) then$a$,
     $b$    if (v_debe <> v_haber and not (v_prog = 'erp10' and v_n >= 2 and abs(v_debe - v_haber) <= 10)) or (v_n < 2 and v_debe <> 0) then   -- ALT12: hasta 10 céntimos, tal cual$b$),
    ('public._conta_traer_seguir(uuid,timestamp with time zone)',
     $a$      update public.conta_traer_trozo q set entrada = (v_r->>'id')::uuid where q.carga = p_carga and q.orden = tz.orden;$a$,
     $b$      perform public._conta_traer_marcar_descuadre((v_r->>'id')::uuid);   -- ALT12
      update public.conta_traer_trozo q set entrada = (v_r->>'id')::uuid where q.carga = p_carga and q.orden = tz.orden;$b$),
    -- Lo nuevo de cada día.
    ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)',
     $a$    if v_debe <> v_haber or v_n < 2 then$a$,
     $b$    if abs(v_debe - v_haber) > 10 or v_n < 2 then   -- ALT12: hasta 10 céntimos, tal cual$b$),
    ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)',
     $a$    v_ids := v_ids || jsonb_build_object((a->>'clave') || '|' || (a->>'fecha'), v_r->>'id');$a$,
     $b$    perform public._conta_traer_marcar_descuadre((v_r->>'id')::uuid);   -- ALT12
    v_ids := v_ids || jsonb_build_object((a->>'clave') || '|' || (a->>'fecha'), v_r->>'id');$b$),
    -- El asiento cambiado en ERP10: la marca, la del recién traído.
    ('public.conta_erp10_cambio_igualar(uuid,text,jsonb,text)',
     $a$concept = v_n.concept, party_id = v_n.party_id, document_ref = v_n.document_ref, document_date = v_n.document_date where id = v_e.id;$a$,
     $b$concept = v_n.concept, party_id = v_n.party_id, document_ref = v_n.document_ref, document_date = v_n.document_date,
               reasons = (select coalesce(jsonb_agg(x), '[]'::jsonb) from (   -- ALT12
                            select x from jsonb_array_elements(coalesce(v_e.reasons, '[]'::jsonb)) x where x->>'decision' is distinct from 'descuadre-de-diez'
                            union all select x from jsonb_array_elements(coalesce(v_n.reasons, '[]'::jsonb)) x where x->>'decision' = 'descuadre-de-diez') q)
         where id = v_e.id;$b$),
    -- Traído o hecho aquí, lo es para siempre: desde la API no se cambia (este disparador corre como quien escribe).
    ('public.journal_entry_inalterable()',
     $a$  new.updated_at := now();
$a$,
     $b$  new.updated_at := now();
  if new.source_type is distinct from old.source_type and 'migrated' in (old.source_type, new.source_type) and current_user in ('authenticated', 'anon') then   -- ALT12
    raise exception 'Un asiento es traído de otro programa o hecho en Sumied desde que entra: eso no se cambia.' using errcode = '42501';
  end if;
$b$),
    -- La regla de validar: al céntimo, salvo lo traído con su marca.
    ('public.conta_motivos_para_validar(uuid)',
     $a$  if v_debe <> v_haber then$a$,
     $b$  if v_debe <> v_haber and not (v_e.source_type = 'migrated' and abs(v_debe - v_haber) <= 0.10   -- ALT12
                                  and coalesce(v_e.reasons, '[]'::jsonb) @> '[{"decision": "descuadre-de-diez"}]'::jsonb) then$b$)) t(firma, antes, despues)
  loop
    perform public._respaldar_funcion(r.firma, '20261229T1630');
    v_def := pg_get_functiondef(r.firma::regprocedure);
    continue when position(r.despues in v_def) > 0;   -- ya puesta
    if (length(v_def) - length(replace(v_def, r.antes, ''))) <> length(r.antes) then raise exception 'ALT12: % no es como se midió.', r.firma; end if;
    execute replace(v_def, r.antes, r.despues);
  end loop;
end $$;
