// 26/12 · «Pedírselo al cliente»: qué se le escribe y qué pasa al enviarlo (nexo/pedir).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lineaDe, textoDelCorreo, tituloDeLaTarea, type QuePedir } from '@/modules/conta/nexo/pedir/pedirCliente'

const doble = vi.hoisted(() => ({
  clienteDeLaEmpresa: vi.fn(), leerDocumentos: vi.fn(), leerDestinoRespuesta: vi.fn(), mandarCorreo: vi.fn(), crearTareaDelCliente: vi.fn(),
}))
vi.mock('@/modules/conta/services/fichaClienteService', () => ({ clienteDeLaEmpresa: doble.clienteDeLaEmpresa }))
vi.mock('@/modules/conta/crm/clientes/ficha/apiDocumentos', () => ({ leerDocumentos: doble.leerDocumentos }))
vi.mock('@/modules/conta/crm/clientes/ficha/api', () => ({ crearTareaDelCliente: doble.crearTareaDelCliente }))
vi.mock('@/modules/conta/crm/embudos/clientes/api', () => ({ mandarCorreo: doble.mandarCorreo }))
vi.mock('@/modules/conta/crm/tareas/api', () => ({ leerDestinoRespuesta: doble.leerDestinoRespuesta }))
import { aQuienSeLePide, pedirAlCliente } from '@/modules/conta/nexo/pedir/pedirClienteService'

const banco: QuePedir = { tipo: 'movimiento', concepto: 'RECIBO SUMINISTROS INVENTADOS', importe: -1234.5, fecha: '2026-12-03' }

describe('lo que se le escribe', () => {
  it('dice de qué se habla, con la fecha y la cifra sin el signo del banco', () => {
    const l = lineaDe(banco)
    expect(l).toContain('RECIBO SUMINISTROS INVENTADOS · 03/12/2026 · ')
    expect(l).toContain('1.234,50')
    expect(l).not.toContain('-')
    expect(textoDelCorreo(banco, 'Empresa Inventada SL').texto).toContain(l)
    expect(textoDelCorreo(banco, 'Empresa Inventada SL').asunto).toContain('Empresa Inventada SL')
  })
  it('lo que no se sabe no sale', () => {
    expect(lineaDe({ tipo: 'factura', proveedor: 'Proveedor Inventado', numero: null, importe: null, fecha: null })).toBe('Proveedor Inventado')
    expect(lineaDe({ tipo: 'documento', nombre: null, fecha: null })).toBe('Documento sin nombre')
  })
  it('el título de la tarea cabe en la base', () => {
    expect(tituloDeLaTarea({ ...banco, concepto: 'x'.repeat(400) } as QuePedir)).toHaveLength(200)
  })
})

describe('a quién y el envío', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    doble.clienteDeLaEmpresa.mockResolvedValue({ party_id: 'p1' })
    doble.leerDocumentos.mockResolvedValue({ registro_id: 'r1' })
    doble.leerDestinoRespuesta.mockResolvedValue({ contacto: 'cliente@ejemplo.es', puedes: true })
  })
  it('la dirección es la que usará el envío', async () => {
    expect(await aQuienSeLePide('c', 'e')).toEqual({ hay: true, party: 'p1', registro: 'r1', para: 'cliente@ejemplo.es' })
    expect(doble.clienteDeLaEmpresa).toHaveBeenCalledWith('c', 'e')
  })
  it('sin ficha, sin correo o con la conversación de otro, dice por qué', async () => {
    doble.leerDestinoRespuesta.mockResolvedValueOnce({ contacto: 'cliente@ejemplo.es', puedes: false })
    expect(await aQuienSeLePide('c', 'e')).toMatchObject({ hay: false, porque: 'la_lleva_otro', party: 'p1' })
    doble.leerDocumentos.mockResolvedValueOnce({ registro_id: null })
    expect(await aQuienSeLePide('c', 'e')).toMatchObject({ hay: false, porque: 'sin_correo' })
    doble.clienteDeLaEmpresa.mockResolvedValueOnce(null)
    expect(await aQuienSeLePide('c', 'e')).toMatchObject({ hay: false, porque: 'sin_ficha', party: null })
  })
  const d = { hay: true, party: 'p1', registro: 'r1', para: 'cliente@ejemplo.es' } as const
  const p = { asunto: ' Hola ', texto: 'Texto', recordar: '2026-12-30', tarea: 'Falta', yo: 'u1' }
  it('manda el correo una vez y cuelga la tarea de su ficha', async () => {
    expect(await pedirAlCliente('c', d, p)).toEqual({ tareaFallida: null })
    expect(doble.mandarCorreo).toHaveBeenCalledExactlyOnceWith('r1', 'Texto', 'Hola')
    expect(doble.crearTareaDelCliente).toHaveBeenCalledWith('c', 'p1', expect.objectContaining({ titulo: 'Falta', responsable_id: 'u1', vence_at: expect.any(String) }))
  })
  it('si la tarea falla, el correo ya ha salido y se dice; si falla el correo, no hay tarea', async () => {
    doble.crearTareaDelCliente.mockRejectedValueOnce(new Error('sin permiso'))
    expect(await pedirAlCliente('c', d, p)).toEqual({ tareaFallida: 'sin permiso' })
    doble.crearTareaDelCliente.mockClear()
    doble.mandarCorreo.mockRejectedValueOnce(new Error('Conecta primero tu correo'))
    await expect(pedirAlCliente('c', d, p)).rejects.toThrow('Conecta primero tu correo')
    expect(doble.crearTareaDelCliente).not.toHaveBeenCalled()
  })
  it('sin fecha no hay tarea', async () => {
    await pedirAlCliente('c', d, { ...p, recordar: '' })
    expect(doble.crearTareaDelCliente).not.toHaveBeenCalled()
  })
})
