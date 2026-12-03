-- supabase/vuelta-atras/20261209T0600_a17c_revision_54_serie_3.down.sql
--
-- Vuelta atrás de la 0600 (A17c): la revisión de la serie 3 del 54 que la 0600 sustituyó, otra vez viva, EXACTAMENTE como
-- estaba. Si ya hay otra revisión viva de la serie 3 del 54, o el visto bueno de la serie 3 de noviembre se dio después, PARA
-- diciendo qué. Sin la empresa de QBO, no hace nada.

do $vuelta$
declare
  v_e   constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_por constant text := 'Ya no hay factura: su línea está en la 2026/3/123 (tanda A17c)';
  v_mes constant date := date '2026-11-01';
  v_n int; v_at timestamptz;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  select count(*), min(sustituido_at) into v_n, v_at from public.conta_factura_revision
   where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_por = v_por;
  if v_n = 0 then raise notice 'A17c · 0600 vuelta atrás: no hay revisión sustituida por la 0600; nada que hacer.'; return; end if;
  if v_n > 1 then raise exception 'A17c · 0600 vuelta atrás: % revisiones con la marca de la 0600: PARA.', v_n; end if;
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_at is null) then
    raise exception 'A17c · 0600 vuelta atrás: la serie 3 del 54 ya tiene otra revisión viva: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_visto_bueno where company_id = v_e and mes = v_mes and serie = '3' and at > v_at) then
    raise exception 'A17c · 0600 vuelta atrás: QBO ya dio el visto bueno de la serie 3 después de la 0600: PARA.';
  end if;
  update public.conta_factura_revision set sustituido_at = null, sustituido_por = null, sustituido_por_id = null
   where company_id = v_e and mes = v_mes and serie = '3' and cliente = 54 and sustituido_por = v_por;
  raise notice 'A17c · 0600 vuelta atrás: la revisión de la serie 3 del 54, otra vez viva.';
end $vuelta$;
