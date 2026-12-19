// Ficha v4 · C v4.2, PR 1 (esqueleto): pestañas, estado único, la lista de la que se viene (J/K), las cifras de la
// cabecera, las personas de contacto, los datos y el menú replegable del CRM. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  PESTANAS, claveNombre, correoDe, formaRedundante, nombreSinCorte, telefonoDe, contactoCorto, papelesPorNombre, datosDeLado, debeEnRojo, diaCortoDe, estadoUnico, esPestana, listaGuardada, pestanaDe, pestanaTenue, personasDeContacto,
  seccionesPorPestana, vecinosEn,
} from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { claveMenu, menuFijoGuardado } from '@/modules/conta/crm/piel/menuFijo'
import type { RolFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

describe('pestañas', () => {
  it('van en el orden de la maqueta: Actividad primero y «Más» al final', () => {
    expect(PESTANAS.map((p) => p.titulo)).toEqual(['Actividad', 'Obligaciones', 'Cobros', 'Trámites', 'Documentos', 'Más'])
  })
  it('cada sección cae en la suya; lo que no tiene pestaña propia, en «Más»', () => {
    expect(pestanaDe('actividad')).toBe('actividad')
    expect(pestanaDe('obligaciones')).toBe('obligaciones')
    expect(pestanaDe('cobros')).toBe('cobros')
    expect(pestanaDe('notas_cargo')).toBe('cobros')
    expect(pestanaDe('tramites')).toBe('tramites')
    expect(pestanaDe('documentos')).toBe('documentos')
    for (const id of ['datos', 'personas', 'contratado', 'renta', 'certificados', 'una-que-aun-no-existe']) expect(pestanaDe(id)).toBe('mas')
  })
  it('reparte respetando el orden que da la disposición (FD16) y no pierde ninguna', () => {
    const orden = [{ id: 'notas_cargo' }, { id: 'datos' }, { id: 'cobros' }, { id: 'actividad' }, { id: 'renta' }]
    const r = seccionesPorPestana(orden)
    expect(r.cobros.map((s) => s.id)).toEqual(['notas_cargo', 'cobros'])
    expect(r.mas.map((s) => s.id)).toEqual(['datos', 'renta'])
    expect(Object.values(r).flat()).toHaveLength(orden.length)
  })
  it('una pestaña va en gris solo si ninguna de sus secciones es del área; «Todo» nunca atenúa', () => {
    const cobros = [{ roles: ['cobros'] as RolFicha[] }]
    expect(pestanaTenue(cobros, 'laboral')).toBe(true)
    expect(pestanaTenue(cobros, 'cobros')).toBe(false)
    expect(pestanaTenue(cobros, 'todo')).toBe(false)
    expect(pestanaTenue([], 'laboral')).toBe(false)
  })
  it('reconoce las pestañas de la URL', () => {
    expect(esPestana('mas')).toBe(true)
    expect(esPestana('cobros')).toBe(true)
    expect(esPestana('contratado')).toBe(false)
    expect(esPestana(null)).toBe(false)
  })
})

describe('estado único de la cabecera', () => {
  it('suspendido manda sobre todo, con su insignia rellena', () => {
    expect(estadoUnico({ suspendido: true, archivado: false, estado: 'activo', urgentes: 3 })).toMatchObject({ texto: 'Suspendido', tono: 'suspendido' })
  })
  it('la insignia cuenta solo los urgentes', () => {
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 1 }).texto).toBe('Activo · 1 urgente')
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 3 }).texto).toBe('Activo · 3 urgentes')
  })
  it('sin urgentes, al día con punto verde; mientras se leen los avisos, solo «Activo»', () => {
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0 })).toMatchObject({ texto: 'Activo · al día', tono: 'aldia' })
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: null })).toMatchObject({ texto: 'Activo', tono: 'neutro' })
  })
  it('inactivo y archivado', () => {
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'inactivo', urgentes: 0 }).texto).toBe('Inactivo')
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'inactivo', urgentes: 2 }).texto).toBe('Inactivo · 2 urgentes')
    expect(estadoUnico({ suspendido: false, archivado: true, estado: 'activo', urgentes: 2 }).texto).toBe('Archivado')
  })
})

