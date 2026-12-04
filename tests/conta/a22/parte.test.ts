// tests/conta/a22/parte.test.ts
//
// A22 · El parte de cada mañana para la tarea de Bitrix24 (_shared/justificantes/parte.ts) y «Pedir la factura» (pedir.ts).
// Lo que se escribiría, tal cual: con el interruptor apagado es el ensayo; nada de esto llama a Bitrix24.

import { describe, expect, it } from 'vitest'
import { clasificar, resumir } from '../../../supabase/functions/_shared/justificantes/clasificar.ts'
import { comentarioDelDia, parteDelDia, puedeEscribir, textoDelPunto, TITULO_TAREA } from '../../../supabase/functions/_shared/justificantes/parte.ts'
import { borradorDeCorreo, sitioConocido } from '../../../supabase/functions/_shared/justificantes/pedir.ts'
import { MOVIMIENTOS, PROVEEDORES, RECIBIDAS } from './noviembre'

const HOY = '2026-12-04'

describe('1 · El parte del día', () => {
  const filas = clasificar({ movimientos: MOVIMIENTOS, recibidas: RECIBIDAS, proveedores: PROVEEDORES }, HOY)
  const resumen = resumir(filas, [], HOY)
  const tarea = { bitrixId: null, responsableId: null, empresa: 'EMPRESA DE PRUEBA' }

  it('el primer día: crea la tarea, un punto por cada pendiente y el comentario', () => {
    const p = parteDelDia({ dia: HOY, filas, resumen, anterior: null, tarea })
    // Los 77 pagos y 2 abonos sin pareja (la devolución de la DEH y la de Decathlon).
    expect(p.pendientes).toHaveLength(79)
    expect(p.nuevos).toHaveLength(79)
    expect(p.comentario).toBe('Hoy: 79 nuevos, 0 resueltos, quedan 79 · 20.678,83 €')
    expect(p.llamadas[0]).toMatchObject({ metodo: 'tasks.task.add', cuerpo: { fields: { TITLE: TITULO_TAREA, RESPONSIBLE_ID: '#RESPONSABLE' } } })
    expect(p.llamadas.filter((l) => l.metodo === 'task.checklistitem.add')).toHaveLength(79)
    expect(p.llamadas.at(-1)).toMatchObject({ metodo: 'task.commentitem.add', cuerpo: { TASKID: '#TAREA', FIELDS: { POST_MESSAGE: p.comentario } } })
  })
  it('al día siguiente: solo los nuevos, y los resueltos se marcan solos', () => {
    const ayer = parteDelDia({ dia: '2026-12-03', filas, resumen, anterior: null, tarea })
    const checklist = Object.fromEntries(ayer.pendientes.map((p, i) => [p.id, String(1000 + i)]))
    // Hoy: el primero se ha resuelto (le dicen «no lleva factura») y llega uno nuevo.
    const resuelto = ayer.pendientes[0].id
    const hoy = clasificar({ movimientos: [...MOVIMIENTOS, { id: 'nuevo', banco: 'b-caixa', fecha: '2026-12-03', importe: -12.5, concepto: 'PAPELERIA LUNA' }],
      recibidas: RECIBIDAS, proveedores: PROVEEDORES, decisiones: [{ mov: resuelto, motivo: 'Otro', quien: 'Prueba', el: HOY }] }, HOY)
    const p = parteDelDia({ dia: HOY, filas: hoy, resumen: resumir(hoy, [], HOY), anterior: { pendientes: ayer.pendientes, checklist }, tarea: { ...tarea, bitrixId: '55', responsableId: '7' } })
    expect(p.nuevos.map((x) => x.id)).toEqual(['nuevo'])
    expect(p.resueltos.map((x) => x.id)).toEqual([resuelto])
    expect(p.llamadas.map((l) => l.metodo)).toEqual(['task.checklistitem.add', 'task.checklistitem.complete', 'task.commentitem.add'])
    expect(p.llamadas[1].cuerpo).toEqual({ TASKID: '55', ITEMID: '1000' })
    expect(p.comentario).toMatch(/^Hoy: 1 nuevo, 1 resuelto, quedan 79 · /)
  })
  it('«Todo al día» cuando no queda nada', () => {
    expect(comentarioDelDia({ nuevos: 0, resueltos: 3, quedan: 0, importe: 0, alDia: true })).toBe('Todo al día')
  })
  it('el texto de cada punto: fecha · concepto · importe', () => {
    expect(textoDelPunto({ fecha: '2026-11-17', concepto: 'ANTHROPIC  CLAUDE', importe: -152.79 })).toBe('17/11/2026 · ANTHROPIC CLAUDE · −152,79 €')
  })
})

describe('2 · Las llaves para escribir en Bitrix24', () => {
  it('apagada de serie: ensayo, y dice por qué', () => {
    expect(puedeEscribir({ encendido: false, actualizarBitrix: true, hayClave: true, responsableId: '1' })).toEqual({ ok: false, porque: 'La tarea de Bitrix24 está apagada: es un ensayo. La enciende Julio.' })
    expect(puedeEscribir({ encendido: true, actualizarBitrix: false, hayClave: true, responsableId: '1' }).ok).toBe(false)
    expect(puedeEscribir({ encendido: true, actualizarBitrix: true, hayClave: false, responsableId: '1' }).ok).toBe(false)
    expect(puedeEscribir({ encendido: true, actualizarBitrix: true, hayClave: true, responsableId: null }).ok).toBe(false)
    expect(puedeEscribir({ encendido: true, actualizarBitrix: true, hayClave: true, responsableId: '1' })).toEqual({ ok: true })
  })
})

describe('3 · Pedir la factura', () => {
  it('Uber, Amazon y Repsol: su web', () => {
    expect(sitioConocido('UBER TRIP')?.nombre).toBe('Uber')
    expect(sitioConocido('WWW.AMAZON')?.nombre).toBe('Amazon')
    expect(sitioConocido('REPSOL WAYLET')?.nombre).toBe('Repsol')
    expect(sitioConocido('XAMACH')).toBeNull()
  })
  it('los demás: un borrador que no se envía solo', () => {
    const b = borradorDeCorreo({ fecha: '2026-11-03', concepto: 'XAMACH', importe: -60, correo: 'facturas@ejemplo.test', proveedor: 'XAMACH SL' }, 'EMPRESA DE PRUEBA', null)
    expect(b.para).toBe('facturas@ejemplo.test')
    expect(b.asunto).toBe('Factura del cargo de 60,00 € del 03/11/2026')
    expect(b.texto).toContain('con el concepto «XAMACH» y no tenemos su factura.')
    expect(b.enlace.startsWith('mailto:facturas%40ejemplo.test?subject=')).toBe(true)
  })
})
