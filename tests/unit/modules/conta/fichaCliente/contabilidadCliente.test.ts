// Sumied (21/12) · La sección «Contabilidad» de la ficha del cliente (la del CRM): de la ficha a su empresa, cuenta con la
// misma vara que la Bandeja y Hoy, «Aprobar N» solo lleva lo listo, no esconde lo que no ha podido leer, y lo aprobado no
// vuelve a salir por aprobar al cambiar de pestaña. Datos inventados.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import type { EmpresaResumen } from '@/modules/conta/empresa/contexto'
import { ESPERA_DESHACER, type BandejaEmpresa, type ItemBandeja, type Resultado } from '@/modules/conta/bandeja/bandeja'
import { contabilidadDe, cuentaDeLaEmpresa, filasDelCliente, type LeidoCliente } from '@/modules/conta/fichaCliente/contabilidadCliente'
import { abrirCola, type EstadoAprobar } from '@/modules/conta/bandeja/colaAprobar'

const P = (o: Partial<Pendientes> = {}): Pendientes => ({
  comprasDecidir: 0, facturasParaMirar: 0, facturasPorAclarar: 0, asientosPorValidar: 0, bancosConfirmar: 0, bancosAclarar: 0, ...o,
})
const item = (tipo: ItemBandeja['tipo'], id: string, deConfianza: boolean): ItemBandeja => ({
  clave: `${tipo}:${id}`, tipo, id, empresaId: 'e1', empresaNombre: 'Carpintería Inventada S.L.', titulo: `Cosa ${id}`, detalle: '',
  importe: null, fecha: '2026-12-10', deConfianza, porQueNo: deConfianza ? null : 'Míralo tú', porque: null,
  fuente: {} as ItemBandeja['fuente'],
})
const bandeja = (items: Partial<BandejaEmpresa['items']> = {}): BandejaEmpresa =>
  ({ id: 'e1', nombre: 'Carpintería Inventada S.L.', items: { recibidas: [], libros: [], bancosConfirmar: [], ...items }, fallos: {} })
const L = (o: Partial<LeidoCliente> = {}): LeidoCliente => ({ pendientes: P(), hecho: null, bandeja: bandeja(), ...o })
const empresa = (id: string): EmpresaResumen => ({ id, nombre: id, razonSocial: null, nif: null, completa: true, pasoAlta: null, tieneDireccion: true })

describe('de la ficha del CRM a su contabilidad', () => {
  it('la empresa de su fila, si es de esta cuenta', () => {
    expect(contabilidadDe({ company_id: 'e1' }, [empresa('e0'), empresa('e1')])).toEqual({ que: 'empresa', empresa: empresa('e1') })
  })
  it('sin fila, sin contabilidad y en otra cuenta se distinguen: nunca pasan por «nada pendiente»', () => {
    expect(contabilidadDe(null, [empresa('e1')]).que).toBe('sin_unir')
    expect(contabilidadDe({ company_id: null }, [empresa('e1')]).que).toBe('sin_contabilidad')
    expect(contabilidadDe({ company_id: 'ajena' }, [empresa('e1')])).toEqual({ que: 'otra_cuenta', companyId: 'ajena' })
  })
  it('en otra cuenta tuya se puede entrar; si no es tuya, no', () => {
    const cuenta = { account_id: 'c2', nombre: 'Cuenta Inventada', slug: null, logo: null, rol: 'admin', solo_sumied: true, activa: false,
      sociedades: [{ id: 'ajena', nombre: 'Taller Inventado S.L.', razon_social: null, color: null, logo: null }] }
    expect(cuentaDeLaEmpresa([cuenta], 'ajena')?.account_id).toBe('c2')
    expect(cuentaDeLaEmpresa([cuenta], 'otra')).toBeNull()
  })
})

