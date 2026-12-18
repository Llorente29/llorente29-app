// T1 · Plantillas del CRM (pestaña Tareas): el núcleo puro de la pantalla. Datos inventados.
import { describe, it, expect } from 'vitest'
import {
  ATAJOS_PLAZO, PESTANAS, VISTAS, borradorDe, borradorVacio, esDeCobranza, fraseArchivada, fraseDePlazo, fraseDeUso, fraseGuardada, fraseTocada, ordenarPorUso,
  pasosDe, seLanza, validar, vistaDe,
  type PlantillaTarea,
} from '@/modules/conta/crm/plantillas/modelo'
import { PAGINAS_CRM_EN_MENU } from '@/modules/conta/crm/menu'

const base: PlantillaTarea = {
  id: 'p1', nombre: 'Alta de autónomo', sector: 'asesoria', titulo: 'Dar de alta', detalle: null, prioridad: 2, dias_vence: 5, estimado_min: 30,
  pide_aprobacion: true, etiquetas: ['alta', 'fiscal'], listas: [{ nombre: 'Papeles', puntos: ['DNI', 'IBAN'] }], subtareas: [{ titulo: 'Llamar', dias_vence: 1 }],
  creado_at: '2026-12-01T10:00:00Z', archivado_at: null,
}

describe('T1 · plantillas de tareas', () => {
  it('valida con las mismas reglas que la base', () => {
    expect(validar(borradorVacio())).toEqual({ ok: false, falta: 'Ponle un nombre a la plantilla.', campo: 'nombre' })
    expect(validar({ ...borradorVacio(), nombre: 'X' })).toEqual({ ok: false, falta: 'Escribe el título que tendrá la tarea.', campo: 'titulo' })
    expect(validar({ ...borradorVacio(), nombre: 'X', titulo: 'Y', diasVence: '4000' })).toMatchObject({ ok: false, campo: 'dias' })
    expect(validar({ ...borradorVacio(), nombre: 'X', titulo: 'Y', subtareas: [{ titulo: '', diasVence: '3' }] })).toMatchObject({ ok: false, campo: 'subtareas' })
    expect(validar({ ...borradorVacio(), nombre: 'X', titulo: 'Y', estimadoMin: '0' }).ok).toBe(false)
    expect(validar({ ...borradorVacio(), nombre: 'X', titulo: 'Y', diasVence: 'abc' }).ok).toBe(false)
    expect(validar({ ...borradorVacio(), nombre: 'X'.repeat(121), titulo: 'Y' }).ok).toBe(false)
  })
  it('ida y vuelta del formulario: lo que se lee es lo que se guarda', () => {
    const v = validar(borradorDe(base))
    expect(v.ok && v.fila).toMatchObject({ nombre: 'Alta de autónomo', dias_vence: 5, estimado_min: 30, etiquetas: ['alta', 'fiscal'], listas: base.listas, subtareas: base.subtareas, detalle: null })
  })
  it('quita lo vacío y las etiquetas repetidas; una lista sin nombre falla', () => {
    const b = { ...borradorVacio(), nombre: 'X', titulo: 'Y', etiquetas: 'a, a, ,b', listas: [{ nombre: '', puntos: [''] }, { nombre: 'L', puntos: ['', 'p'] }], subtareas: [{ titulo: '', diasVence: '' }] }
    const v = validar(b)
    expect(v.ok && v.fila).toMatchObject({ etiquetas: ['a', 'b'], listas: [{ nombre: 'L', puntos: ['p'] }], subtareas: [] })
    expect(validar({ ...b, listas: [{ nombre: '', puntos: ['p'] }] }).ok).toBe(false)
  })
  it('regla 7: se ven todas, por uso; a igual uso, la usada más tarde y luego el nombre', () => {
    const o = ordenarPorUso([
      { nombre: 'B', uso: 0, ultimoUso: null }, { nombre: 'A', uso: 0, ultimoUso: null }, { nombre: 'C', uso: 7, ultimoUso: '2026-12-01' }, { nombre: 'D', uso: 7, ultimoUso: '2026-12-10' },
    ])
    expect(o.map((x) => x.nombre)).toEqual(['D', 'C', 'A', 'B'])
    expect(o).toHaveLength(4)
  })
  it('«La usa Cobranza»: la del ajuste; sin ajuste, la que se llama como la de serie y no está archivada', () => {
    const co = { id: 'c1', nombre: 'Cobranza fin de mes', archivado_at: null }
    expect(esDeCobranza(co, null)).toBe(true)
    expect(esDeCobranza(co, 'otra')).toBe(false)
    expect(esDeCobranza({ id: 'otra', nombre: 'Mi cobranza', archivado_at: null }, 'otra')).toBe(true)
    expect(esDeCobranza({ ...co, archivado_at: 'x' }, null)).toBe(false)
    expect(esDeCobranza(base, null)).toBe(false)
  })
  it('regla 8: las frases dicen lo que se hizo, con contenido', () => {
    expect(fraseGuardada(true, 'Alta', 3)).toBe('Plantilla creada: «Alta», con 3 pasos.')
    expect(fraseGuardada(false, 'Alta', 1)).toBe('Plantilla guardada: «Alta», con 1 paso.')
    expect(fraseArchivada('Alta', 12)).toContain('Las 12 tareas ya creadas')
    expect(fraseArchivada('Alta', 0)).toContain('Aún no se había usado')
    expect(fraseDeUso(0)).toBe('Sin usar todavía'); expect(fraseDePlazo(0)).toBe('El mismo día'); expect(fraseDePlazo(null)).toBe('Sin plazo')
    expect(pasosDe(base)).toBe(3)
  })
  it('está en el menú del CRM, con su dirección', () => {
    expect(PAGINAS_CRM_EN_MENU.find((p) => p.id === 'plantillas')).toMatchObject({ etiqueta: 'Plantillas', ruta: 'crm/plantillas', prefijos: ['crm/plantillas'] })
  })

  // T1b · igualada a la maqueta
  it('T1b · el submenú tiene las seis vistas de la maqueta, en su orden, y solo la biblioteca existe', () => {
    expect(VISTAS.map((v) => v.id)).toEqual(['biblioteca', 'editor', 'serie', 'mercado', 'respuesta', 'medidas'])
    expect(VISTAS.map((v) => v.et)).toEqual(['Biblioteca', 'Editor de proceso', 'De serie', 'Mercado', 'Respuesta', 'Medidas'])
    expect(VISTAS.map((v) => v.color)).toEqual(['azul', 'violeta', 'ambar', 'indigo', 'turquesa', 'rosa'])
    expect(VISTAS.filter((v) => !v.llegada).map((v) => v.id)).toEqual(['biblioteca'])
    // Lo que no existe dice qué llegará y con qué entrega: nunca un «Pronto» vacío.
    for (const v of VISTAS.filter((x) => x.llegada)) expect(v.llegada!.traera.length).toBeGreaterThan(0)
    expect(vistaDe('mercado').id).toBe('mercado'); expect(vistaDe(null).id).toBe('biblioteca'); expect(vistaDe('nada').id).toBe('biblioteca')
  })
  it('T1b · las pestañas de la biblioteca: cinco, y solo Tareas existe', () => {
    expect(PESTANAS.map((p) => p.et)).toEqual(['Procesos', 'Tareas', 'Respuestas', 'Documentos', 'Sugerencias'])
    expect(PESTANAS.filter((p) => !p.llegada).map((p) => p.id)).toEqual(['tareas'])
  })
  it('T1b · «Se lanza»: la de cobranza, cada mes; las demás, desde Nueva tarea', () => {
    expect(seLanza({ laUsaCobranza: true }).map((c) => c.texto)).toEqual(['Cada mes', 'La usa Cobranza'])
    expect(seLanza({ laUsaCobranza: false }).map((c) => c.texto)).toEqual(['Desde Nueva tarea'])
  })
  it('T1b · «Tocada»: hoy, día y mes, o con año si es de otro año (hora de Madrid)', () => {
    const ahora = new Date('2026-12-18T10:00:00Z')
    expect(fraseTocada('2026-12-18T08:00:00Z', ahora)).toBe('Creada hoy')
    expect(fraseTocada('2026-12-02T08:00:00Z', ahora)).toBe('Creada 02/12')
    expect(fraseTocada('2025-11-20T08:00:00Z', ahora)).toBe('Creada 20/11/2025')
    // 23:30 UTC del 17/12 ya es 00:30 del 18/12 en Madrid: es hoy.
    expect(fraseTocada('2026-12-17T23:30:00Z', ahora)).toBe('Creada hoy')
  })
  it('T1b · los atajos de plazo valen lo que se teclea y todos pasan la validación', () => {
    for (const a of ATAJOS_PLAZO) expect(validar({ ...borradorVacio(), nombre: 'X', titulo: 'Y', diasVence: a.v }).ok).toBe(true)
  })
})
