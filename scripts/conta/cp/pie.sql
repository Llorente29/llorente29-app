
insert into public.conta_catalogo_fuente (tabla, fuente, url, fichero, md5, a_fecha, cargado_por) values
 ('conta_cp_municipio', 'INE · Callejero del Censo Electoral (tramos de vía: municipio y distrito postal)', 'https://www.ine.es/prodyser/callejero/caj_esp/caj_esp_072026.zip',
  'caj_esp_072026/TRAM.D260630.G260702', '7e791c799ec45bdaeacedeaf129c5191', '2026-06-30', '20261130T0700_r23h_cp_municipio_ine'),
 ('conta_cp_municipio.municipio', 'INE · Relación de municipios y sus códigos por provincias', 'https://www.ine.es/daco/daco42/codmun/diccionario26.xlsx',
  'diccionario26.xlsx', '9789de10b6da109003d04d4697563c05', '2026-01-01', '20261130T0700_r23h_cp_municipio_ine')
on conflict (tabla) do update set fuente = excluded.fuente, url = excluded.url, fichero = excluded.fichero, md5 = excluded.md5, a_fecha = excluded.a_fecha, cargado_por = excluded.cargado_por;
