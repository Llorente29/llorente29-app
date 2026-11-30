-- supabase/migrations/20261130T0700_r23h_cp_municipio_ine.sql
--
-- R23h · La ciudad por el código postal, con la tabla oficial del INE (Julio, 30/11: «no escrita a mano»).
-- Solo añade: una tabla nueva (conta_cp_municipio, catálogo público como conta_provincia_cp) con sus filas, y la tabla
-- conta_catalogo_fuente, que dice de dónde sale cada catálogo.
--
-- De dónde salen las filas (se anota también en conta_catalogo_fuente):
--   · los pares «código postal → municipio»: el Callejero del Censo Electoral del INE, a 30/06/2026 (publicado en julio
--     de 2026), fichero de tramos de vía (TRAM.D260630.G260702): cada tramo de calle lleva su municipio (CPRO+CMUN) y su
--     distrito postal (CPOS). https://www.ine.es/prodyser/callejero/caj_esp/caj_esp_072026.zip
--     (md5 del zip 7e791c799ec45bdaeacedeaf129c5191). «tramos» es cuántos tramos de ese municipio llevan ese código: un
--     código que cruza dos municipios sale dos veces, con los tramos de cada uno.
--   · el nombre de cada municipio: la Relación de municipios y sus códigos del INE a 1/1/2026
--     (https://www.ine.es/daco/daco42/codmun/diccionario26.xlsx, md5 9789de10b6da109003d04d4697563c05). «municipio» es el
--     nombre oficial tal cual («Hospitalet de Llobregat, L'»); «municipio_direccion», el mismo con el artículo delante,
--     como se escribe en una dirección («L'Hospitalet de Llobregat»). Nada más se cambia.
-- Correos no publica su lista en abierto: el INE es la fuente oficial que se puede descargar. Se renueva con el callejero
-- de cada semestre (el mismo guion: scripts/conta/cp/ine.py, en el PR).
-- No cambia ninguna fila de lo que ya existe. Nada en el camino del pedido. El real lo lanza Julio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T0700_r23h_cp_municipio_ine.down.sql

create table if not exists public.conta_catalogo_fuente (
  tabla text primary key,
  fuente text not null,
  url text not null,
  fichero text not null,
  md5 text not null,
  a_fecha date not null,
  cargado_por text not null
);
comment on table public.conta_catalogo_fuente is 'R23h · De dónde sale cada catálogo oficial que Sumied carga (fuente, dirección, fichero, huella y fecha de los datos).';
alter table public.conta_catalogo_fuente enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_catalogo_fuente' and policyname = 'conta_catalogo_fuente_leer') then
    create policy conta_catalogo_fuente_leer on public.conta_catalogo_fuente for select to authenticated using (true);
  end if;
end $$;
grant select on public.conta_catalogo_fuente to authenticated;

create table if not exists public.conta_cp_municipio (
  cp text not null check (cp ~ '^\d{5}$'),
  municipio_ine text not null check (municipio_ine ~ '^\d{5}$'),
  municipio text not null,
  municipio_direccion text not null,
  tramos int not null check (tramos > 0),
  primary key (cp, municipio_ine)
);
comment on table public.conta_cp_municipio is 'R23h · Código postal → municipio (INE: Callejero del Censo Electoral a 30/06/2026 y Relación de municipios a 1/1/2026; ver conta_catalogo_fuente). Catálogo público.';
alter table public.conta_cp_municipio enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'conta_cp_municipio' and policyname = 'conta_cp_municipio_leer') then
    create policy conta_cp_municipio_leer on public.conta_cp_municipio for select to authenticated using (true);
  end if;
end $$;
grant select on public.conta_cp_municipio to authenticated;

