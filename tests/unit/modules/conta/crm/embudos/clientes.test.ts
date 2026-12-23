// tests/unit/modules/conta/crm/embudos/clientes.test.ts · EMB2 · «Clientes nuevos»: las cuentas de la pantalla. Datos inventados.
import { describe, expect, it } from 'vitest'
import type { Actividad } from '@/modules/conta/crm/modelo'
import {
  colorDePaso, columnasClientes, contrasteConBlanco, dejaWhatsApp, encaja, esDe, eur, filtrarClientes, historialDe, leerImporte, origenDe, porDiaClientes, porLoSiguiente, todosClientes,
  type Campo, type Prospecto,
} from '@/modules/conta/crm/embudos/clientes/modelo'

const AHORA = new Date('2026-12-23T10:00:00Z') // miércoles
const hace = (d: number) => new Date(AHORA.getTime() - d * 86_400_000).toISOString()
const paso = (clave: string, orden: number, dias_max: number | null, cierre: 'ganado' | 'perdido' | null = null) => ({ id: clave, clave, nombre: clave, orden, dias_max, cierre })
const PASOS = [paso('pagado', 5, null, 'ganado'), paso('nuevos', 1, 1), paso('propuesta', 3, 5)]
const CAMPOS: Campo[] = [
  { clave: 'servicio', nombre: 'Servicio', tipo: 'lista', opciones: { opciones: [{ clave: 'renta', nombre: 'Renta', precio: 78.65 }] } },
  { clave: 'canal', nombre: 'Canal', tipo: 'lista', opciones: { opciones: [{ clave: 'web', nombre: 'Web' }] } },
]
const f = (id: string, paso_id: string | null, dias: number, x: Partial<Prospecto> = {}): Prospecto => ({
  id, titulo: id, paso_id, paso_desde: hace(dias), creado_at: hace(dias), actualizado_at: hace(0), responsable_id: 'u1', party_id: null, telefono: null, correo: null, nif: null, importe: null,
  origen: 'pantalla', datos: {}, externo_crm: null, externo_url: null, ...x })
const tarea = (registro_id: string, vence_at: string | null) => ({ id: `t-${registro_id}`, registro_id, titulo: `Llamar a ${registro_id}`, responsable_id: 'u1', vence_at })
const FICHAS = [
  f('Panadería Inventada', 'nuevos', 0, { importe: '1000.00', telefono: '+34600000101', correo: 'hola@ejemplo.invalid' }), f('Óptica Ficticia', 'nuevos', 3, { importe: 78.65, datos: { servicio: 'renta', canal: 'web' }, responsable_id: null }),
  f('Bar de Mentira', 'propuesta', 2), f('Gimnasio Ficticio', 'pagado', 40, { importe: 500 }), f('Sin sitio', null, 2),
]
const cols = columnasClientes(PASOS, FICHAS, [tarea('Panadería Inventada', '2026-12-23T17:00:00Z'), tarea('Óptica Ficticia', '2026-12-20T17:00:00Z')], new Set(['Bar de Mentira']), CAMPOS, AHORA)
const uno = (n: string) => todosClientes(cols).find((t) => t.nombre === n)!

describe('las columnas', () => {
  it('van en orden, con los cerrados al final y lo que no tiene paso delante: nadie desaparece', () => {
    expect(cols.map((c) => [c.paso.clave, c.tarjetas.length, c.totalCent])).toEqual([['sin_paso', 1, 0], ['nuevos', 2, 107865], ['propuesta', 1, 0], ['pagado', 1, 50000]])
    expect(columnasClientes(PASOS, FICHAS.slice(0, 1), [], new Set(), CAMPOS, AHORA)[0].paso.clave).toBe('nuevos')
  })
  it('cada tarjeta dice su tipo, su origen, si está parada y si espera contestación', () => {
    expect(uno('Óptica Ficticia')).toMatchObject({ tipo: 'Renta', origen: 'Web', parada: true, importe: '78,65 €', sinContestar: false })
    expect(uno('Bar de Mentira')).toMatchObject({ tipo: null, origen: 'A mano', parada: false, importe: null, sinContestar: true, tarea: null })
    expect(uno('Gimnasio Ficticio').parada).toBe(false)
  })
  it('sin haber leído las tareas no dice que no haya ninguna', () => {
    const t = todosClientes(columnasClientes(PASOS, FICHAS, undefined, new Set(), CAMPOS, AHORA))
    expect(t.every((x) => x.tarea === undefined)).toBe(true)
    expect(t.some((x) => esDe('nada', x, 'u1'))).toBe(false)
  })
})

describe('buscar y filtrar', () => {
  it('por nombre sin tildes, por correo, por tipo y por teléfono con o sin espacios', () => {
    expect(encaja(uno('Óptica Ficticia'), 'optica')).toBe(true)
    expect(encaja(uno('Óptica Ficticia'), 'renta')).toBe(true)
    expect(encaja(uno('Panadería Inventada'), 'HOLA@')).toBe(true)
    expect(encaja(uno('Panadería Inventada'), '600 000 101')).toBe(true)
    expect(encaja(uno('Panadería Inventada'), '600 999')).toBe(false)
  })
  it('los filtros de un clic solo cuentan los abiertos, y los totales son de lo que se ve', () => {
    const n = (a: Parameters<typeof esDe>[0]) => todosClientes(cols).filter((t) => esDe(a, t, 'u1')).map((t) => t.nombre)
    expect(n('vencidas')).toEqual(['Óptica Ficticia'])
    expect(n('nada')).toEqual(['Sin sitio', 'Bar de Mentira'])
    expect(n('sin_contestar')).toEqual(['Bar de Mentira'])
    expect(n('parados')).toEqual(['Óptica Ficticia'])
    expect(n('mios')).toEqual(['Sin sitio', 'Panadería Inventada', 'Bar de Mentira'])
    expect(filtrarClientes(cols, { texto: '', aparte: 'vencidas' }, 'u1').map((c) => c.totalCent)).toEqual([0, 7865, 0, 0])
  })
})

