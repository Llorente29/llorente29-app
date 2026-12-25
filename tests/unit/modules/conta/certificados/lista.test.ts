// NOT4 · La lista de certificados: se lee, se casa por NIF y se dice qué pasa con cada fila. Todo inventado (T11).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLUMNAS, leerLista, repasar, type Apuntado } from '@/modules/conta/certificados/lista'

const CAB = COLUMNAS.join(';')
const rep = (caduca: string, nif = 'B00000000') => `"PANADERIA ""INVENTADA"" SL";"${nif}";"PERSONA INVENTADA";"00000000T";"representante";"FNMT-RCM";"2025-01-10";"${caduca}";"windows"`
const clientes = [{ party_id: 'p1', nombre: 'Panadería Inventada SL', nif: 'B-00000000' }, { party_id: 'p2', nombre: 'Ana Inventada', nif: '00000000T' }]
const ahora = new Date('2026-12-24T12:00:00Z')
const que = (texto: string, apuntados: Apuntado[] = [], cl = clientes) => repasar(leerLista(texto), cl, apuntados, ahora)

describe('la lista de certificados', () => {
  it('casa la sociedad por su NIF y apunta como titular a quien la representa', () => {
    const [r] = que(`\uFEFF${CAB}\r\n${rep('2027-10-20')}\r\n`)
    expect(r).toMatchObject({ que: 'nuevo', cliente: 'Panadería Inventada SL', titular: 'PANADERIA "INVENTADA" SL' })
    expect(r.nuevo).toMatchObject({ party_id: 'p1', tipo: 'representante_pj', titular_nombre: 'PERSONA INVENTADA', titular_nif: '00000000T', caduca_el: '2027-10-20', emitido_el: '2025-01-10', donde: 'despacho' })
  })

  it('de dos del mismo titular vale el más nuevo, y el apuntado antes queda renovado', () => {
    const r = que(`${CAB}\n${rep('2027-01-01')}\n${rep('2028-01-01')}`, [{ id: 'v', party_id: 'p1', tipo: 'representante_pj', titular_nif: '00000000T', caduca_el: '2026-12-30' }])
    expect(r.map((x) => x.que)).toEqual(['sustituido', 'nuevo'])
    expect(r[1].renueva).toEqual(['v'])
  })

  it('traerla dos veces no repite nada, y lo caducado, lo que no tiene cliente y lo dudoso se dice', () => {
    const ya: Apuntado = { id: 'v', party_id: 'p1', tipo: 'representante_pj', titular_nif: '00000000T', caduca_el: '2027-10-20' }
    expect(que(`${CAB}\n${rep('2027-10-20')}`, [ya])[0]).toMatchObject({ que: 'ya_esta', nuevo: null })
    expect(que(`${CAB}\n${rep('2026-12-01')}`)[0].que).toBe('caducado')
    expect(que(`${CAB}\n${rep('2027-10-20', 'A00000000')}`)[0]).toMatchObject({ que: 'sin_cliente', nuevo: null })
    expect(que(`${CAB}\n${rep('2027-10-20')}`, [], [...clientes, { party_id: 'p3', nombre: 'Otra', nif: 'B00000000' }])[0].que).toBe('repetido')
    expect(que(`${CAB}\n${rep('pronto')}`)[0].que).toBe('mal')
  })

  it('vale guardada con Excel: comas y fechas con barras', () => {
    const [r] = que(`${COLUMNAS.join(',')}\nAna Inventada,00000000T,,,persona,FNMT,10/01/2025,5/3/2027,archivo\n`)
    expect(r.nuevo).toMatchObject({ party_id: 'p2', tipo: 'persona_fisica', titular_nombre: 'Ana Inventada', caduca_el: '2027-03-05' })
  })

  it('otro archivo se rechaza, y el programa saca justo estas columnas', () => {
    expect(() => leerLista('a;b\n1;2')).toThrow('no es la lista')
    const programa = readFileSync('public/descargas/lista-certificados.ps1', 'utf8')
    expect(programa).toContain(`$columnas = ${COLUMNAS.map((c) => `'${c}'`).join(', ')}`)
    expect(programa).not.toMatch(/Invoke-WebRequest|Invoke-RestMethod|Net\.WebClient|Export-Pfx|Remove-Item/i)
  })
})
