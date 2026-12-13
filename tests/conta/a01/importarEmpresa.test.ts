// tests/conta/a01/importarEmpresa.test.ts
//
// A01 · «Importación empresa»: la lectura del fichero de «Exportación de datos de empresa» de ERP10.
// Con tablas inventadas que tienen la forma medida el 05/12 en las dos muestras de Julio (una sociedad,
// SDMCON, y un autónomo en estimación, SDMEST). Las muestras de verdad no van al repositorio: son datos
// de clientes.

import { describe, expect, it } from 'vitest'
import {
  aImportar, apuntesDeContabilidad, datosDeAlta, esSqlite, ErrorExportacion, fechaIso, ficherosDelZip, fraseResultado,
  leerCabecera, leerExportacion, MENSAJE_INTERBASE, prefijoTablas, type Consulta,
} from '../../../supabase/functions/_shared/erp10Exportacion'
import { convertirAsiento } from '../../../supabase/functions/_shared/diezMapeo'

const base = (tablas: Record<string, Record<string, unknown>[]>): Consulta => ({ tablas: () => Object.keys(tablas), filas: (t) => tablas[t] ?? [] })

const SDM_CON = '14\r\n27010\r\n20261205\r\n1455\r\nEMPRESA DE EJEMPLO UNO SOCIEDAD LIMITADA\r\nSDMCON\r\n'
const SDM_EST = '14\r\n27010\r\n20261205\r\n949\r\nTITULAR DE EJEMPLO DOS\r\nSDMEST\r\n'

const SOCIEDAD = {
  C01455012: [{ COD: 1, NOMEMP: 'EMPRESA DE EJEMPLO UNO SOCIEDAD LIMITADA', VIAEMP: 'AV', DOMEMP: 'DE LA PRUEBA', NUMEMP: '22', PISEMP: '0', PUEEMP: '1', POSEMP: 29631, POBEMP: 'BENALMADENA', PROEMP: 'MALAGA', TELEMP: '600 00 00 00', CIFEMP: 'b99000017', DIG: 8 }],
  C01455020: [{ COD: '2025', INI: 20250101, FIN: 20251231 }, { COD: '2024', INI: 20240101, FIN: 20241231 }],
  C01455415: [
    { COD: '10000000', NOM: 'CAPITAL SOCIAL', NIF: '' },
    { COD: '40000001', NOM: 'PROVEEDOR DE EJEMPLO', NIF: 'B99000025', DIR: 'CL UNA, 1', POS: 28001, POB: 'MADRID', PRO: 'MADRID', TEL: '' },
    { COD: '57200000', NOM: 'BANCO DE EJEMPLO', NIF: '' },
    { COD: '62900000', NOM: 'OTROS SERVICIOS', NIF: '' },
    { COD: '47200021', NOM: 'IVA SOPORTADO 21', NIF: '' },
  ],
  C01455527: [{ EMP: 1455, COD: 1, NOM: 'BANCO DE EJEMPLO', CCC: 'ES91 2100 0418 4502 0005 1332' }],
  C01455007: [
    { EJE: '2025', SER: '2', COD: 7, LIN: 2, CTA: '47200021', DEB: 21, HAB: 0, FEC: 20250310, DES: 'F-1 PROVEEDOR', CONTRA: '', ASITIP: 2, JUS: '' },
    { EJE: '2025', SER: '2', COD: 7, LIN: 1, CTA: '62900000', DEB: 100, HAB: 0, FEC: 20250310, DES: 'F-1 PROVEEDOR', CONTRA: '', ASITIP: 2, JUS: '' },
    { EJE: '2025', SER: '2', COD: 7, LIN: 3, CTA: '40000001', DEB: 0, HAB: 121, FEC: 20250310, DES: 'F-1 PROVEEDOR', CONTRA: '', ASITIP: 2, JUS: '' },
    { EJE: '2025', SER: '3', COD: 4, LIN: 1, CTA: '40000001', DEB: 121, HAB: 0, FEC: 20250315, DES: 'PAGO F-1', CONTRA: '', ASITIP: 3, JUS: '' },
    { EJE: '2025', SER: '3', COD: 4, LIN: 2, CTA: '57200000', DEB: 0, HAB: 121, FEC: 20250315, DES: 'PAGO F-1', CONTRA: '', ASITIP: 3, JUS: '' },
  ],
}