describe('por lo siguiente que toca', () => {
  it('reparte los abiertos por la fecha de su tarea, y al final los que no tienen nada', () => {
    const p = porLoSiguiente(cols, AHORA)
    expect(p.map((c) => [c.clave, c.tarjetas.map((t) => t.nombre)])).toEqual([
      ['vencidas', ['Óptica Ficticia']], ['hoy', ['Panadería Inventada']], ['manana', []], ['semana', []], ['proxima', []], ['despues', []], ['nada', ['Sin sitio', 'Bar de Mentira']]])
    expect(p.find((c) => c.clave === 'manana')!.dia).toBe('2026-12-24')
    expect([p[0].dia, p.at(-1)!.dia]).toEqual([undefined, undefined])
  })
  it('en el calendario, cada uno en su día de Madrid', () => {
    const tarde = columnasClientes(PASOS, FICHAS.slice(0, 1), [tarea('Panadería Inventada', '2026-12-23T23:30:00Z')], new Set(), CAMPOS, AHORA)
    expect([...porDiaClientes(tarde).keys()]).toEqual(['2026-12-24'])
  })
})

describe('importes, colores y WhatsApp', () => {
  it('lee lo que se escribe en España y no inventa', () => {
    expect(['1.200', '48,40', '1.234,5', '3600', ' 90 € ', '48.4', ''].map(leerImporte)).toEqual([1200, 48.4, 1234.5, 3600, 90, 48.4, null])
    expect(['mucho', '1.2.3', '-5', '1,234,5'].map(leerImporte)).toEqual([NaN, NaN, NaN, NaN])
    expect([eur(120000), eur(4840)]).toEqual(['1.200 €', '48,40 €'])
  })
  it('el nombre del paso siempre se lee en blanco, tenga el color que tenga', () => {
    for (const color of ['#D97706', '#ffffff', '#FDE68A', '#1E63C9', null, 'rojo']) expect(contrasteConBlanco(colorDePaso({ cierre: null, color }, 3))).toBeGreaterThanOrEqual(4.5)
    expect(colorDePaso({ cierre: null, color: '#1E63C9' }, 0)).toBe('#1E63C9')
  })
  it('WhatsApp solo deja escribir en las 24 horas siguientes a su mensaje', () => {
    expect([hace(0.5), hace(1.1), null].map((x) => dejaWhatsApp(x, AHORA))).toEqual([true, false, false])
  })
  it('un origen que no se conoce se enseña tal cual', () => { expect(origenDe({ origen: 'feria', datos: null }, CAMPOS)).toBe('feria') })
})

describe('el historial', () => {
  const a = (tipo: Actividad['tipo'], datos: Record<string, unknown>, x: Partial<Actividad> = {}): Actividad => ({ id: tipo, registro_id: 'r', tipo, datos, origen: 'pantalla', autor_id: 'u1', regla_id: null, at: hace(1), ...x })
  const n = { pasos: PASOS, campos: CAMPOS, persona: (u: string) => (u === 'u1' ? 'Eva Inventada' : 'Ana Ejemplo') }
  it('dice los cambios en frases, con los nombres y no con las claves', () => {
    const [paso_, campos, bitrix] = historialDe([
      a('cambio', { cambios: { paso_id: { antes: 'nuevos', despues: 'propuesta' }, importe: { antes: null, despues: 1200 } } }),
      a('cambio', { cambios: { 'datos.servicio': { despues: 'renta' }, responsable_id: { despues: 'u2' }, telefono: { despues: null } } }),
      a('cambio', { cambios: { externo_url: { despues: 'x' } } }, { origen: 'copia_bitrix', autor_id: null }),
    ], n)
    expect(paso_).toMatchObject({ icono: 'paso', titulo: 'Pasa a «propuesta»', texto: 'Importe: 1.200 €', quien: 'Eva Inventada' })
    expect(campos.titulo).toBe('Servicio: Renta · Quién lo lleva: Ana Ejemplo · Teléfono: vacío')
    expect(bitrix).toMatchObject({ titulo: 'Datos al día', quien: 'Bitrix24' })
  })
  it('las llamadas, notas y mensajes son conversación; lo demás, cambios', () => {
    const h = historialDe([a('llamada', { texto: 'Quieren empezar en enero' }), a('nota', { texto: 'Ojo' }), a('wa_entrada', { texto: 'Hola' }), a('tarea', { accion: 'creada', titulo: 'Llamar' }), a('sistema', { accion: 'creada' })], n)
    expect(h.map((x) => [x.icono, x.clase, x.titulo, x.texto])).toEqual([['llamada', 'conversacion', 'Llamada', 'Quieren empezar en enero'], ['nota', 'conversacion', 'Nota', 'Ojo'],
      ['whatsapp', 'conversacion', 'WhatsApp recibido', 'Hola'], ['tarea', 'cambio', 'Tarea creada: Llamar', null], ['cambio', 'cambio', 'Entra en el embudo', null]])
  })
})
