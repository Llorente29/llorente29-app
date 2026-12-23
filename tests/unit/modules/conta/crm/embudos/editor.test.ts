// tests/unit/modules/conta/crm/embudos/editor.test.ts · EMB3 · Crear y cambiar un embudo: el borrador y lo que se guarda.
import { describe, expect, it } from 'vitest'
import {
  anadirPaso, automatizacionNueva, borradorDe, cuandoLoHace, embudoNuevo, faltaEn, formaDe, moverPaso, paraGuardar, problema, queHace, quitarPaso, refPaso, reglaDe, type Automatizacion, type Nombres,
} from '@/modules/conta/crm/embudos/clientes/editorModelo'
import type { Paso, Regla } from '@/modules/conta/crm/modelo'

const N: Nombres = { persona: () => 'Ana Ejemplo', paso: () => 'Borrador', campo: (c) => (c === 'importe' ? 'Importe' : c), valor: (_c, v) => v }
const auto = (x: Partial<Automatizacion>): Automatizacion => ({ ...automatizacionNueva(), titulo: 'Llamar', ...x })
const paso = (id: string, orden: number, cierre: Paso['cierre'] = null): Paso => ({ id, embudo_id: 'e', clave: id, nombre: id, orden, color: null, dias_max: cierre ? null : 3, cierre })
const regla = (id: string, x: Pick<Regla, 'disparador' | 'condiciones' | 'acciones'>): Regla => ({ id, objeto_id: 'o', nombre: id, activa: true, ...x } as Regla)

describe('una automatización', () => {
  it('va y vuelve de la base sin cambiar, en sus tres momentos y sus cinco acciones', () => {
    const todas = [auto({}), auto({ vence: null, para: 'u2' }), auto({ cuando: 'despues', dias: 5, que: 'avisar', titulo: '', texto: 'Ojo' }), auto({ cuando: 'sin_actividad', dias: 7, que: 'mover', titulo: '', paso: 'dos' }),
      auto({ que: 'asignar', titulo: '', persona: 'u2' }), auto({ que: 'cambiar_dato', titulo: '', campo: 'importe', valor: '48.40', si: [{ campo: 'nif', op: 'igual', valor: 'x' }] })]
    todas.push(auto({ vence: null, plantilla: 'pl1', participan: ['u2'], siguen: ['u3'] }))
    for (const f of todas) expect(formaDe(reglaDe(f, 'uno'), 'uno')).toEqual({ ...f, ...(f.cuando === 'entrar' && { dias: 3 }) })
  })
  it('la que tiene otra forma no se rellena: se queda como estaba', () => {
    expect(formaDe({ disparador: { tipo: 'entra_paso', paso_id: 'uno' }, condiciones: [], acciones: [{ tipo: 'esperar', dias: 2 }, { tipo: 'crear_tarea', titulo: 'x' }] }, 'uno')).toBeNull()
    expect(formaDe({ disparador: { tipo: 'entra_paso', paso_id: 'uno' }, condiciones: [], acciones: [{ tipo: 'crear_tarea', titulo: 'x' }, { tipo: 'crear_tarea', titulo: 'y' }] }, 'uno')).toBeNull()
  })
  it('se lee en una frase', () => {
    expect([queHace(auto({}), N), cuandoLoHace(auto({}), N)]).toEqual(['Llamar', 'Al entrar, para el mismo día, a quien lo lleve'])
    expect(cuandoLoHace(auto({ cuando: 'despues', dias: 1, vence: 2, si: [{ campo: 'importe', op: 'vacio' }] }), N)).toBe('A los 1 día, si sigue aquí, a 2 días, a quien lo lleve. Solo si Importe está vacío')
  })
  it('EMB4: con su lista, la frase dice cuántos puntos y, si no hay plazo puesto, el de la lista; sin lista no se manda nada de más', () => {
    const con = { ...N, lista: () => ({ texto: 'con 17 puntos', dias: 2 }) }
    expect(cuandoLoHace(auto({ plantilla: 'pl1', vence: null }), con)).toBe('Al entrar, a 2 días, a quien lo lleve, con 17 puntos')
    expect(cuandoLoHace(auto({ plantilla: 'pl1' }), con)).toBe('Al entrar, para el mismo día, a quien lo lleve, con 17 puntos')
    expect(cuandoLoHace(auto({ plantilla: 'pl1' }), N)).toContain('con su lista de puntos')
    expect(reglaDe(auto({}), 'uno').acciones).toEqual([{ tipo: 'crear_tarea', titulo: 'Llamar', dias_vence: 0, responsable: 'responsable' }])
    expect(reglaDe(auto({ plantilla: 'pl1', participan: ['u2'], siguen: ['u3'] }), 'uno').acciones[0]).toMatchObject({ plantilla_id: 'pl1', colaboradores: ['u2'], observadores: ['u3'] })
  })
  it('a medias no se guarda, y dice qué falta', () => {
    expect([faltaEn(auto({ titulo: ' ' }), 'uno'), faltaEn(auto({ que: 'mover', paso: 'uno' }), 'uno'), faltaEn(auto({ cuando: 'despues', dias: NaN }), 'uno'), faltaEn(auto({ que: 'cambiar_dato', campo: 'importe', valor: 'mucho' }), 'uno'), faltaEn(auto({}), 'uno')])
      .toEqual(['Escribe qué hay que hacer.', 'Ya está en ese paso: elige otro.', 'Los días van de 1 a 365.', 'El importe tiene que ser un número, por ejemplo 1200 o 48,40.', null])
  })
})