const AUTONOMO = {
  E00949001: [{ COD: 2, HOJADI: '*' }],
  E00949006: [{ COD: 949, NOM: 'TITULAR DE EJEMPLO DOS', NIF: 'y0000000z', DIRVIA: 'CL', DIR: 'DE LA PRUEBA', DIRNUM: '46', DIRPIS: '', DIRPUE: '', POS: 28038, POB: 'MADRID', PRO: 'MADRID', TEL: '' }],
  E00949002: [{ EMP: 949, COD: 1, NOM: 'ACTIVIDAD UNO' }, { EMP: 949, COD: 2, NOM: 'ACTIVIDAD DOS' }],
  E00949112: [{ EMP: 949, COD: 1, NOM: 'PROVEEDOR UNO', NIF: 'b99000033', DIR: 'CL DOS, 2', POS: 28002, POB: 'MADRID', PRO: 'MADRID', TEL: '' }],
  E00949027: [{ EMP: 949, COD: 1, NOM: 'BANCO DOS', CCC: 'ES9121000418450200051332' }],
  E00949010: [{ ANO: 2023 }, { ANO: 2024 }, { ANO: 2025 }],
  E00949019: [{ ANO: 2024 }],
}

describe('A01 · la cabecera y el fichero', () => {
  it('lee las seis líneas del .SDM (Contabilidad y Estimación)', () => {
    expect(leerCabecera(SDM_CON)).toEqual({ version: '27010', fecha: '20261205', codigo: 1455, nombre: 'EMPRESA DE EJEMPLO UNO SOCIEDAD LIMITADA', aplicacion: 'contabilidad', textoAplicacion: 'SDMCON' })
    expect(leerCabecera(SDM_EST).aplicacion).toBe('estimacion')
    expect(prefijoTablas(leerCabecera(SDM_CON))).toBe('C01455')
    expect(prefijoTablas(leerCabecera(SDM_EST))).toBe('E00949')
  })
  it('una cabecera que no es de ERP10 para', () => {
    expect(() => leerCabecera('hola')).toThrow(ErrorExportacion)
  })
  it('el .zip lleva su .SDM y su .SDB', () => {
    expect(ficherosDelZip(['C01455.SDB', 'EXPC01455.SDM'])).toEqual({ sdm: 'EXPC01455.SDM', sdb: 'C01455.SDB' })
    expect(() => ficherosDelZip(['otra.xlsx'])).toThrow(/no lleva el .SDM y el .SDB/)
  })
  it('SQLite sí; lo exportado en InterBase no, y se dice cómo arreglarlo', () => {
    const sqlite = new TextEncoder().encode('SQLite format 3\u0000resto')
    expect(esSqlite(sqlite)).toBe(true)
    expect(esSqlite(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]))).toBe(false)
    expect(MENSAJE_INTERBASE).toMatch(/InterBase/)
    expect(MENSAJE_INTERBASE).toMatch(/«Tipo destino» SQLite/)
  })
  it('las fechas AAAAMMDD', () => {
    expect(fechaIso(20250310)).toBe('2025-03-10')
    expect(fechaIso('')).toBe('')
  })
})

describe('A01 · una sociedad (Contabilidad)', () => {
  const cab = leerCabecera(SDM_CON)
  const e = leerExportacion(cab, base(SOCIEDAD))
  it('la empresa, su dirección, sus dígitos y sus ejercicios en orden', () => {
    expect(e.nombre).toBe('EMPRESA DE EJEMPLO UNO SOCIEDAD LIMITADA')
    expect(e.nif).toBe('B99000017')
    expect(e.direccion).toMatchObject({ via: 'AV', calle: 'DE LA PRUEBA', numero: '22', codigoPostal: '29631', poblacion: 'BENALMADENA', provincia: 'MALAGA' })
    expect(e.digitos).toBe(8)
    expect(e.ejercicios).toEqual([{ codigo: '2024', inicio: '2024-01-01', fin: '2024-12-31' }, { codigo: '2025', inicio: '2025-01-01', fin: '2025-12-31' }])
    expect(e.bancos).toEqual([{ nombre: 'BANCO DE EJEMPLO', iban: 'ES9121000418450200051332' }])
  })
  it('los asientos: las líneas juntadas por ejercicio, serie y documento, en orden; y se convierten como los de Diez', async () => {
    expect(e.apuntes.map((a) => `${a.Ejercicio}/${a.Serie}/${a.Documento}`)).toEqual(['2025/2/7', '2025/3/4'])
    expect(e.apuntes[0].Detalles?.map((d) => d.Cuenta)).toEqual(['62900000', '47200021', '40000001'])
    expect(e.apuntes[0]).toMatchObject({ Fecha: 20250310, TipoAsiento: 2, Debe: 121, Haber: 121 })
    const c = await convertirAsiento(e.apuntes[0])
    expect('ok' in c).toBe(true)
  })
  it('se da de alta con lo que usa: las subcuentas de los asientos, terceros, bancos y las que llevan N.I.F.', async () => {
    const convertidos = await Promise.all(e.apuntes.map((a) => convertirAsiento(a)))
    const asientos = convertidos.flatMap((c) => ('ok' in c ? [c.ok] : []))
    const p = aImportar(e, asientos)
    expect(p.subcuentas.map((s) => s.code)).toEqual(['40000001', '47200021', '57200000', '62900000'])
    expect(p.terceros.map((t) => [t.codigo, t.nif])).toEqual([['40000001', 'B99000025']])
  })
  it('lo que va al alta', () => {
    expect(datosDeAlta(e, 'CONC01455.zip')).toMatchObject({ codigo: 1455, aplicacion: 'contabilidad', tipo: 'company', nif: 'B99000017', cp: '29631', extra: '1', digitos: 8, exportada: '2026-12-05', fichero: 'CONC01455.zip' })
    expect(fraseResultado({ asientos: 2, ejercicios: ['2024', '2025'], subcuentas: 4, libros: e.libros, aplicacion: 'contabilidad' }))
      .toBe('Dada de alta, inactiva · 4 subcuentas · 2 asientos · 2024–2025.')
  })
  it('un .SDB de otra empresa no se lee', () => {
    expect(() => leerExportacion(leerCabecera(SDM_CON.replace('1455', '1456')), base(SOCIEDAD))).toThrow(/no es de la empresa 1456/)
  })
  it('sin la 007 no hay asientos (una sociedad nueva)', () => {
    expect(apuntesDeContabilidad(() => [])).toEqual([])
  })
})

