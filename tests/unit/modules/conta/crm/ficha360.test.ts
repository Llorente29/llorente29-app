// tests/unit/modules/conta/crm/ficha360.test.ts
//
// CRM23 · La ficha 360 del cliente: el núcleo puro (src/modules/conta/crm/clientes/ficha/modelo.ts). Las formas de los
// datos son las de la base, medidas el 14/12 (conta_crm_fuente, conta_crm_actividad con sus tipos reales: correo_entrada,
// correo_salida, wa_salida con plantilla, tarea creada/hecha, sistema de copia_bitrix y cambio de paso_id). Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  cifras, claveDeRegistro, contarMomentos, datosClave, embudosDelCliente, haceCuanto, lineaDeTiempo, momentoDe, momentoDeNota, nombreDeTipo, notaFijada,
  porDias, PROXIMAMENTE, relaciones, resumenCrm, type FilaActividad, type FilaFuente, type FilaNota, type FilaRegistro,
} from '@/modules/conta/crm/clientes/ficha/modelo'
import { origenDelPrecio } from '@/modules/conta/crm/clientes/ficha/cobros'

const fuente = (x: Partial<FilaFuente>): FilaFuente => ({
  tipo: 'company', externo_id: '1', nombre: null, nif: null, correo: null, telefono: null, url: null, como: 'nif', visto_at: null, creado_externo: null,
  borrado_externo_at: null, ...x,
})
const act = (x: Partial<FilaActividad>): FilaActividad => ({ id: 'a', registro_id: 'r1', tipo: 'nota', origen: null, datos: {}, at: '2026-12-14T10:00:00Z', ...x })
const reg = (x: Partial<FilaRegistro>): FilaRegistro => ({
  id: 'r1', externo_id: 'deal:1', externo_url: null, titulo: 'Renta 2025', importe: null, paso_desde: null, creado_at: '2026-01-01T00:00:00Z', archivado_at: null,
  embudo: { nombre: 'Rentas' }, paso: { nombre: 'En proceso', orden: 3, cierre: null }, ...x,
})

describe('las fichas del CRM externo', () => {
  it('nombra cada tipo, y los procesos sin nombre con su número', () => {
    expect(nombreDeTipo('company')).toBe('Empresa')
    expect(nombreDeTipo('deal', true)).toBe('Negociaciones')
    expect(nombreDeTipo('t1032')).toBe('Renta')
    expect(nombreDeTipo('t176')).toBe('Proceso 176')
  })
  it('la clave del registro copiado es «tipo:id», como la guarda conta_crm_registro', () => {
    expect(claveDeRegistro({ tipo: 'deal', externo_id: '3' })).toBe('deal:3')
  })
  it('cuenta por tipo y no esconde las borradas en Bitrix24', () => {
    const r = resumenCrm([fuente({ tipo: 'deal', externo_id: '1' }), fuente({ tipo: 'company' }), fuente({ tipo: 'deal', externo_id: '2', borrado_externo_at: '2026-12-01T00:00:00Z' })])
    expect(r.map((x) => x.tipo)).toEqual(['company', 'deal'])
    expect(r[1]).toMatchObject({ cuantas: 1, borradas: 1, etiqueta: 'Negociaciones' })
  })
})

describe('datos clave', () => {
  it('el NIF del cliente manda; teléfonos y correos sin repetir, primero los de la empresa', () => {
    const d = datosClave({ id: 'p', name: 'X', tax_id: 'B00000000', archived_at: null, created_at: null, source: null }, [
      fuente({ tipo: 'contact', externo_id: '9', telefono: '600 000 222' }),
      fuente({ tipo: 'company', telefono: '600000111', correo: 'hola@ejemplo.es', url: 'https://crm/1' }),
      fuente({ tipo: 'contact', externo_id: '8', telefono: '600 000 111' }),
    ])
    expect(d.nif).toBe('B00000000')
    expect(d.telefonos).toEqual(['600000111', '600 000 222'])
    expect(d.correos).toEqual(['hola@ejemplo.es'])
    expect(d.enlaceCrm).toBe('https://crm/1')
  })
})

