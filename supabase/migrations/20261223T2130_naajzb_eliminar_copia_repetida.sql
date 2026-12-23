-- supabase/migrations/20261223T2130_naajzb_eliminar_copia_repetida.sql
--
-- Una empresa importada dos veces: se elimina la copia que sobra (Julio, 23/12: «y elimina lo que
-- sobre, que quede limpio de cadáveres»; él mismo lo intentó dos veces desde la pantalla y se
-- cortó, antes de la 20261223T2000). Aquí solo van sus identificadores (T11), sin nombres:
--
--   · la copia: 64cf9874-…, en la cuenta f4e8032d-…, inactiva, traída el 23/12 a las 07:00Z;
--   · la buena: bd73d3ae-…, en la cuenta a175c0b8-…, con lo mismo y además lo hecho en Sumied.
--
-- Por el mismo camino que la pantalla «Eliminar empresa»: conta_empresa_eliminar, con todas sus
-- guardas y su registro en conta_empresa_eliminada, en nombre del administrador que lo ha pedido
-- (su id, no su nombre), solo en esta transacción (el patrón de la 20261117T1015).
--
-- Guardas (si una falla, para y no deja nada):
--   · la copia tiene exactamente lo medido (6.222 asientos y 14.203 apuntes), sigue inactiva, es de
--     su cuenta y conta_empresa_eliminar no ve ningún motivo para no eliminarla;
--   · la buena tiene el mismo NIF y, traídos de ERP10, los mismos asientos que la copia;
--   · después: la copia, sin una fila; la buena y la otra importada de esa cuenta (dc93ec05-…, que
--     NO se toca), con las mismas filas que antes, tabla a tabla.
--
-- SIN VUELTA ATRÁS, a propósito: lo borrado está entero en la empresa buena y en el archivo de ERP10.
-- No crea ni cambia ningún objeto. Sin la copia (staging, o si ya se eliminó), no hace nada.

do $$
declare
  v_copia constant uuid := '64cf9874-e138-4a78-bf58-a5c8ee492896';
  v_buena constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_otra  constant uuid := 'dc93ec05-b688-4859-91d7-5e0197ed97b6';
  v_cuenta constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_actor constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_c public.company; v_filas jsonb; v_buena_antes jsonb; v_otra_antes jsonb; v_claims text; v_activa text; r jsonb;
begin
  select * into v_c from public.company where id = v_copia;
  if v_c.id is null then
    raise notice 'Copia repetida: no está; no hay nada que eliminar.';
    return;
  end if;
  v_filas := public._conta_empresa_filas(v_copia);
  if v_c.account_id <> v_cuenta or coalesce(v_c.is_active, true)
     or (v_filas ->> 'journal_entry')::int is distinct from 6222 or (v_filas ->> 'journal_line')::int is distinct from 14203 then
    raise exception 'Copia repetida: no está como se midió (%). No se elimina nada.', v_filas;
  end if;
  if not exists (select 1 from public.company b where b.id = v_buena and b.account_id <> v_cuenta and b.tax_id = v_c.tax_id)
     or (select count(*) from public.journal_entry where company_id = v_buena and external_program = 'diez') <> 6222 then
    raise exception 'Copia repetida: la empresa buena no tiene lo mismo que la copia. No se elimina nada.';
  end if;
  v_buena_antes := public._conta_empresa_filas(v_buena);
  v_otra_antes := public._conta_empresa_filas(v_otra);

  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_actor, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_actor::text || ':' || v_cuenta::text, true);
  r := public.conta_empresa_eliminar(v_copia, v_c.legal_name);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);

  if public._conta_empresa_filas(v_copia) <> '{}'::jsonb then raise exception 'Copia repetida: quedan filas de la copia.'; end if;
  if public._conta_empresa_filas(v_buena) is distinct from v_buena_antes then raise exception 'Copia repetida: la empresa buena ha cambiado.'; end if;
  if public._conta_empresa_filas(v_otra) is distinct from v_otra_antes then raise exception 'Copia repetida: la otra importada ha cambiado.'; end if;
  raise notice 'Copia repetida: eliminada, % filas.', r ->> 'total';
end $$;
