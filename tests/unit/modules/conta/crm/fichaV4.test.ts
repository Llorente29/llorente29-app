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
  it('van en el orden de la maqueta: Actividad primero y «Datos y contrato» al final', () => {
    expect(PESTANAS.map((p) => p.titulo)).toEqual(['Actividad', 'Contabilidad', 'Obligaciones', 'Notificaciones', 'Cobros', 'Trámites', 'Documentos', 'Renta', 'Certificados', 'Datos y contrato'])
  })
  it('cada sección cae en la suya; lo que no tiene pestaña propia, en «Datos y contrato»', () => {
    expect(pestanaDe('actividad')).toBe('actividad')
    expect(pestanaDe('contabilidad')).toBe('contabilidad')
    expect(pestanaDe('obligaciones')).toBe('obligaciones')
    expect(pestanaDe('cobros')).toBe('cobros')
    expect(pestanaDe('notas_cargo')).toBe('cobros')
    expect(pestanaDe('tramites')).toBe('tramites')
    expect(pestanaDe('documentos')).toBe('documentos')
    expect(pestanaDe('renta')).toBe('renta')
    expect(pestanaDe('certificados')).toBe('certificados')
    for (const id of ['datos', 'personas', 'contratado', 'una-que-aun-no-existe']) expect(pestanaDe(id)).toBe('mas')
  })
  it('reparte respetando el orden que da la disposición (FD16) y no pierde ninguna', () => {
    const orden = [{ id: 'notas_cargo' }, { id: 'datos' }, { id: 'cobros' }, { id: 'actividad' }, { id: 'renta' }]
    const r = seccionesPorPestana(orden)
    expect(r.cobros.map((s) => s.id)).toEqual(['notas_cargo', 'cobros'])
    expect(r.mas.map((s) => s.id)).toEqual(['datos'])
    expect(r.renta.map((s) => s.id)).toEqual(['renta'])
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
    // Revisión 2 · Con trámites parados en «Necesita atención» y nada urgente, no dice «al día».
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0, pendientes: 3 })).toMatchObject({ texto: 'Activo · 3 por atender', tono: 'neutro' })
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0, pendientes: 0 }).texto).toBe('Activo · al día')
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: null })).toMatchObject({ texto: 'Activo', tono: 'neutro' })
  })
  it('si las fuentes no dicen lo mismo, no dice «Inactivo»: dice «Por confirmar»', () => {
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'inactivo', urgentes: 2, revisar: true })).toMatchObject({ texto: 'Por confirmar', tono: 'confirmar' })
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0, revisar: true }).texto).toBe('Activo · al día')
    expect(estadoUnico({ suspendido: true, archivado: false, estado: 'inactivo', urgentes: 0, revisar: true }).texto).toBe('Suspendido')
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
    // D2 · El orden de la maqueta: los seis primeros a la vista; el resto, bajo «Ver los N datos».
    expect(d.map((x) => x.id)).toEqual(['razon', 'nif', 'iva', 'retencion', 'certificado', 'forma_cobro', 'forma', 'domicilio', 'telefono', 'correo', 'web'])
    expect(d.filter((x) => x.principal).map((x) => x.id)).toEqual(['razon', 'nif', 'iva', 'retencion', 'certificado', 'forma_cobro'])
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