describe('relaciones', () => {
  it('sus contactos y las otras fichas (relación o duplicado), con el nombre de la otra', () => {
    const r = relaciones('p1', [fuente({ tipo: 'contact', externo_id: '5', nombre: 'Persona Uno', telefono: '600000000' })], [
      { id: 'd1', clase: 'relacion', a_party: 'p1', b_party: 'p2', motivo: 'Mismo teléfono', papel: 'familia' },
      { id: 'd2', clase: 'confirmar', a_party: 'p3', b_party: 'p1', motivo: 'Mismo nombre', papel: null },
    ], new Map([['p2', 'Otra Ficha'], ['p3', 'Tercera']]))
    expect(r.map((x) => [x.nombre, x.papel])).toEqual([['Persona Uno', 'Contacto'], ['Otra Ficha', 'Familia'], ['Tercera', 'Posible duplicado']])
    expect(r[2].otraFicha).toBe('p3')
  })
})

describe('embudos', () => {
  it('abiertos primero y los cerrados se quedan (no se esconden); los archivados no', () => {
    const e = embudosDelCliente([
      reg({ id: 'a', paso: { nombre: 'Ganada', orden: 9, cierre: 'ganado' }, creado_at: '2026-12-10T00:00:00Z' }),
      reg({ id: 'b', creado_at: '2026-01-01T00:00:00Z' }),
      reg({ id: 'c', archivado_at: '2026-12-01T00:00:00Z' }),
    ])
    expect(e.map((x) => x.id)).toEqual(['b', 'a'])
    expect(e[0].abierto).toBe(true)
  })
})

describe('la línea de tiempo', () => {
  const titulos = new Map([['r1', 'Rentas · Renta 2025']])
  it('pinta los tipos reales de conta_crm_actividad', () => {
    expect(momentoDe(act({ tipo: 'correo_entrada', datos: { de: 'cliente@ejemplo.es', asunto: 'Modelo 303' } }), titulos)).toMatchObject({ clase: 'conversacion', titulo: 'Correo recibido de cliente@ejemplo.es', texto: 'Modelo 303' })
    expect(momentoDe(act({ tipo: 'wa_salida', datos: { texto: null, plantilla: { nombre: 'hello_world' } } }), titulos).texto).toBe('Plantilla «hello_world»')
    expect(momentoDe(act({ tipo: 'tarea', datos: { accion: 'hecha', titulo: 'Contestar' } }), titulos)).toMatchObject({ clase: 'tarea', titulo: 'Tarea hecha: Contestar' })
    expect(momentoDe(act({ tipo: 'sistema', origen: 'copia_bitrix', datos: { accion: 'creada', titulo: 'Renta 2025' } }), titulos)).toMatchObject({ clase: 'crm', titulo: 'Creada en Bitrix24: Renta 2025' })
    expect(momentoDe(act({ tipo: 'cambio', origen: 'copia_bitrix', datos: { cambios: { paso_id: {} } } }), titulos)).toMatchObject({ clase: 'crm', titulo: 'Cambio en Bitrix24: el paso', de: 'Rentas · Renta 2025' })
  })
  it('lo que no sabe pintar sale igual, con su tipo', () => {
    expect(momentoDe(act({ tipo: 'llamada_rara' }), titulos)).toMatchObject({ clase: 'cambio', titulo: 'llamada_rara' })
  })
  it('ordena de lo más nuevo a lo más viejo, cuenta por clase y agrupa por día de Madrid', () => {
    const ms = lineaDeTiempo([
      act({ id: '1', at: '2026-12-13T22:30:00Z', tipo: 'correo_salida' }), // 23:30 en Madrid del 13
      act({ id: '2', at: '2026-12-14T08:00:00Z', tipo: 'tarea', datos: { accion: 'creada', titulo: 'x' } }),
      act({ id: '3', at: '2026-12-13T23:30:00Z', tipo: 'nota' }), // 00:30 del 14 en Madrid
    ], [reg({})])
    expect(ms.map((m) => m.id)).toEqual(['2', '3', '1'])
    expect(contarMomentos(ms)).toEqual({ todo: 3, conversacion: 2, nota: 0, tarea: 1, cobro: 0, documento: 0, crm: 0, cambio: 0 })
    const g = porDias(ms, new Date('2026-12-14T12:00:00Z'))
    expect(g.map((x) => [x.titulo, x.momentos.length])).toEqual([['Hoy', 2], ['Ayer', 1]])
  })
  it('hace cuánto, en días de Madrid', () => {
    const ahora = new Date('2026-12-14T12:00:00Z')
    expect(haceCuanto('2026-12-14T00:10:00Z', ahora)).toBe('hoy')
    expect(haceCuanto('2026-12-13T10:00:00Z', ahora)).toBe('ayer')
    expect(haceCuanto('2026-12-04T10:00:00Z', ahora)).toBe('hace 10 días')
    expect(haceCuanto(null, ahora)).toBeNull()
  })
})

