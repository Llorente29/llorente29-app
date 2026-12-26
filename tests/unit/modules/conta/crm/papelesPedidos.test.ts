// RECL1 · Los documentos que se reclaman solos: cómo se cuenta en pantalla, lo que se cree la función de borde y qué no puede pasar.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { comoVa, cuantoFalta, fraseReclamar, laLlevaSumied, leerSueltos, repartir, type PeticionAbierta } from '@/modules/conta/crm/documentosPedidos/modelo'
import { esDeLaCarpeta, leerEnvios } from '../../../../../supabase/functions/_shared/crm/papelesPedidos.ts'

const AHORA = Date.parse('2027-01-12T09:00:00Z')
const p = (x: Partial<PeticionAbierta>): PeticionAbierta => ({
  id: 'x', party_id: 'p', nombre: 'Inventada SL', para: 'a@ejemplo.test', creada_at: '2027-01-02T09:00:00Z', van: 0, veces: 3, ultimo_at: null, estado: 'esperando',
  contesto_at: null, conversacion_id: null, toca_at: '2027-01-14T09:00:00Z', pedidos: 3, faltan: [{ clave: 'a', nombre: 'DNI', suelto: false }], ...x,
})
const si = { encendido: true, hay_correo: true }

describe('RECL1 · en pantalla', () => {
  it('lo que espera a una persona, aparte, y se ven todas', () => {
    const peticiones = [p({ id: '1' }), p({ id: '2', estado: 'agotado' }), p({ id: '3', estado: 'contestado' }), p({ id: '4', estado: 'parado' }), p({ id: '5', toca_at: '2027-01-13T09:00:00Z' })]
    const r = repartir({ ...si, peticiones })
    expect(r.tuyas.map((x) => x.id)).toEqual(['3', '2', '4'])
    expect(r.deSumied.map((x) => x.id)).toEqual(['5', '1'])
    expect(repartir({ ...si, encendido: false, peticiones }).tuyas).toHaveLength(5)
    expect(laLlevaSumied({ encendido: true, hay_correo: false }, p({}))).toBe(false)
  })
  it('dice qué le pasa a cada una', () => {
    expect(comoVa(si, p({}), AHORA)).toBe('El primer recordatorio sale el 14 de enero.')
    expect(comoVa(si, p({ van: 1, toca_at: '2027-01-12T08:00:00Z' }), AHORA)).toBe('Recordado una vez. El siguiente sale en el próximo reparto.')
    expect(comoVa(si, p({ van: 3, toca_at: null }), AHORA)).toBe('Recordado 3 veces. Era el último: se espera su respuesta.')
    expect(comoVa(si, p({ van: 3, estado: 'agotado', toca_at: null }), AHORA)).toBe('Se le ha recordado 3 veces y no contesta.')
    expect(comoVa(si, p({ estado: 'contestado', contesto_at: '2027-01-11T09:00:00Z' }), AHORA)).toContain('Contestó el 11 de enero')
    expect(comoVa({ ...si, encendido: false }, p({}), AHORA)).toBe('Los recordatorios están apagados.')
    expect(cuantoFalta(p({}))).toBe('Falta 1 de 3')
  })
  it('al pedir, dice cuándo saldrían', () => {
    const c = { ...si, a_los_dias: 5, cada_dias: 7, veces: 3 }
    expect(fraseReclamar(c)).toBe('Un correo a los 5 días y otro cada 7, hasta 3. Paran cuando lo suba o conteste.')
    expect(fraseReclamar({ ...c, encendido: false })).toBe('Los recordatorios al cliente están apagados.')
  })
  it('lo escrito a mano, una cosa por línea y sin repetir', () => {
    expect(leerSueltos('· La luz de marzo\n\n- la luz de marzo\n x \nEl seguro ')).toEqual(['La luz de marzo', 'El seguro'])
  })
})

describe('RECL1 · lo que manda la página del cliente', () => {
  const clave = '00000000-0000-4000-8000-000000000001', f = { ruta: 'c/1', nombre: 'dni.jpg' }
  it('bien formado o nada', () => {
    expect(leerEnvios([{ clave, ficheros: [f] }])).toEqual([{ clave, ficheros: [f] }])
    for (const x of [null, [], [{ clave: 'x', ficheros: [f] }], [{ clave, ficheros: [] }], [{ clave, ficheros: [f, f] }], [{ clave, ficheros: [f] }, { clave, ficheros: [{ ...f, ruta: 'c/2' }] }], [{ clave, ficheros: [{ ruta: 1, nombre: 'x' }] }]]) {
      expect(leerEnvios(x), JSON.stringify(x)).toBeNull()
    }
  })
  it('solo ficheros de la carpeta de su petición', () => {
    expect(esDeLaCarpeta(`a/b/${clave}-dni.jpg`, 'a/b')).toBe(true)
    for (const r of [`a/c/${clave}-dni.jpg`, `a/b/../c/${clave}-dni.jpg`, `a/b/${clave}-x/../../y`, `a/bb/${clave}-dni.jpg`, 'a/b/dni.jpg']) expect(esDeLaCarpeta(r, 'a/b'), r).toBe(false)
  })
})

describe('RECL1 · la base', () => {
  const sql = readFileSync('supabase/migrations/20261226T2200_unymtp_recl1_papeles_que_se_reclaman.sql', 'utf8')
  it('nace apagado, y ninguna función manda correos salvo pedir y el reloj', () => {
    expect(sql).toContain('encendido boolean not null default false')
    const mandan = sql.split('create or replace function public.').slice(1).filter((t) => /mandar_correo\(|mandar_mensaje\(/.test(t.slice(0, t.indexOf('end $$')))).map((t) => t.slice(0, t.indexOf('(')))
    expect(mandan).toEqual(['conta_crm_papeles_pedir', 'conta_crm_papeles_pasada'])
  })
  it('regla 40: cada función que llama la pantalla existe', () => {
    for (const [, n] of readFileSync('src/modules/conta/crm/documentosPedidos/api.ts', 'utf8').matchAll(/rpc<.*?>\('([a-z_]+)'/g)) expect(sql, n).toContain(`create or replace function public.${n}(`)
  })
})