describe('el borrador', () => {
  it('uno nuevo solo pide el nombre, y ya pregunta el motivo al perder', () => {
    const b = embudoNuevo(null)
    expect(problema(b)?.texto).toBe('Ponle un nombre al embudo.')
    expect(problema({ ...b, nombre: 'Rentas' })).toBeNull()
    expect(b.pasos.at(-1)).toMatchObject({ cierre: 'perdido', exige: [{ campo: 'datos.motivo_perdida', modo: 'obligatorio' }] })
  })
  it('dos pasos con el mismo nombre no valen', () => {
    const b = { ...embudoNuevo(null), nombre: 'Rentas' }
    expect(problema({ ...b, pasos: b.pasos.map((p) => ({ ...p, nombre: 'Igual' })) })?.texto).toContain('Hay dos pasos')
  })
  it('los pasos nuevos entran antes de los que cierran, y ninguno los adelanta', () => {
    const { borrador, clave } = anadirPaso(embudoNuevo(null))
    expect(borrador.pasos.map((p) => p.cierre)).toEqual([null, null, null, 'ganado', 'perdido'])
    expect(moverPaso(borrador, clave, 1)).toBe(borrador)
    expect(moverPaso(borrador, clave, -1).pasos[1].clave).toBe(clave)
  })
  it('al quitar un paso, lo que llevaba a él lleva a su sustituto', () => {
    const b = borradorDe({ id: 'e', nombre: 'E' }, [paso('fin', 9, 'ganado'), paso('uno', 1), paso('dos', 2), paso('tres', 3)], [regla('r', reglaDe(auto({ que: 'mover', titulo: '', paso: 'dos' }), 'uno'))], null, () => '#64748b')
    expect(b.pasos.map((p) => p.id)).toEqual(['uno', 'dos', 'tres', 'fin'])
    const q = quitarPaso(quitarPaso(b, 'dos', 'tres'), 'tres', 'uno')
    expect(q.quitar.map(({ paso_id, a }) => [paso_id, a])).toEqual([['dos', 'uno'], ['tres', 'uno']])
    expect(q.pasos[0].reglas[0].forma?.paso).toBe('uno')
    expect(problema(q)?.texto).toContain('a medias')
  })
  it('se guarda entero: pasos nuevos por su referencia y la regla de otra forma tal cual', () => {
    const rara = regla('rara', { disparador: { tipo: 'entra_paso', paso_id: 'uno' }, condiciones: [], acciones: [{ tipo: 'crear_tarea', titulo: 'a' }, { tipo: 'crear_tarea', titulo: 'b' }] })
    const { borrador, clave } = anadirPaso(borradorDe({ id: 'e', nombre: ' E ' }, [paso('uno', 1), paso('fin', 9, 'ganado')], [rara], null, () => '#64748b'))
    const nuevo = borrador.pasos.find((p) => p.clave === clave)!
    const g = paraGuardar({ ...borrador, motivos: [{ clave: 'precio', nombre: 'Caro' }, { clave: '', nombre: 'Precio' }, { clave: '', nombre: ' ' }] }, N) as { nombre: string; motivos: unknown; pasos: Record<string, unknown>[] }
    expect(refPaso(nuevo)).toBe(`nuevo:${clave}`)
    expect(g).toMatchObject({ id: 'e', nombre: 'E', motivos: [{ clave: 'precio', nombre: 'Caro' }, { clave: 'precio_2', nombre: 'Precio' }] })
    expect(g.pasos[1]).toMatchObject({ nuevo: clave, dias_max: 3 })
    expect((g.pasos[0].reglas as unknown[])[0]).toEqual({ id: 'rara', activa: true, nombre: 'rara', disparador: rara.disparador, condiciones: [], acciones: rara.acciones })
  })
})