// CRM24 · Las notas y llamadas de la ficha (conta_crm_cliente_nota) en la línea de tiempo.
const nota = (x: Partial<FilaNota>): FilaNota => ({ id: 'n1', tipo: 'nota', texto: 'Llamar a la socia, no al socio', fijada: false, autor_id: 'u1', creado_at: '2026-12-14T09:00:00Z', editado_at: null, ...x })

describe('escribir en la ficha: notas, llamadas y la fijada (CRM24)', () => {
  const autores = new Map([['u1', 'Marta']])
  it('una nota sale con quién la escribió; la de Sumied, sin persona; la cambiada lo dice', () => {
    expect(momentoDeNota(nota({}), autores)).toMatchObject({ id: 'n:n1', clase: 'nota', titulo: 'Nota de Marta', texto: 'Llamar a la socia, no al socio', nota: { id: 'n1', fijada: false } })
    expect(momentoDeNota(nota({ tipo: 'llamada', editado_at: '2026-12-14T10:00:00Z' }), autores).titulo).toBe('Llamada de Marta (cambiada)')
    expect(momentoDeNota(nota({ tipo: 'sistema', autor_id: 'u1', texto: 'Dado de alta en Sumied desde Bitrix24' }), autores).titulo).toBe('Sumied')
    expect(momentoDeNota(nota({ autor_id: 'u9' }), autores).titulo).toBe('Nota de Alguien del equipo')
  })
  it('se mezclan con la actividad por fecha, se cuentan aparte y la fijada se encuentra', () => {
    const ms = lineaDeTiempo([act({ id: 'a1', at: '2026-12-14T08:00:00Z', tipo: 'correo_entrada' })], [reg({})],
      [nota({ id: 'n1', creado_at: '2026-12-14T09:00:00Z' }), nota({ id: 'n2', creado_at: '2026-12-01T09:00:00Z', fijada: true })], autores)
    expect(ms.map((m) => m.id)).toEqual(['n:n1', 'a1', 'n:n2'])
    expect(contarMomentos(ms)).toMatchObject({ todo: 3, conversacion: 1, nota: 2 })
    expect(notaFijada(ms)?.id).toBe('n:n2')
    expect(notaFijada(ms.filter((m) => !m.nota?.fijada))).toBeNull()
  })
  it('una llamada cuenta como último contacto; una nota no', () => {
    const ahora = new Date('2026-12-14T12:00:00Z')
    const conLlamada = lineaDeTiempo([], [], [nota({ id: 'l', tipo: 'llamada', creado_at: '2026-12-10T09:00:00Z' })], autores)
    expect(cifras(null, [], conLlamada, [], [], ahora).ultimoContacto).toBe('2026-12-10T09:00:00Z')
    expect(cifras(null, [], lineaDeTiempo([], [], [nota({})], autores), [], [], ahora).ultimoContacto).toBeNull()
  })
  it('escribir y dar de alta ya no salen como «próximamente»', () => {
    expect(PROXIMAMENTE.map((p) => p.id)).not.toContain('escribir')
    expect(PROXIMAMENTE.map((p) => p.id)).not.toContain('alta')
  })
})

describe('lo que paga: de dónde sale el precio (G04)', () => {
  it('enlazado a la tarifa, propio, especial o sin precio', () => {
    expect(origenDelPrecio('Precio de tarifa · desde ene. 2026')?.texto).toBe('Tarifa')
    expect(origenDelPrecio('Precio de este cliente · desde ene. 2026')?.texto).toBe('Precio propio')
    expect(origenDelPrecio('Sin precio · desde ene. 2026')?.tono).toBe('rojo')
    expect(origenDelPrecio('3 trabajadores')).toBeNull()
  })
})