describe('A01 · un autónomo (Estimación)', () => {
  const e = leerExportacion(leerCabecera(SDM_EST), base(AUTONOMO))
  it('el titular de la 006, sus proveedores como subcuentas 400 y sus años', () => {
    expect(e.nombre).toBe('TITULAR DE EJEMPLO DOS')
    expect(e.nif).toBe('Y0000000Z')
    expect(e.direccion).toMatchObject({ via: 'CL', calle: 'DE LA PRUEBA', numero: '46', codigoPostal: '28038' })
    expect(e.subcuentas.map((s) => [s.codigo, s.nif])).toEqual([['40000001', 'B99000033']])
    expect(e.ejercicios.map((y) => y.codigo)).toEqual(['2023', '2024', '2025'])
    expect(e.apuntes).toEqual([])
    expect(e.libros).toEqual({ recibidas: 3, emitidas: 0, gastos: 1, ingresos: 0, actividades: 2 })
  })
  it('entra como autónomo, y el resultado dice lo que aún no se trae', () => {
    expect(datosDeAlta(e, 'ESTE00949.zip')).toMatchObject({ tipo: 'self_employed', aplicacion: 'estimacion', codigo: 949 })
    expect(fraseResultado({ asientos: 0, ejercicios: ['2023', '2025'], subcuentas: 1, libros: e.libros, aplicacion: 'estimacion' }))
      .toMatch(/^Dada de alta, inactiva · tipo de régimen «Directa simplificada» \(mira en su ficha si es normal\) · 1 proveedores · 2023–2025\. Sus libros de Estimación \(3 recibidas, 0 emitidas, 1 gastos, 0 ingresos\) aún no se traen\.$/)
  })
  it('una aplicación que no es Contabilidad ni Estimación no se importa', () => {
    expect(() => leerExportacion(leerCabecera(SDM_EST.replace('SDMEST', 'SDMNOM')), base(AUTONOMO))).toThrow(/Contabilidad \(SDMCON\) y Estimación \(SDMEST\)/)
  })
})

import { LETRAS, MODULOS, sitioDe } from '../../../src/modules/conta/nucleo/mapa'
describe('A01 · la cinta de Administración de ERP10', () => {
  it('sus cuatro grupos y doce botones; funcionan «Usuarios» (usuarios y entrada), «Importación empresa» y «Eliminar empresa» (A02)', () => {
    const a = MODULOS.find((m) => m.id === 'administracion')!
    expect(a.letra).toBe('A')
    expect(LETRAS.find((x) => x.letra === 'A')?.modulo).toBe('administracion')
    const g = a.pestanas[0].grupos
    expect(g.map((x) => x.titulo)).toEqual(['Configuración', 'Control de accesos', 'Utilidades empresas', 'Otras utilidades'])
    expect(g.flatMap((x) => x.botones.map((b) => b.etiqueta))).toEqual(['Configuración', 'Usuarios', 'Informe accesos', 'Permisos por usuario', 'Permisos por módulo',
      'Exportación empresa', 'Importación empresa', 'Eliminar empresa', 'Certificados digitales', 'Asistencia remota', 'Copia de seguridad', 'Procesar empresa'])
    expect(g.flatMap((x) => x.botones).filter((b) => !b.apagado).map((b) => b.etiqueta)).toEqual(['Configuración', 'Usuarios', 'Informe accesos', 'Permisos por usuario', 'Permisos por módulo', 'Importación empresa', 'Eliminar empresa'])
    // «Importación empresa» y «Eliminar empresa», solo de un despacho (asesoría o gestoría); el módulo sale para toda cuenta, por «Usuarios».
    expect(g.flatMap((x) => x.botones).filter((b) => b.soloAlguna).map((b) => b.id)).toEqual(['importacionEmpresa', 'eliminarEmpresa'])
    const s = sitioDe('administracion/importacion-empresa')
    expect(s?.tipo === 'cinta' && s.boton.id).toBe('importacionEmpresa')
  })
})
