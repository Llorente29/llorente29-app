-- supabase/migrations/20261225T0300_yg4p2r_rev3_tickets_a_cegid.sql
-- cambia: public.conta_erp10_traida_libros_cuenta · prueba: supabase/staging/sql/20261225_yg4p2r_rev3_tickets_a_cegid_prueba.sql
-- cambia: public.conta_erp10_recibidas_pendientes(integer) · prueba: supabase/staging/sql/20261225_yg4p2r_rev3_tickets_a_cegid_prueba.sql
-- cambia: public._conta_erp10_gastos_sin_entrar(interval) · prueba: supabase/staging/sql/20261225_yg4p2r_rev3_tickets_a_cegid_prueba.sql
--
-- REV3 (Julio, 24/12/2026, «Sí, prueba») · Los tickets, a Cegid, con una llave que nace APAGADA.
-- La recibida cuyo I.V.A. no se deduce (REV2) va en Cegid con la base en su grupo y el I.V.A. en el 19. Probado ese día en la empresa de pruebas (99999, run
-- 51622017227): la conexión lo admite y lo devuelve igual. Falta saber si el 303 de Cegid deduce lo que va al 19, y lo que sube no se puede corregir por la conexión.
-- Por eso esta tanda lo deja preparado y no sube ninguno: public.conta_erp10_traida_libros_cuenta.iva_gasto_sube_en está vacío. Con una fecha, suben desde ella con
-- los mismos frenos que las demás (SUB1). La función que escribe mira la misma llave (erp10RecibidasLeer.ts).
-- Nada en el camino del pedido; nada va a clientes ni a Cegid.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0300_yg4p2r_rev3_tickets_a_cegid.down.sql

alter table public.conta_erp10_traida_libros_cuenta add column if not exists iva_gasto_sube_en timestamptz;
comment on column public.conta_erp10_traida_libros_cuenta.iva_gasto_sube_en is 'REV3 · Desde cuándo suben a Cegid las recibidas cuyo I.V.A. va al gasto (la base en su grupo y el I.V.A. en el 19). Vacío: no suben.';

-- ── La llave: desde cuándo suben, o nulo si no suben. ──
create or replace function public._conta_iva_gasto_sube_en(p_account uuid) returns timestamptz language sql stable security definer set search_path = public as $$
  select t.iva_gasto_sube_en from public.conta_erp10_traida_libros_cuenta t where t.account_id = p_account and t.iva_gasto_sube_en <= now()
$$;
comment on function public._conta_iva_gasto_sube_en(uuid) is 'REV3 · Desde cuándo suben a Cegid las recibidas cuyo I.V.A. va al gasto; nulo: no suben.';
revoke all on function public._conta_iva_gasto_sube_en(uuid) from public, anon, authenticated;
grant execute on function public._conta_iva_gasto_sube_en(uuid) to service_role;

-- ── Los trozos que cambian en lo que ya hay, con su respaldo. ──
do $$
declare x record; v_def text; v_n int;
begin
  for x in select * from (values
      ('public.conta_erp10_recibidas_pendientes(integer)',
       'no sale sola: mandada como las demás, ERP10 lo deduciría.',
       'sale con él en ese grupo, y solo con la llave encendida (REV3).'),
      ('public.conta_erp10_recibidas_pendientes(integer)',
       'or public._conta_iva_al_gasto(si.id) is null)',
       'or public._conta_iva_al_gasto(si.id) is null or public._conta_iva_gasto_sube_en(si.account_id) is not null /* REV3 */)'),
      -- Uno a medias (pudo entrar en Cegid) no se manda apuntar a mano: entraría dos veces.
      ('public._conta_erp10_gastos_sin_entrar(interval)',
       'when public._conta_iva_al_gasto(f.id) is not null /* REV2 */ then',
       'when public._conta_iva_al_gasto(f.id) is not null /* REV2 */ and public._conta_iva_gasto_sube_en(f.account_id) is null and coalesce(q.estado, '''') not in (''enviando'', ''fallo'') /* REV3 */ then'),
      -- Recién encendida, un día para subir lo atrasado (como SUB1).
      ('public._conta_erp10_gastos_sin_entrar(interval)',
       E'and public._conta_iva_al_gasto(f.id) is null /* SUB1: un ticket, una vez */\n',
       E'and public._conta_iva_al_gasto(f.id) is null /* SUB1: un ticket, una vez */\n'
       || E'           or (not f.cerrado and not f.anterior and f.recibidas_solas and coalesce(public._conta_iva_gasto_sube_en(f.account_id) < now() - interval ''22 hours'', false) /* REV3: el que sube, como las demás */)\n')) t(firma, viejo, nuevo) loop
    v_def := pg_get_functiondef(x.firma::regprocedure);
    if strpos(v_def, x.nuevo) > 0 then continue; end if;   -- ya pasó
    v_n := (length(v_def) - length(replace(v_def, x.viejo, ''))) / length(x.viejo);
    if v_n <> 1 then raise exception 'REV3: % no es la medida (el trozo sale % veces): no se toca.', x.firma, v_n; end if;
    if strpos(v_def, 'REV3') = 0 then perform public._respaldar_funcion(x.firma, '20261225T0300_yg4p2r_rev3_tickets_a_cegid'); end if;
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
end $$;
