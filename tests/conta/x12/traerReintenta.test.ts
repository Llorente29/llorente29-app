// tests/conta/x12/traerReintenta.test.ts
//
// 18/12 · Facturar el mes de QBO no emitía: ERP10 contestó una vez «400 · The underlying provider failed on Open» (su base que no
// abre) al leer las cuentas, y la página se daba por perdida. Ahora una página se pide hasta 3 veces; 401, 403 y 404, una.
import { describe, expect, it } from 'vitest'
import { FalloAlTraer, traerUnaPagina, type PedirPagina } from '../../../supabase/functions/_shared/erp10Traer'

const pedida: PedirPagina = { que: 'subcuentas', ejercicio: '2026', mes: null, pagina: 0 }
const fallo = { status: 400, json: { Message: 'The underlying provider failed on Open.' } }
const bien = { status: 200, json: { Datos: [{ Codigo: '43000001', Descripcion: 'CLIENTE INVENTADO' }], ResultadosTotales: 1 } }

function erp10(respuestas: { status: number; json: unknown }[]) {
  const esperas: number[] = []
  let llamadas = 0
  const get = async () => { const r = respuestas[Math.min(llamadas, respuestas.length - 1)]; llamadas++; return r }
  const espera = async (ms: number) => { esperas.push(ms) }
  return { pedir: () => traerUnaPagina(get, pedida, espera), llamadas: () => llamadas, esperas }
}

describe('una página de ERP10 que falla a ratos', () => {
  it('un 400 suelto («failed on Open») y luego bien: se trae la página', async () => {
    const e = erp10([fallo, bien])
    const pag = await e.pedir()
    expect(pag.filas).toHaveLength(1)
    expect(e.llamadas()).toBe(2)
    expect(e.esperas).toEqual([1500])
  })
  it('falla las 3 veces: se dice con lo que contesta ERP10', async () => {
    const e = erp10([fallo])
    await expect(e.pedir()).rejects.toThrow(new FalloAlTraer('ERP10 contesta 400 al leer las cuentas: The underlying provider failed on Open.', 400))
    expect(e.llamadas()).toBe(3)
    expect(e.esperas).toEqual([1500, 3000])
  })
  it('401, 403 o 404 son un no: una sola vez', async () => {
    for (const status of [401, 403, 404]) {
      const e = erp10([{ status, json: { Message: 'no' } }])
      await expect(e.pedir()).rejects.toThrow(`ERP10 contesta ${status}`)
      expect(e.llamadas()).toBe(1)
    }
  })
})
