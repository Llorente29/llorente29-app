// PAP1 · Pedir la aprobación, y el aviso a quien aprueba sus propios cambios. Datos inventados.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PedirAprobacion } from '@/modules/conta/gestoria/cuotas/PedirAprobacion'
import { avisoDeLoPropio, quienPreparo } from '@/modules/conta/gestoria/cuotas/quienPrepara'
import type { QuienPrepara, VistaAprobacion } from '@/modules/conta/gestoria/cuotas/datos'

const q = (o: Partial<QuienPrepara> = {}): QuienPrepara => ({ cambios: [], n: 0, mios: 0, peticion: null, devuelta: null, aprobada: null, puedo_pedir: true, ...o })
const peticion = { id: 'p1', por: 'Encargada Inventada', mia: false, cuando: '2027-01-26T10:00:00Z', nota: 'Subida inventada', n: 2, total_cent: 25410 }
const vista = (quien: QuienPrepara | null, o: Partial<VistaAprobacion> = {}): VistaAprobacion => ({
  mes: '2027-02', exige: true, hay_aprobadores: true, soy_aprobador: false, aprobadores: ['Jefa Inventada'], aprobacion: null, estados: {}, frenan: 0, cambios: [], paraError: null,
  para: { n: 2, n_cuotas: 2, total_cent: 25410, problemas: [], fuera: [], pausada: false, clientes: [] }, quien, ...o })
const pinta = (v: VistaAprobacion) => renderToStaticMarkup(<PedirAprobacion vista={v} mesTexto="febrero de 2027" alPedir={async () => 'ok'} alContestar={async () => 'ok'} />)

describe('PAP1 · quien aprueba lo que ha cambiado', () => {
  it('se le dice cuántos son suyos, y que puede', () => {
    expect(avisoDeLoPropio(q({ n: 3 }))).toBeNull()
    expect(avisoDeLoPropio(q({ n: 1, mios: 1 }))).toContain('El único cambio de este cobro lo has hecho tú. Puedes aprobarlo')
    expect(avisoDeLoPropio(q({ n: 3, mios: 3 }))).toContain('Los 3 cambios de este cobro los has hecho tú')
    expect(avisoDeLoPropio(q({ n: 3, mios: 1 }))).toContain('1 de los 3 cambios')
  })
  it('lo aprobado dice quién lo preparó, y calla si no se apuntó', () => {
    expect(quienPreparo(q())).toBeNull()
    expect(quienPreparo(q({ aprobada: { misma_persona: true, cambios: 2, propios: 2, pedida_por: null } }))).toBe('Lo cambió y lo aprobó la misma persona (2 cambios).')
    expect(quienPreparo(q({ aprobada: { misma_persona: false, cambios: 2, propios: 1, pedida_por: 'Encargada Inventada' } }))).toBe('Lo pidió Encargada Inventada. Quien aprobó había hecho 1 de los 2 cambios.')
  })
})

describe('PAP1 · la petición', () => {
  it('se pide solo si se puede y todo cuadra', () => {
    expect(pinta(vista(q()))).toContain('Pedir la aprobación')
    expect(pinta(vista(q({ puedo_pedir: false })))).not.toContain('Pedir la aprobación')
    expect(pinta(vista(q(), { para: null }))).not.toContain('Pedir la aprobación')
  })
  it('quien aprueba la ve con su nota y puede devolverla; quien la hizo, retirarla', () => {
    const h = pinta(vista(q({ peticion }), { soy_aprobador: true }))
    for (const t of ['Encargada Inventada pide que se apruebe: 254,10 €, 2 clientes', '«Subida inventada»', 'Devolver sin aprobar']) expect(h).toContain(t)
    expect(h).not.toContain('Después ha cambiado')
    expect(h).not.toContain('Retirar')
    expect(pinta(vista(q({ peticion: { ...peticion, mia: true } })))).toContain('Retirar la petición')
  })
  it('si el importe cambió después de pedirla, lo dice y deja pedirla otra vez', () => {
    const h = pinta(vista(q({ peticion: { ...peticion, mia: true, total_cent: 24000 } })))
    expect(h).toContain('Después ha cambiado: ahora son 254,10 €')
    expect(h).toContain('Volver a pedir la aprobación')
  })
  it('devuelta, enseña el motivo; y si no se puede leer, lo dice', () => {
    expect(pinta(vista(q({ devuelta: { por: 'Jefa Inventada', cuando: '2027-01-26T10:00:00Z', motivo: 'Falta un cliente' } })))).toContain('«Falta un cliente»')
    expect(pinta(vista(null, { quienError: 'sin respuesta' }))).toContain('No se ha podido leer quién ha cambiado este cobro: sin respuesta')
  })
  it('la lista de cambios dice quién, a qué cliente y qué', () => {
    const h = pinta(vista(q({ n: 2, mios: 1, cambios: [{ cuando: '2027-01-25T10:00:00Z', quien: 'X', mio: true, cliente: 'Alfa Inventada SL', que: 'Precio de un servicio' }, { cuando: '2027-01-24T10:00:00Z', quien: 'Encargada Inventada', mio: false, cliente: null, que: 'Precio de la tarifa, para todos' }] })))
    for (const t of ['2 cambios desde la última aprobación (1 tuyo)', 'Tú · Alfa Inventada SL · Precio de un servicio', 'Encargada Inventada · todos los clientes']) expect(h).toContain(t)
  })
  it('BS2 · lo hecho desde la pestaña de Bitrix lo dice; lo de Sumied, igual que siempre', () => {
    const h = pinta(vista(q({ n: 2, mios: 0, cambios: [
      { cuando: '2027-01-25T10:00:00Z', quien: 'Laura Inventada', mio: false, cliente: 'Alfa Inventada SL', que: 'Precio por meses', donde: 'Bitrix' },
      { cuando: '2027-01-24T10:00:00Z', quien: 'Marcos Inventado', mio: false, cliente: 'Beta Inventada SL', que: 'Precio por meses', donde: 'Sumied' },
      { cuando: '2027-01-23T10:00:00Z', quien: 'Marcos Inventado', mio: false, cliente: 'Gamma Inventada SL', que: 'Servicio nuevo' }] })))
    expect(h).toContain('Laura Inventada · Alfa Inventada SL · Precio por meses · en Bitrix')
    expect(h).toContain('Marcos Inventado · Beta Inventada SL · Precio por meses</li>')
    expect(h).toContain('Gamma Inventada SL · Servicio nuevo</li>')
  })
})
