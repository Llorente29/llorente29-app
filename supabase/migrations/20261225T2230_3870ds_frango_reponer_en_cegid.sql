-- supabase/migrations/20261225T2230_3870ds_frango_reponer_en_cegid.sql
--
-- cambia: public.conta_erp10_cola(integer) · prueba: supabase/staging/sql/20261225_3870ds_reponer_en_cegid_prueba.sql
-- cambia: public.conta_erp10_por_salir(uuid,date) · prueba: supabase/staging/sql/20261225_3870ds_reponer_en_cegid_prueba.sql
--
-- REPONER EN CEGID LO QUE ALLÍ SE BORRÓ POR ERROR. Julio, 25/12 21:42: «Sí, reponlos desde Sumied».
--
-- De dónde sale: al quitar de Cegid (1557, Frango) los asientos de la otra gestoría, se borraron también 24 de julio que no eran de la lista: serie 3,
-- 2008 a 2031, del 01/07 al 09/07, 13.629,76 €, todos de CaixaBank y sin IVA. En Sumied siguen, iguales, porque se trajeron de Cegid el 23/12. Pero por eso
-- mismo no vuelven solos: la salida no manda nunca lo que vino de Cegid, que ya está allí.
--
-- Qué hace:
--   1 · conta_erp10_reponer: los asientos traídos de Cegid que allí ya no están y hay que volver a meter, con quién lo pidió y por qué. Solo el servidor.
--   2 · conta_erp10_cola y conta_erp10_por_salir: además de lo de siempre, sale lo que esté en esa tabla. Nada más cambia: con la tabla vacía dan lo mismo.
--       Los demás frenos siguen: una sola vez, y si ese día hay en Cegid uno igual, se queda en duda y no se manda.
--   3 · Los 24 de Frango, en la tabla. PARA, sin tocar nada, si no son los 24 medidos el 25/12.
-- En Sumied no cambia ningún asiento, ni su número, ni su casado con el banco. En Cegid entran con su fecha, sus cuentas y su importe, y número nuevo (serie 1).
--
-- Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T2230_3870ds_frango_reponer_en_cegid.down.sql (lo que ya haya entrado en Cegid se queda allí).

select public._respaldar_funcion('public.conta_erp10_cola(integer)', '20261225T2230_3870ds_frango_reponer_en_cegid');
select public._respaldar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261225T2230_3870ds_frango_reponer_en_cegid');

create table if not exists public.conta_erp10_reponer (
  entry_id          uuid primary key references public.journal_entry(id) on delete cascade,
  account_id        uuid not null references public.accounts(id) on delete cascade,
  company_id        uuid not null references public.company(id) on delete cascade,
  motivo            text not null check (length(btrim(motivo)) > 0),
  pedido_por_nombre text not null,
  creado_en         timestamptz not null default now()
);
create index if not exists conta_erp10_reponer_company_idx on public.conta_erp10_reponer (company_id);
create index if not exists conta_erp10_reponer_account_idx on public.conta_erp10_reponer (account_id);
comment on table public.conta_erp10_reponer is
  'Los asientos traídos de ERP10 que allí se borraron por error y hay que volver a meter: la salida los manda una vez, aunque vinieran de allí. Solo la usa el servidor.';
alter table public.conta_erp10_reponer enable row level security;
revoke all on public.conta_erp10_reponer from public, anon, authenticated;
grant select, insert, delete on public.conta_erp10_reponer to service_role;

-- Las dos funciones, desde lo que hay desplegado: si la frase no está una sola vez, no son las medidas y no se tocan.
do $$
declare
  v_firma text; v_def text; v_nueva text; v_n int;
  v_de constant text := 'e\.source_type not in \(''migrated'', ''opening'', ''closing'', ''template'', ''reversal''\)\s+and e\.external_program is null and e\.import_run_id is null';
  v_a  constant text := '((e.source_type not in (''migrated'', ''opening'', ''closing'', ''template'', ''reversal'') and e.external_program is null and e.import_run_id is null)
          -- Lo traído de ERP10 que allí se borró por error: vuelve a salir, una vez.
          or e.id = any (array(select x.entry_id from public.conta_erp10_reponer x)))';
begin
  foreach v_firma in array array['public.conta_erp10_cola(integer)', 'public.conta_erp10_por_salir(uuid,date)'] loop
    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position('conta_erp10_reponer' in v_def) > 0 then continue; end if;
    v_n := (select count(*) from regexp_matches(v_def, v_de, 'g'));
    if v_n <> 1 then raise exception 'Reponer en Cegid: % no es la medida (% veces la frase, y era 1). No se toca.', v_firma, v_n; end if;
    v_nueva := regexp_replace(v_def, v_de, v_a);
    execute v_nueva;
  end loop;
end $$;

-- Los 24 de Frango.
do $$
declare
  v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_n int; v_total numeric;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Frango · reponer: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_erp10_reponer where company_id = v_e) then raise notice 'Frango · reponer: ya están apuntados.'; return; end if;
  create temp table _fr_rep on commit drop as
    select e.id, e.account_id, (select sum(l.debit) from public.journal_line l where l.entry_id = e.id) as importe
      from public.journal_entry e
     where e.company_id = v_e and e.status = 'validado' and e.source_type = 'migrated' and e.external_program = 'diez' and e.external_year = '2026'
       and e.external_series = '3' and e.external_number::text = any (select g::text from generate_series(2008, 2031) g)
       and e.entry_date between date '2026-07-01' and date '2026-07-09'
       -- De banco y sin IVA, y nunca mandados.
       and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = e.id and a.code = '57200001')
       and not exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                        where l.entry_id = e.id and (a.code like '47%' or l.vat_book is not null or l.tax_rate_id is not null))
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = e.id)
       and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id);
  select count(*), sum(importe) into v_n, v_total from _fr_rep;
  if v_n <> 24 or v_total <> 13629.76 then raise exception 'Frango · reponer: salen % asientos por %, y eran 24 por 13629.76. No se toca nada.', v_n, v_total; end if;
  insert into public.conta_erp10_reponer (entry_id, account_id, company_id, motivo, pedido_por_nombre)
  select id, account_id, v_e, 'Se borró por error en Cegid el 25/12, al quitar los asientos de la otra gestoría.', 'Julio (25/12, en el hilo de los bancos de Frango)' from _fr_rep;
  raise notice 'Frango · reponer: 24 asientos, 13.629,76.';
end $$;