describe('J/K: la lista de la que se viene', () => {
  const lista = { ids: ['a', 'b', 'c', 'd'], etiqueta: 'Clientes · Activos' }
  it('da el anterior, el siguiente y «N de M»', () => {
    expect(vecinosEn(lista, 'b')).toEqual({ anterior: 'a', siguiente: 'c', posicion: 2, total: 4 })
    expect(vecinosEn(lista, 'a')).toMatchObject({ anterior: null, siguiente: 'b', posicion: 1 })
    expect(vecinosEn(lista, 'd')).toMatchObject({ anterior: 'c', siguiente: null, posicion: 4 })
  })
  it('sin lista, o si el cliente no está en ella, no hay vecinos', () => {
    expect(vecinosEn(null, 'a')).toBeNull()
    expect(vecinosEn(lista, 'z')).toBeNull()
  })
  it('lo guardado vale solo si es una lista de ids; sin repetidos', () => {
    expect(listaGuardada(JSON.stringify({ ids: ['a', 'b', 'a'], etiqueta: 'X' }))).toEqual({ ids: ['a', 'b'], etiqueta: 'X' })
    expect(listaGuardada(JSON.stringify({ ids: ['a'] }))).toEqual({ ids: ['a'], etiqueta: 'la lista' })
    expect(listaGuardada('{roto')).toBeNull()
    expect(listaGuardada(JSON.stringify({ ids: [1, 2] }))).toBeNull()
    expect(listaGuardada(JSON.stringify({ ids: [''] }))).toBeNull()
    expect(listaGuardada(null)).toBeNull()
  })
})

describe('las cuatro cifras de la cabecera', () => {
  it('el plazo sale como «20 dic» del día que da el calendario (ya corregido a hábil por la base)', () => {
    expect(diaCortoDe('2026-12-21')).toBe('21 dic')
    expect(diaCortoDe('2027-02-01')).toBe('1 feb')
    expect(diaCortoDe('2027-01-20T00:00:00Z')).toBe('20 ene')
    expect(diaCortoDe(null)).toBeNull()
    expect(diaCortoDe('mañana')).toBeNull()
  })
  it('«Contacto» en corto', () => {
    expect(contactoCorto('hace 6 días')).toBe('6 días')
    expect(contactoCorto('ayer')).toBe('ayer')
    expect(contactoCorto(null)).toBeNull()
  })
  it('«Debe» va en rojo solo si es mayor que cero', () => {
    expect(debeEnRojo(37000)).toBe(true)
    expect(debeEnRojo(0)).toBe(false)
    expect(debeEnRojo(-500)).toBe(false)
    expect(debeEnRojo(null)).toBe(false)
  })
})