// ── PR 2 · «Necesita atención», regla (a) ──
import { avisoDeDeuda, avisosDePlazo, diasDeLaDeuda, fraseResto, ordenarAtencion, posponerValido, repartirAtencion, type FilaPospuesto } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'
import type { AvisoPintado } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import type { FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'
import { destinosWhatsApp } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { sinRepetirAvisos } from '@/modules/conta/crm/clientes/ficha/modeloLado'
import { fraseFicha } from '@/modules/conta/crm/suspension/modelo'
import { clasificar } from '@/modules/conta/crm/clientes/ficha/modeloActividad'

const vence = (form: string, periodo: string, dias: number, extra: Partial<FilaVence> = {}): FilaVence => ({
  party_id: 'p', modelo_id: 'm', form_code: form, cadence: 'quarterly', ejercicio: 2026, periodo, presentacion: `2026-12-${String(19 + dias).padStart(2, '0')}`,
  domiciliacion: null, inicio: null, estado_plazo: 'fijo', regla: null, fuente: null, estado: 'pendiente', motivo: null, hecho_por_nombre: null, hecho_at: null,
  registro_id: null, dias, atrasada: dias < 0, ...extra,
} as FilaVence)
const fd9 = (id: string, tono: AvisoPintado['tono'], fecha: string | null = null, extra: Partial<AvisoPintado> = {}): AvisoPintado => ({
  llave: `${id}:${fecha ?? 'x'}`, avisoId: id, clave: fecha ?? 'x', huella: '0'.repeat(32), tono, titulo: id, texto: '', origen: '', principal: null, descartable: true, fecha, descarte: null, ...extra,
})

describe('ficha v4 · PR 2 · Necesita atención (regla a)', () => {
  it('el plazo legal vencido es urgente, va el primero y dice cuánto lleva', () => {
    const v = [vence('303', '4T', 2), { ...vence('111', '3T', -60), presentacion: '2026-10-20' }]
    const r = repartirAtencion({ fd9: [fd9('certificado', 'rojo', '2026-12-01')], vencimientos: v, deuda: null, pospuestos: [], suspendido: false })
    expect(r.arriba[0].titulo).toBe('El 111 del 3T está fuera de plazo desde hace 60 días')
    expect(r.arriba[1].titulo).toBe('El 303 del 4T vence en 2 días y no está presentado')
    expect(r.arriba[2].avisoId).toBe('certificado')
    expect(r.urgentes).toBe(3)
    expect(r.protagonista).toBe(r.arriba[0].llave)
  })
  it('en riesgo solo hasta 3 días; lo presentado no entra', () => {
    expect(avisosDePlazo([vence('303', '4T', 4)])).toHaveLength(0)
    expect(avisosDePlazo([vence('202', '4T', 1)])[0].titulo).toBe('El 202 del 4T vence mañana y no está presentado')
    expect(avisosDePlazo([vence('303', '4T', -5, { estado: 'presentada' } as Partial<FilaVence>)])).toHaveLength(0)
  })
  it('por gravedad y, dentro, por fecha; tres a la vista y la fila «N más» con su recuento', () => {
    const xs = [fd9('a', 'gris'), fd9('b', 'ambar', '2026-12-30'), fd9('c', 'ambar', '2026-12-20'), fd9('d', 'rojo'), fd9('e', 'ambar'), fd9('f', 'azul')]
    const r = repartirAtencion({ fd9: xs, vencimientos: [], deuda: null, pospuestos: [], suspendido: false })
    expect(r.arriba.map((x) => x.avisoId)).toEqual(['d', 'c', 'b'])
    expect(r.mas.map((x) => x.avisoId)).toEqual(['e', 'a', 'f'])
    expect(fraseResto(r.mas.length, r.resto)).toBe('3 más · 1 por revisar · 2 de aviso')
    expect(r.total).toBe(6)
  })
  it('la deuda entra sola; urgente con más de 30 días; suspendido, no (ya está en la banda) y tapa el «devuelto»', () => {
    expect(avisoDeDeuda({ debeCent: 0, diasDeuda: 40, suspendido: false, devueltos: 1 })).toBeNull()
    expect(avisoDeDeuda({ debeCent: 37000, diasDeuda: 40, suspendido: true, devueltos: 2 })).toBeNull()
    const d = avisoDeDeuda({ debeCent: 37000, diasDeuda: 40, suspendido: false, devueltos: 2 })!
    expect(d.titulo).toBe('Debe 370,00 € de 2 cuotas devueltas')
    expect(d.gravedad).toBe('urgente')
    expect(avisoDeDeuda({ debeCent: 100, diasDeuda: 3, suspendido: false, devueltos: null })!.gravedad).toBe('aviso')
    // Dice solo lo que ofrece: ver los cobros y, con teléfono en la ficha, llamar (el enlace de pago no se manda desde aquí).
    const conTel = avisoDeDeuda({ debeCent: 37000, diasDeuda: 40, suspendido: false, devueltos: 2, telefono: '600 000 000' })!
    expect(conTel.texto).toBe('Lleva más de 30 días sin pagar · revisa los cobros o llama')
    expect(conTel.llamar).toBe('600 000 000')
    expect(d.texto).not.toMatch(/enlace|llama/)
    const r = repartirAtencion({ fd9: [fd9('devuelto', 'rojo')], vencimientos: [], deuda: d, pospuestos: [], suspendido: false })
    expect(r.arriba.map((x) => x.avisoId)).toEqual(['deuda'])
    expect(diasDeLaDeuda(['2026-11-10', '2026-12-01'], '2026-12-19')).toBe(39)
  })
  it('con suspensión no hay protagonista; lo pospuesto sale de la cuenta y sigue a la vista', () => {
    const p: FilaPospuesto = { id: 'x', aviso_id: 'certificado', clave: '2026-12-01', hasta: '2026-12-22', urgente: true, motivo: 'Lo renueva el lunes', por_nombre: 'Ana', at: '2026-12-19T10:00:00Z' }
    const r = repartirAtencion({ fd9: [fd9('certificado', 'rojo', '2026-12-01'), fd9('b', 'ambar')], vencimientos: [], deuda: null, pospuestos: [p], suspendido: true })
    expect(r.total).toBe(1)
    expect(r.urgentes).toBe(0)
    expect(r.pospuestos[0].pospuesto?.motivo).toBe('Lo renueva el lunes')
    expect(r.protagonista).toBeNull()
  })
  it('posponer: motivo y fecha; lo urgente, 7 días como mucho', () => {
    expect(posponerValido({ hoy: '2026-12-19', hasta: '2026-12-27', urgente: true, motivo: 'Lo presenta otro' })).toMatch(/7 días como mucho \(hasta el 26\/12\)/)
    expect(posponerValido({ hoy: '2026-12-19', hasta: '2026-12-26', urgente: true, motivo: 'Lo presenta otro' })).toBeNull()
    expect(posponerValido({ hoy: '2026-12-19', hasta: '2027-01-30', urgente: false, motivo: 'Espera al cierre' })).toBeNull()
    expect(posponerValido({ hoy: '2026-12-19', hasta: '2026-12-20', urgente: false, motivo: 'no' })).toMatch(/motivo|por qué/i)
    expect(posponerValido({ hoy: '2026-12-19', hasta: '2026-12-19', urgente: false, motivo: 'Hoy no' })).toMatch(/a partir de mañana/)
  })
  it('ordenar es estable con fechas iguales', () => {
    const xs = ordenarAtencion(repartirAtencion({ fd9: [fd9('z', 'ambar'), fd9('a', 'ambar')], vencimientos: [], deuda: null, pospuestos: [], suspendido: false }).arriba)
    expect(xs.map((x) => x.avisoId)).toEqual(['a', 'z'])
  })
})

describe('ficha v4 · PR 2 · ¿A quién?, sugeridas, suspendido y filtros', () => {
  it('WhatsApp: el de la ficha primero y sin repetir el mismo número', () => {
    const per = [
      { clave: '1', nombre: 'Carmen Inventada', papel: 'Administradora', canal: 'telefono' as const, dato: '600000001', telefono: '+34 600 000 001', correo: null },
      { clave: '2', nombre: 'Luis Ficticio', papel: 'Contacto en Bitrix24', canal: 'telefono' as const, dato: '600000002', telefono: '600 000 002', correo: null },
    ]
    const d = destinosWhatsApp({ nombre: 'Talleres Ejemplo', telefono: '600000001' }, per)
    expect(d.map((x) => x.nombre)).toEqual(['Talleres Ejemplo', 'Luis Ficticio'])
    expect(destinosWhatsApp({ nombre: 'X', telefono: null }, [])).toEqual([])
  })
  it('una sugerida no repite un aviso', () => {
    const s = [{ clave: 'devueltos', titulo: 'Reclamar', porque: '', vence: null }, { clave: 'revisar', titulo: 'Revisar', porque: '', vence: null }, { clave: 'relaciones', titulo: 'Resolver', porque: '', vence: null }]
    expect(sinRepetirAvisos(s, new Set(['deuda', 'duplicado'])).map((x) => x.clave)).toEqual(['revisar'])
  })
  it('la frase de la maqueta para el suspendido', () => {
    const f = fraseFicha({ desde_at: '2026-11-12T10:00:00Z', deuda_cent: 37000, quien: 'Ana Prueba', empresa: null })
    expect(f.titulo).toBe('Cliente suspendido desde el 12/11')
    expect(f.detalle.replace(/\s/g, ' ')).toBe('Motivo: impago · debe 370 € · lo suspendió Ana Prueba')
  })
  it('lo de los cobros va a «Cobros» aunque sea un correo', () => {
    expect(clasificar({ id: 'cobro:ev:1', at: '', clase: 'conversacion', titulo: '', texto: null, de: null })).toBe('cobro')
    expect(clasificar({ id: 'n:1', at: '', clase: 'nota', titulo: '', texto: null, de: null })).toBe('nota')
  })
})
