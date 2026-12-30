// tests/conta/mig1/marca.test.ts · MIG1 · La marca de «ya leída» en el nombre del fichero de Drive, y que cambiarlo no hace leerlo otra vez. Todo inventado.
import { describe, expect, it } from 'vitest'
import { conMarca, pasarCarpeta, permisoParaMarcar, type PuertoDrive, type Visto } from '../../../supabase/functions/conta-drive-gastos/pasada'
import { marcaContable, marcasDeLaCarpeta, ponerMarca, type FicheroVisto, type Marca } from '../../../supabase/functions/conta-drive-gastos/marca'
import type { FicheroDrive } from '../../../supabase/functions/_shared/drive/lector'

const F = (id: string, nombre = `${id}.pdf`): FicheroDrive => ({ id, nombre, tipo: 'application/pdf', md5: `md5-${id}`, bytes: 10, creado: '2026-11-20T10:00:00Z', ruta: 'NOVIEMBRE' })
const CARPETA = { id: 'c', accountId: 'a', folderId: 'carpetaInventada0001', desde: '2026-11-01' }

/** Un Drive de mentira que se acuerda de los nombres y de lo visto, como el de verdad. */
function drive(ficheros: FicheroDrive[], o: { falla?: boolean; sinPermiso?: boolean; estados?: Record<string, string> } = {}) {
  const vistos: Visto[] = [], leidos: string[] = [], llegados = new Set<string>()
  const p: PuertoDrive = {
    listar: async () => ficheros, vistos: async () => [...vistos], bajar: async (id) => new TextEncoder().encode(ficheros.find((f) => f.id === id)!.md5!),
    sha256: async (b) => new TextDecoder().decode(b), subir: async () => {},
    llegada: async (_, x) => { const ya = llegados.has(x.sha256); llegados.add(x.sha256); return { id: x.driveId, yaEstaba: ya, estado: ya ? 'factura' : null } },
    leer: async (_, id) => { leidos.push(id); return { estado: o.estados?.[id] ?? 'factura', texto: '' } },
    apuntar: async (_, x) => { vistos.push({ clave: `${x.driveId}:${x.md5}`, estado: x.estado, intentos: 1 }) },
    ...(o.sinPermiso ? {} : { renombrar: async (id: string, nombre: string) => { if (o.falla) throw new Error('403'); ficheros.find((f) => f.id === id)!.nombre = nombre } }),
    ahora: () => 0,
  }
  return { leidos, nombres: () => ficheros.map((f) => f.nombre), pasar: () => pasarCarpeta(CARPETA, p, { limite: 10, hastaMs: 100 }) }
}

describe('la marca en el nombre', () => {
  it.each([
    ['luz.pdf', 'factura', 'luz [LEÍDA].pdf'], ['luz', 'factura', 'luz [LEÍDA]'], ['luz nov. 2026.PDF', 'repetida', 'luz nov. 2026 [REPETIDA].PDF'], ['luz.pdf', 'repetido', 'luz [REPETIDA].pdf'],
    ['luz [LEÍDA].pdf', 'factura', null], ['luz [LEÍDA].pdf'.normalize('NFD'), 'factura', null], ['contrato.pdf', 'no_es_factura', null], ['luz.pdf', 'error', null],
  ] as const)('%s, %s', (nombre, estado, sale) => { expect(conMarca(nombre, estado)).toBe(sale) })

  it('la leída se marca, y ni la marca ni otro nombre u otra subcarpeta hacen que se lea otra vez', async () => {
    const f = [F('luz'), F('dni', 'papel.pdf')]
    const d = drive(f, { estados: { dni: 'no_es_factura' } })
    await d.pasar()
    expect(d.nombres()).toEqual(['luz [LEÍDA].pdf', 'papel.pdf'])
    f[0].ruta = 'OTRA'; f[0].nombre = 'otro nombre.pdf'
    await d.pasar()
    expect(d.leidos.sort()).toEqual(['dni', 'luz'])
    expect(d.nombres()[0]).toBe('otro nombre [LEÍDA].pdf')
  })
  it('una copia del mismo fichero no se lee: se marca como repetida', async () => {
    const f = [F('luz'), { ...F('copia', 'Copia de luz.pdf'), md5: 'md5-luz' }]
    const d = drive(f)
    await d.pasar()
    expect(d.leidos).toHaveLength(1)
    expect(d.nombres().sort()).toEqual(['Copia de luz [LEÍDA].pdf', 'luz [REPETIDA].pdf'].sort())
  })
  it('si Drive no deja cambiar el nombre, o no hay permiso, la lectura sigue igual', async () => {
    for (const o of [{ falla: true }, { sinPermiso: true }]) {
      const d = drive([F('luz')], o)
      expect((await d.pasar()).facturas).toBe(1)
      expect(d.nombres()).toEqual(['luz.pdf'])
    }
  })
  it('una carpeta puesta a mano se marca con el permiso del despacho, y sin él se queda sin marca', async () => {
    expect(await permisoParaMarcar(true, 'despacho', async () => { throw new Error('no se pide') })).toBe('despacho')
    expect(await permisoParaMarcar(true, 'despacho', async () => '', async () => true)).toBe('despacho')
    // DRV5: la carpeta es del cliente, o no se sabe de quién es: se lee, y no se le cambia ningún nombre.
    expect(await permisoParaMarcar(true, 'despacho', async () => '', async () => false)).toBeNull()
    expect(await permisoParaMarcar(true, 'despacho', async () => '', async () => { throw new Error('sin Drive') })).toBeNull()
    expect(await permisoParaMarcar(false, 'servicio', async () => 'despacho')).toBe('despacho')
    expect(await permisoParaMarcar(false, 'servicio', async () => { throw new Error('sin Drive') })).toBeNull()
  })
  it('lo que ya se había leído sin marca se marca en la pasada siguiente, sin leerlo otra vez', async () => {
    const f = [F('luz')]
    const antes = drive(f, { sinPermiso: true })
    await antes.pasar()
    expect(f[0].nombre).toBe('luz.pdf')
    const p: PuertoDrive = {
      listar: async () => f, vistos: async () => [{ clave: 'luz:md5-luz', estado: 'factura', intentos: 1 }], bajar: async () => { throw new Error('no se baja') },
      sha256: async () => '', subir: async () => {}, llegada: async () => { throw new Error('no llega') }, leer: async () => { throw new Error('no se lee') },
      apuntar: async () => {}, renombrar: async (_, nombre) => { f[0].nombre = nombre }, ahora: () => 0,
    }
    expect((await pasarCarpeta(CARPETA, p, { limite: 10, hastaMs: 100 })).nuevos).toBe(0)
    expect(f[0].nombre).toBe('luz [LEÍDA].pdf')
  })
})