describe('lo que espera tu sí', () => {
  it('lo que se aprueba sale de la Bandeja; «Aprobar N» lleva solo lo listo', () => {
    const { filas } = filasDelCliente(L({ bandeja: bandeja({ recibidas: [item('recibidas', '1', true), item('recibidas', '2', true), item('recibidas', '3', false)] }) }))
    expect(filas).toHaveLength(1)
    expect(filas[0]).toMatchObject({ clave: 'recibidas', numero: 3, tono: 'accion', tipo: 'recibidas', quien: '2 listas para aprobar; 1 factura para mirar tú' })
    expect(filas[0].listas.map((x) => x.id)).toEqual(['1', '2'])
  })
  it('lo ya aprobado en la pantalla (fuera) deja de contarse', () => {
    const l = L({ bandeja: bandeja({ libros: [item('libros', 'a', true), item('libros', 'b', true)] }) })
    expect(filasDelCliente(l, new Set(['libros:a'])).filas[0].numero).toBe(1)
    expect(filasDelCliente(l, new Set(['libros:a', 'libros:b'])).filas).toEqual([])
  })
  it('sin nada listo se ve igual (regla 7), sin «Aprobar»', () => {
    expect(filasDelCliente(L({ bandeja: bandeja({ bancosConfirmar: [item('bancosConfirmar', 'm', false)] }) })).filas[0]).toMatchObject({ numero: 1, tono: 'duda', listas: [] })
  })
  it('lo que necesita a la persona sale de conta_pendientes, y las compras dicen que son de toda la cuenta', () => {
    const { filas } = filasDelCliente(L({ pendientes: P({ facturasPorAclarar: 2, comprasDecidir: 5 }) }))
    expect(filas.map((f) => f.clave)).toEqual(['compras', 'aclarar'])
    expect(filas[0].quien).toContain('de toda la cuenta')
    expect(filas.every((f) => f.tipo === null && f.listas.length === 0)).toBe(true)
  })
  it('lo que no se ha podido leer no se esconde: se nombra', () => {
    const r = filasDelCliente(L({ pendientes: null, bandeja: bandeja({ libros: null }) }))
    expect(r.filas).toEqual([])
    expect(r.sinLeer).toContain('asientos propuestos')
    expect(r.sinLeer).toContain('facturas por aclarar')
  })
})

describe('aprobar con su rato para deshacer, entrando y saliendo de la pestaña', () => {
  const hacer = vi.fn<(tipo: string, xs: ItemBandeja[]) => Promise<Resultado>>()
  const abrir = () => {
    const c = abrirCola(hacer, (e) => { p.e = e })
    const p: { c: typeof c; e: EstadoAprobar } = { c, e: c.inicial }
    return p
  }
  const x = item('libros', 'z', true)
  beforeEach(() => { vi.useFakeTimers(); hacer.mockReset() })
  afterEach(() => { vi.useRealTimers() })

  it('deshacer a tiempo no aprueba nada y lo devuelve', async () => {
    const p = abrir()
    p.c.aprobar('libros', [x])
    expect(p.e.fuera.has(x.clave)).toBe(true)
    p.c.deshacer(p.e.aviso!.deshacer!)
    await vi.advanceTimersByTimeAsync(ESPERA_DESHACER * 2)
    expect(hacer).not.toHaveBeenCalled()
    expect(p.e.fuera.size).toBe(0)
    expect(p.e.aviso!.texto).toBe('Deshecho: 1 asiento vuelve sin tocar.')
    p.c.salir()
  })
  it('pasado el rato se aprueba una vez, se dice y ya no se puede deshacer', async () => {
    hacer.mockResolvedValue({ bien: [{ clave: x.clave, texto: 'Validado «Cosa z»' }], mal: [] })
    const p = abrir()
    p.c.aprobar('libros', [x])
    await vi.advanceTimersByTimeAsync(ESPERA_DESHACER)
    expect(p.e.esperando.size).toBe(0)
    expect(p.e.aviso).toEqual({ texto: 'Validado «Cosa z»', tono: 'ok' })
    p.c.salir()
    expect(hacer).toHaveBeenCalledTimes(1)
  })
  it('al salir se hace en el momento; al volver no sale otra vez, y si falla vuelve con su porqué', async () => {
    let acabar: (r: Resultado) => void = () => {}
    hacer.mockReturnValue(new Promise((ok) => { acabar = ok }))
    const p = abrir()
    p.c.aprobar('libros', [x])
    p.c.salir()
    expect(hacer).toHaveBeenCalledTimes(1)
    const otra = abrir()
    expect(otra.e.fuera.has(x.clave)).toBe(true)
    acabar({ bien: [], mal: [{ clave: x.clave, nombre: x.titulo, porque: 'Periodo cerrado' }] })
    await vi.advanceTimersByTimeAsync(0)
    expect(otra.e.fuera.has(x.clave)).toBe(false)
    expect(otra.e.aviso).toMatchObject({ tono: 'falta' })
    expect(otra.e.aviso!.texto).toContain('Periodo cerrado')
    otra.c.salir()
    expect(abrir().e.fuera.size).toBe(0)
  })
})
