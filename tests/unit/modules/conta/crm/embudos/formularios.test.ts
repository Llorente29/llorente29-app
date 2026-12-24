import { describe, expect, it } from 'vitest'
import { cuandoLoHace, faltaEn, formaDe, queHace, reglaDe, automatizacionNueva, type Automatizacion, type Nombres } from '@/modules/conta/crm/embudos/clientes/editorModelo'
import { codigoWeb, conEnlace, faltaEnFormulario, formularioNuevo, moverPregunta, paraGuardarForm, preguntables } from '@/modules/conta/crm/embudos/clientes/formularios'
import { historialDe, type Campo } from '@/modules/conta/crm/embudos/clientes/modelo'

const CAMPOS: Campo[] = [{ clave: 'servicio', nombre: 'Servicio', tipo: 'lista', opciones: {} }, { clave: 'motivo_perdida', nombre: 'Motivo', tipo: 'lista', opciones: {} }]
const N: Nombres = { persona: (u) => u, paso: () => null, campo: () => null, valor: (_c, v) => v, formulario: () => 'Alta' }
const correo = (x: Partial<Automatizacion>): Automatizacion => ({ ...automatizacionNueva(), que: 'mandar_correo', asunto: 'Nos faltan datos', cuerpo: 'Hola, {nombre}: {formulario}', formulario: 'f1', base: 'https://ejemplo.test', ...x })

describe('EMB8 · el editor de un formulario', () => {
  it('de serie pide lo justo y solo falta ponerle nombre y título', () => {
    const b = formularioNuevo('e1', 'p1')
    expect(faltaEnFormulario(b, CAMPOS)).toMatch(/nombre/)
    expect(faltaEnFormulario({ ...b, nombre: 'Alta', titulo: 'Tus datos' }, CAMPOS)).toBeNull()
  })
  it('no deja guardar sin nombre, sin contacto o con un dato que ya no está', () => {
    const b = { ...formularioNuevo('e1', 'p1'), nombre: 'Alta', titulo: 'Tus datos' }
    expect(faltaEnFormulario({ ...b, campos: b.campos.filter((c) => c.campo !== 'titulo') }, CAMPOS)).toMatch(/pedir el nombre/)
    expect(faltaEnFormulario({ ...b, campos: b.campos.filter((c) => c.campo !== 'correo' && c.campo !== 'telefono') }, CAMPOS)).toMatch(/teléfono o el correo/)
    expect(faltaEnFormulario({ ...b, campos: [...b.campos, { campo: 'datos.viejo', etiqueta: 'Viejo', obligatorio: false }] }, CAMPOS)).toMatch(/«Viejo»/)
  })
  it('el motivo de pérdida no se le pregunta al cliente', () => expect(preguntables(CAMPOS).map((x) => x.campo)).toEqual(['titulo', 'telefono', 'correo', 'nif', 'mensaje', 'datos.servicio']))
  it('guarda el embudo del paso, y lo vacío como nada', () => {
    expect(paraGuardarForm({ ...formularioNuevo('e1', 'p1'), nombre: ' Alta ', titulo: 'T' }, () => 'emb')).toMatchObject({ nombre: 'Alta', embudo_id: 'emb', paso_id: 'p1', texto: null, gracias: null, responsable_id: null })
  })
  it('mueve una pregunta sin salirse', () => {
    const l = formularioNuevo('e', 'p').campos
    expect(moverPregunta(l, 0, 1).map((c) => c.campo).slice(0, 2)).toEqual(['telefono', 'titulo'])
    expect(moverPregunta(l, 0, -1)).toEqual(l)
  })
  it('el código para la web no se rompe con comillas, y el enlace no se repite', () => {
    expect(codigoWeb('https://x.test/f', 'Los "tuyos"', 2)).toContain('title="Los &quot;tuyos&quot;"')
    const una = conEnlace('Hola', 'https://x.test/f')
    expect(una).toBe('Hola\n\nhttps://x.test/f')
    expect(conEnlace(una, 'https://x.test/f')).toBe(una)
  })
})

describe('EMB8 · mandar un correo al cliente, y repetirlo hasta que conteste', () => {
  it.each([[{}], [{ veces: 3, cada: 2 }], [{ cuando: 'despues', dias: 4 }], [{ cuando: 'despues', dias: 4, veces: 6 }], [{ cuando: 'sin_actividad', dias: 5 }], [{ formulario: '', base: '', cuerpo: 'Hola' }]] as Partial<Automatizacion>[][])('se guarda y se vuelve a leer igual: %j', (x) => {
    const f = correo(x), r = reglaDe(f, 'p1')
    expect(formaDe(r, 'p1')).toEqual(f)
  })
  it('tres veces son tres correos con su espera en medio, y para al contestar', () => {
    const r = reglaDe(correo({ veces: 3, cada: 2 }), 'p1')
    expect(r.acciones.map((a) => a.tipo)).toEqual(['mandar_mensaje', 'esperar', 'mandar_mensaje', 'esperar', 'mandar_mensaje'])
    expect(r.disparador).toMatchObject({ solo_si_sigue: true, hasta_que_conteste: true })
  })
  it('con días sin actividad va una sola vez', () => expect(reglaDe(correo({ cuando: 'sin_actividad', veces: 3 }), 'p1').acciones).toHaveLength(1))
  it('lo que tiene otra forma no se toca: se lee como frase', () => {
    const r = reglaDe(correo({ veces: 2 }), 'p1')
    expect(formaDe({ ...r, acciones: [r.acciones[0], r.acciones[1], { ...r.acciones[0], texto: 'Otro' } as never] }, 'p1')).toBeNull()
    expect(formaDe({ ...r, acciones: r.acciones.slice(0, 2) }, 'p1')).toBeNull()
    expect(formaDe({ ...r, acciones: [{ tipo: 'mandar_mensaje', canal: 'whatsapp', texto: 'Hola' }] }, 'p1')).toBeNull()
  })
  it('lo dice en claro', () => {
    expect(queHace(correo({}), N)).toBe('Correo: Nos faltan datos')
    expect(cuandoLoHace(correo({ veces: 3, cada: 2 }), N)).toBe('Al entrar, con el formulario «Alta», y otra vez cada 2 días, hasta 3 en total, mientras no conteste')
  })
  it('dice lo que falta', () => {
    expect(faltaEn(correo({}), 'p')).toBeNull()
    expect(faltaEn(correo({ asunto: ' ' }), 'p')).toMatch(/asunto/)
    expect(faltaEn(correo({ cuerpo: 'Hola' }), 'p')).toMatch(/Pon \{formulario\}/)
    expect(faltaEn(correo({ formulario: '' }), 'p')).toMatch(/Elige qué formulario/)
    expect(faltaEn(correo({ veces: 2, cada: NaN }), 'p')).toMatch(/entre un correo y otro/)
  })
})

it('EMB8 · lo contestado se lee en el historial, pregunta a pregunta', () => {
  const [h] = historialDe([{ id: 'a', registro_id: 'r', tipo: 'sistema', origen: 'formulario', autor_id: null, regla_id: null, at: '2026-12-24T10:00:00Z', datos: { formulario: 'f1', texto: 'Persona Inventada ha rellenado «Alta».', respuestas: [{ pregunta: 'Servicio', dice: 'Renta' }, { pregunta: 'NIF', dice: '00000000T' }] } }] as never, { pasos: [], campos: [], persona: (u) => u })
  expect(h).toMatchObject({ titulo: 'Persona Inventada ha rellenado «Alta».', texto: 'Servicio: Renta\nNIF: 00000000T', clase: 'conversacion' })
})