describe('MIG1b · la marca dice cómo está en la contabilidad', () => {
  const f = (estado: string, motivo: string | null = null, enLibros = false) => ({ estado, motivo, enLibros })
  it.each([
    ['factura', f('pagada', null, true), '[CONTABILIZADA]'], ['factura', f('aprobada', null, true), '[CONTABILIZADA]'],
    ['factura', f('aprobada'), '[POR REVISAR]'], ['factura', f('pagada'), '[POR REVISAR]'], ['factura', f('en_revision'), '[POR REVISAR]'],
    ['factura', f('descartada', 'Ya está en Cegid: el asiento 3/1'), '[CONTABILIZADA]'],
    ['factura', f('descartada', 'Ya está contabilizada con su pago del 01/11/2026, sin descontar el IVA'), '[CONTABILIZADA]'],
    ['factura', f('descartada', 'Es un suplido, no un gasto de X: su pago del 01/11/2026 está en la cuenta de su cliente (1)'), '[CONTABILIZADA]'],
    ['factura', f('descartada', 'Es un recibo o un justificante, no una factura de compra'), '[NO ES FACTURA]'],
    ['factura', f('descartada', 'Está repetida'), '[REPETIDA]'], ['factura', f('descartada', 'Otra cosa'), '[POR REVISAR]'], ['factura', f('descartada'), '[POR REVISAR]'],
    ['repetida', f('pagada', null, true), '[REPETIDA]'], ['repetido', f('en_revision'), '[REPETIDA]'],
    // El extracto de la tarjeta, que llegó dos veces: ninguna de las dos es una factura repetida.
    ['repetida', f('descartada', 'Es un recibo o un justificante, no una factura de compra'), '[NO ES FACTURA]'],
    ['fuera', null, '[ANTERIOR]'], ['fuera', f('pagada', null, true), '[CONTABILIZADA]'], ['no_es_factura', null, '[NO ES FACTURA]'],
    ['no_se_lee', null, '[SIN LEER]'], ['error', null, '[SIN LEER]'], ['repetido', null, '[REPETIDA]'], ['factura', null, null],
  ] as const)('%s, %o: %s', (estado, factura, sale) => { expect(marcaContable(estado, factura)).toBe(sale) })

  it('cambia la marca que hubiera, no la suma', () => {
    expect(ponerMarca('luz [LEÍDA].pdf', '[CONTABILIZADA]')).toBe('luz [CONTABILIZADA].pdf')
    expect(ponerMarca('luz [POR REVISAR].pdf'.normalize('NFD'), '[CONTABILIZADA]')).toBe('luz [CONTABILIZADA].pdf')
    expect(ponerMarca('luz [CONTABILIZADA].pdf', '[CONTABILIZADA]')).toBeNull()
    expect(ponerMarca('luz [borrador]', '[SIN LEER]')).toBe('luz [borrador] [SIN LEER]')
  })
  describe('la carpeta entera', () => {
    const pagada = { estado: 'pagada', motivo: null, enLibros: true }
    const V = (id: string, o: Partial<FicheroVisto> = {}): FicheroVisto => ({ clave: id, md5: `md5-${id}`, estado: 'factura', texto: null, creado: '2026-11-20T10:00:00Z', facturaId: 'F1', factura: pagada, ...o })
    const marcas = (l: FicheroVisto[], presentes = l.map((x) => x.clave)) => Object.fromEntries(marcasDeLaCarpeta(l, new Set(presentes)))
    it('con su original en la carpeta, la copia es repetida', () => {
      expect(marcas([V('a'), V('b', { estado: 'repetida' })])).toEqual({ a: '[CONTABILIZADA]', b: '[REPETIDA]' })
    })
    it('si la factura llegó por otra vía, el más antiguo lleva su marca y los demás son repetidas', () => {
      expect(marcas([V('b', { estado: 'repetida' }), V('a', { estado: 'repetida', creado: '2026-11-01T10:00:00Z' })])).toEqual({ a: '[CONTABILIZADA]', b: '[REPETIDA]' })
      expect(marcas([V('a', { estado: 'repetida', factura: { ...pagada, estado: 'en_revision', enLibros: false } })])).toEqual({ a: '[POR REVISAR]' })
    })
    it('un original que ya no está en la carpeta no cuenta', () => {
      expect(marcas([V('a'), V('b', { estado: 'repetida' })], ['b'])).toEqual({ b: '[CONTABILIZADA]' })
    })
    it('el texto de quien lo comprobó manda, tenga factura o no', () => {
      const texto = 'Su gasto ya está en los libros: el asiento 3/1.', sin = { facturaId: null, factura: null, texto }
      expect(marcas([V('a', { ...sin, estado: 'fuera' }), V('b', { ...sin, estado: 'no_se_lee' }), V('c', { ...sin, texto: null, md5: 'md5-a', estado: 'repetido' })]))
        .toEqual({ a: '[CONTABILIZADA]', b: '[CONTABILIZADA]', c: '[REPETIDA]' })
    })
    it('VEN2 · la venta del cliente que ya está en sus libros, contabilizada aunque se leyera como «no es factura»', () => {
      const f = V('a', { facturaId: null, factura: null, estado: 'no_es_factura', texto: 'Su venta ya está en los libros: la n.º 28 de ERP10.' })
      expect(Object.fromEntries(marcasDeLaCarpeta([f], new Set([f.clave]), false))).toEqual({ a: '[CONTABILIZADA]' })
    })
    it('lo que no es factura no lo es en ninguna de sus copias', () => {
      const factura = { estado: 'descartada', motivo: 'Es un recibo o un justificante, no una factura de compra', enLibros: false }
      expect(marcas([V('a', { factura }), V('b', { factura, estado: 'repetida' })])).toEqual({ a: '[NO ES FACTURA]', b: '[NO ES FACTURA]' })
    })
    it('sin factura detrás: la dada por repetida lo es; una copia sin su original, por revisar', () => {
      const sin = { facturaId: null, factura: null }
      expect(marcas([V('a', { ...sin, estado: 'repetida' }), V('b', { ...sin, estado: 'repetido' })])).toEqual({ a: '[REPETIDA]', b: '[POR REVISAR]' })
    })
  })
  const pasada = async (marcas: () => Promise<ReadonlyMap<string, Marca>>) => {
    const l = [F('luz'), F('otra')]
    await pasarCarpeta(CARPETA, {
      listar: async () => l, vistos: async () => l.map((x) => ({ clave: `${x.id}:${x.md5}`, estado: 'factura', intentos: 1 })), bajar: async () => { throw new Error('no se baja') },
      sha256: async () => '', subir: async () => {}, llegada: async () => { throw new Error('no llega') }, leer: async () => { throw new Error('no se lee') }, apuntar: async () => {},
      renombrar: async (id, nombre) => { l.find((x) => x.id === id)!.nombre = nombre }, marcas, ahora: () => 0,
    }, { limite: 10, hastaMs: 100 })
    return l.map((x) => x.nombre)
  }
  it('en esas carpetas manda la contabilidad; de la que no se sabe, no se dice nada', async () => {
    expect(await pasada(async () => new Map([['luz:md5-luz', '[POR REVISAR]' as const]]))).toEqual(['luz [POR REVISAR].pdf', 'otra.pdf'])
  })
  it('si no se puede mirar cómo están, no se marca ninguna', async () => {
    expect(await pasada(async () => { throw new Error('caída') })).toEqual(['luz.pdf', 'otra.pdf'])
  })
})
