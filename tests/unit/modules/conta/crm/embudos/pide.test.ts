// tests/unit/modules/conta/crm/embudos/pide.test.ts · EMB3 · Lo que pide cada paso y cambiar varias a la vez. Datos inventados.
import { describe, expect, it } from 'vitest'
import { fraseFalta, loQueFalta, MOTIVO, pedibles, pideAlPasar, pideMotivo, sinDato } from '@/modules/conta/crm/embudos/clientes/pide'
import { aTodas } from '@/modules/conta/crm/embudos/clientes/varias'
import type { Campo } from '@/modules/conta/crm/embudos/clientes/modelo'
import type { Exige, PasoEmbudo } from '@/modules/conta/crm/embudos/modelo'

const paso = (id: string, orden: number, exige: Exige[] = [], cierre: PasoEmbudo['cierre'] = null): PasoEmbudo => ({ id, clave: id, nombre: id, orden, dias_max: null, cierre, exige })
const pide = (campo: string, modo: Exige['modo'] = 'obligatorio'): Exige => ({ campo, modo })
const UNO = paso('uno', 10, [pide('contacto')]), DOS = paso('dos', 20, [pide('nif'), pide('importe', 'avisar')]), TRES = paso('tres', 30)
const BIEN = paso('bien', 40, [pide('importe')], 'ganado'), MAL = paso('mal', 50, [pide(MOTIVO)], 'perdido')
const PASOS = [TRES, UNO, DOS, BIEN, MAL]
const CAMPOS: Campo[] = [{ clave: 'motivo_perdida', nombre: 'Motivo de pérdida', tipo: 'lista', opciones: {} }, { clave: 'servicio', nombre: 'Servicio', tipo: 'texto', opciones: {} }]
const vacia = { telefono: null, correo: null, importe: null, nif: null, responsable_id: null, datos: {} }

describe('lo que pide pasar de un paso a otro', () => {
  it('hacia delante, lo de todos los pasos que se dejan atrás; hacia atrás, nada', () => {
    expect(loQueFalta(vacia, PASOS, UNO, DOS, CAMPOS)).toEqual({ obligatorios: ['contacto'], avisos: [] })
    expect(loQueFalta(vacia, PASOS, UNO, TRES, CAMPOS)).toEqual({ obligatorios: ['contacto', 'nif'], avisos: ['importe'] })
    expect(pideAlPasar(PASOS, TRES, UNO)).toEqual([])
  })
  it('al ganar suma lo suyo, y lo obligatorio manda sobre el aviso', () => expect(loQueFalta(vacia, PASOS, DOS, BIEN, CAMPOS)).toEqual({ obligatorios: ['nif', 'importe'], avisos: [] }))
  it('al perder solo pide lo del paso perdido, desde donde sea', () => {
    expect(loQueFalta(vacia, PASOS, UNO, MAL, CAMPOS).obligatorios).toEqual([MOTIVO])
    expect([pideMotivo(MAL), pideMotivo(BIEN)]).toEqual([true, false])
  })
  it('a otro embudo solo cuenta el paso de llegada, y solo si cierra', () => {
    expect(pideAlPasar(PASOS, UNO, paso('otro', 90, [pide('nif')]))).toEqual([])
    expect(pideAlPasar(PASOS, UNO, paso('otro', 90, [pide('nif')], 'ganado'))).toHaveLength(1)
  })
  it('sabe qué está puesto: un importe a cero no lo está y basta el teléfono o el correo', () => {
    expect([sinDato({ ...vacia, importe: 0 }, 'importe'), sinDato({ ...vacia, importe: '48.40' }, 'importe'), sinDato({ ...vacia, correo: 'a@ejemplo.invalid' }, 'contacto'), sinDato({ ...vacia, datos: { servicio: '' } }, 'datos.servicio')]).toEqual([true, false, false, true])
  })
  it('un campo que ya no existe no bloquea a nadie', () => expect(loQueFalta(vacia, [paso('a', 1, [pide('datos.borrado')]), TRES], paso('a', 1, [pide('datos.borrado')]), TRES, CAMPOS).obligatorios).toEqual([]))
  it('se dice en una frase, y el motivo no se ofrece como un dato más', () => {
    expect([fraseFalta(['nif'], CAMPOS), fraseFalta(['nif', 'importe', 'datos.servicio'], CAMPOS), fraseFalta([], CAMPOS)]).toEqual(['falta NIF', 'faltan NIF, Importe y Servicio', ''])
    expect(pedibles(CAMPOS).map((x) => x.campo)).toEqual(['contacto', 'importe', 'nif', 'responsable_id', 'datos.servicio'])
  })
})

describe('varias a la vez', () => {
  const ts = [{ nombre: 'Uno' }, { nombre: 'Dos' }, { nombre: 'Tres' }]
  it('sigue con las demás si una falla, y dice cuál y por qué', async () => {
    const r = await aTodas(ts, async (t) => { if (t.nombre === 'Dos') throw new Error('falta NIF') })
    expect(r.bien.map((t) => t.nombre)).toEqual(['Uno', 'Tres'])
    expect(r.resto).toBe(' Una no ha podido ser. Dos: falta NIF.')
  })
  it('si no ha ido ninguna es un fallo', async () => { await expect(aTodas(ts.slice(0, 1), async () => { throw new Error('Sin permiso.') })).rejects.toThrow('Sin permiso.') })
})
