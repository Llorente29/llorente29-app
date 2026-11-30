#!/usr/bin/env python3
# scripts/conta/cp/ine.py
#
# R23h · Genera la migración del catálogo «código postal → municipio» (conta_cp_municipio) desde los ficheros OFICIALES
# del INE, sin escribir nada a mano:
#   · el Callejero del Censo Electoral (zip de https://www.ine.es/prodyser/callejero/caj_esp/caj_esp_MMAAAA.zip): del
#     fichero de tramos (TRAM.*), cada tramo de vía lleva su provincia y municipio (posiciones 1-5) y su distrito postal
#     (posiciones 43-47); se cuentan los tramos de cada par «código postal, municipio»;
#   · la Relación de municipios y sus códigos (https://www.ine.es/daco/daco42/codmun/diccionarioAA.xlsx): el nombre
#     oficial de cada municipio; para la dirección, el artículo del final pasa delante («Rozas de Madrid, Las» →
#     «Las Rozas de Madrid»).
# Uso: python3 scripts/conta/cp/ine.py <TRAM.…> <diccionarioAA.xlsx> <cabecera.sql> <pie.sql> > <migración.sql>
# (la cabecera y el pie llevan la fuente, la fecha y el md5 de los ficheros; ver la 20261130T0700). Necesita openpyxl.
import collections, re, sys
import openpyxl

ART = ["L'", "La", "Las", "El", "Els", "Los", "Les", "Lo", "A", "O", "Os", "As", "Es", "Sa", "Ses", "Al"]

def direccion(nombre):
    def uno(x):
        m = re.match(r"^(.*), (%s)$" % '|'.join(re.escape(a) for a in ART), x, re.I)
        if not m: return x
        a = m.group(2); a = a[0].upper() + a[1:]
        return (a + m.group(1)) if a.endswith("'") else a + ' ' + m.group(1)
    return '/'.join(uno(p) for p in nombre.split('/'))

def main(tram, dic, cabecera, pie):
    nombres = {}
    for r in list(openpyxl.load_workbook(dic, read_only=True).active.iter_rows(values_only=True))[2:]:
        if r[1] is not None and r[2] is not None and str(r[1]).isdigit():
            nombres['%02d%03d' % (int(r[1]), int(r[2]))] = r[4]
    pares = collections.Counter()
    for l in open(tram, encoding='latin1'):
        cp = l[42:47]
        if cp.isdigit() and cp != '00000': pares[(cp, l[:5])] += 1
    faltan = sorted({m for _, m in pares if m not in nombres})
    if faltan: sys.exit('Municipios del callejero sin nombre en el diccionario: %s' % ', '.join(faltan))
    q = lambda s: "'" + s.replace("'", "''") + "'"
    filas = sorted(pares.items())
    out = sys.stdout
    out.write(open(cabecera, encoding='utf-8').read())
    for i in range(0, len(filas), 1000):
        out.write('insert into public.conta_cp_municipio (cp, municipio_ine, municipio, municipio_direccion, tramos) values\n')
        out.write(',\n'.join('(%s,%s,%s,%s,%d)' % (q(cp), q(m), q(nombres[m]), q(direccion(nombres[m])), n) for (cp, m), n in filas[i:i + 1000]))
        out.write('\non conflict (cp, municipio_ine) do update set municipio = excluded.municipio, municipio_direccion = excluded.municipio_direccion, tramos = excluded.tramos;\n')
    out.write(open(pie, encoding='utf-8').read())
    print('%d pares, %d códigos postales' % (len(filas), len({c for (c, _), _ in filas})), file=sys.stderr)

if __name__ == '__main__':
    if len(sys.argv) != 5: sys.exit(__doc__ if __doc__ else 'uso: ine.py TRAM DICCIONARIO CABECERA PIE')
    main(*sys.argv[1:])
