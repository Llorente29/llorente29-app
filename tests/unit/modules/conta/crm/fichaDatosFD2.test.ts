// tests/unit/modules/conta/crm/fichaDatosFD2.test.ts
//
// FD2 · Lo puro del historial de un dato de «Datos» (ficha/historialCampo.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { camposHistorialFiscal, partirNota } from '@/modules/conta/crm/clientes/ficha/historialCampo'
import type { Campo } from '@/modules/conta/crm/clientes/campos/modelo'

const campo = { id: 'i', clave: 'regimen_iva', nombre: 'Régimen de IVA', tipo: 'texto', opciones: [], sensible: false, oculto: false, orden: 0, seccion: 'fiscal' } as Campo

describe('historial de un dato', () => {
  it('lo fiscal lee su código; la dirección, los cuatro; el campo del sector y lo de solo lectura, ninguno', () => {
    expect(camposHistorialFiscal({ tipo: 'fiscal', campo: 'nif' })).toEqual(['nif'])
    expect(camposHistorialFiscal({ tipo: 'direccion' })).toEqual(['calle', 'cp', 'ciudad', 'provincia'])
    expect(camposHistorialFiscal({ tipo: 'campo', campo })).toBeNull()
    expect(camposHistorialFiscal(null)).toBeNull()
  })
  it('parte la nota «Cambió «X»: antes → después.» y, si no encaja, enseña la frase entera', () => {
    expect(partirNota('Cambió «Régimen de IVA»: vacío → General.')).toEqual({ antes: 'vacío', despues: 'General' })
    expect(partirNota('Cambió «IBAN» (dato delicado: no se apunta el valor).')).toEqual({ antes: null, despues: 'Cambió «IBAN» (dato delicado: no se apunta el valor).' })
  })
})