describe('personas de contacto y datos', () => {
  const f = (externo_id: string, nombre: string | null, telefono: string | null, correo: string | null, borrado: string | null = null) =>
    ({ tipo: 'contact', externo_id, nombre, telefono, correo, borrado_externo_at: borrado })
  it('solo los contactos vivos; con teléfono, el canal es el teléfono; sin dato, al final', () => {
    const p = personasDeContacto([
      f('3', 'Zoe Inventada', null, null), f('1', 'Carmen Inventada', '600 000 001', 'carmen@ejemplo.test'), f('2', 'Jorge Ficticio', null, 'facturas@ejemplo.test'),
      f('4', 'Borrado Ficticio', '600 000 009', null, '2026-01-01'), { ...f('5', 'Empresa', '600', null), tipo: 'company' },
    ])
    expect(p.map((x) => x.nombre)).toEqual(['Carmen Inventada', 'Jorge Ficticio', 'Zoe Inventada'])
    expect(p[0]).toMatchObject({ canal: 'telefono', dato: '600 000 001', correo: 'carmen@ejemplo.test' })
    expect(p[1]).toMatchObject({ canal: 'correo', dato: 'facturas@ejemplo.test' })
    expect(p[2]).toMatchObject({ canal: null, dato: null })
  })
  it('el papel sale de su relación confirmada, casada por el nombre (sin tildes ni mayúsculas); sin relación, «Contacto en Bitrix24»', () => {
    const papeles = papelesPorNombre([
      { nombre: 'carmen  inventada', papel: 'Administrador', detalle: 'Firma los modelos', propuesta: false },
      { nombre: 'Jorge Ficticio', papel: 'Empleado', detalle: null, propuesta: true },
    ])
    const p = personasDeContacto([f('1', 'Carmen Inventada', '600 000 001', null), f('2', 'Jorge Ficticio', null, 'facturas@ejemplo.test')], papeles)
    expect(p[0].papel).toBe('Administrador · Firma los modelos')
    expect(p[1].papel).toBe('Contacto en Bitrix24')   // la propuesta no cuenta hasta que se confirma
    expect(claveNombre(' Jósé  PÉREZ ')).toBe('jose perez')
  })
  it('un contacto sin nombre no se queda en blanco', () => {
    expect(personasDeContacto([f('77', '  ', null, null)])[0].nombre).toBe('Contacto 77')
  })
  it('los datos van en su orden y los vacíos quedan a null; el domicilio no repite la provincia', () => {
    const d = datosDeLado({ razon: 'Talleres Ejemplo del Norte, S.L.', nif: 'B00000000', forma: 'S.L.', calle: 'Calle Inventada 1', cp: '00000', ciudad: 'Villaejemplo',
      provincia: 'Villaejemplo', telefono: null, correo: ' ', web: null })
    expect(d.map((x) => x.id)).toEqual(['razon', 'nif', 'forma', 'domicilio', 'telefono', 'correo', 'web'])
    expect(d.find((x) => x.id === 'domicilio')!.valor).toBe('Calle Inventada 1, 00000 Villaejemplo')
    expect(d.find((x) => x.id === 'correo')!.valor).toBeNull()
  })
})

describe('menú replegable del CRM', () => {
  it('se recuerda por persona', () => {
    expect(claveMenu('u-1')).toBe('sumied.crm.menuFijo.u-1')
    expect(claveMenu(null)).toBe('sumied.crm.menuFijo')
  })
  it('solo «1» lo deja abierto; lo demás, plegado', () => {
    expect(menuFijoGuardado('1')).toBe(true)
    for (const v of ['0', '', 'true', null]) expect(menuFijoGuardado(v)).toBe(false)
  })
})

describe('revisión 2 · cabecera', () => {
  it('la forma jurídica no se repite si el nombre ya la dice', () => {
    for (const n of ['Talleres Ejemplo del Norte, S.L.', 'Inventada SL', 'Ficticia S.A.', 'Ejemplo SLU', 'Prueba S. Coop.', 'Hermanos Ficticios C.B.']) expect(formaRedundante(n)).toBe(true)
    for (const n of ['Carmen Inventada', 'Slalom Ficticio', 'Asesoría SLA Inventada']) expect(formaRedundante(n)).toBe(false)
  })
  it('teléfono y correo de UNA fuente para los botones y «Datos»: lo fiscal y, si no, el CRM', () => {
    expect(telefonoDe({ phone: '600 000 009' }, { telefonos: [] })).toBe('600 000 009')
    expect(telefonoDe({ phone: ' ' }, { telefonos: ['600 000 001'] })).toBe('600 000 001')
    expect(telefonoDe(null, { telefonos: [] })).toBeNull()
    expect(correoDe({ email: null }, { correos: ['a@ejemplo.test'] })).toBe('a@ejemplo.test')
  })
})

import { textoYaEsta } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
describe('revisión 2 · avisos', () => {
  it('«Ya está» dice qué confirma', () => {
    expect(textoYaEsta('certificado')).toBe('Ya está renovado')
    expect(textoYaEsta('devuelto')).toBe('Ya está cobrado')
    expect(textoYaEsta('desconocido')).toBe('Ya está resuelto')
  })
})

describe('ronda 3', () => {
  it('la forma jurídica va pegada al nombre con un espacio duro', () => {
    expect(nombreSinCorte('Talleres Ejemplo del Norte, S.L.')).toBe('Talleres Ejemplo del Norte,\u00a0S.L.')
    expect(nombreSinCorte('Ficticia S. A.')).toBe('Ficticia\u00a0S.\u00a0A.')
    expect(nombreSinCorte('Carmen Inventada')).toBe('Carmen Inventada')
  })
})
