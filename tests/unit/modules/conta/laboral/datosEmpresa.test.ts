import { describe, expect, it } from 'vitest'
import { CENTRO, CONVENIO_Y_PAGAS, SEGURIDAD_SOCIAL, cambiosDe, conRepresentanteEntero, faltanDe, resumenDe, textoDe, type DatosDeEmpresa } from '@/modules/conta/laboral/equipo/datosEmpresa'

const vacia: DatosDeEmpresa = {
  puede_cambiar: true, con_marca: true,
  empresa: { cuenta: 'a', nif: 'B00000000', tipo: null, direccion: null, telefono: null, correo: null, hacienda: null, logo: null },
  datos: {}, representante_ficha: null, cuentas: [], cuentas_en_contratos: [], convenios: [{ codigo: '28000001', nombre: 'Hostelería de Prueba' }], centros: [],
}

describe('datos laborales de la empresa', () => {
  it('dice lo que falta, y deja de decirlo cuando está', () => {
    expect(faltanDe(vacia)).toEqual(['Régimen', 'Cuenta de cotización', 'Mutua', 'Convenio', 'Calendario laboral', 'Representante'])
    const llena: DatosDeEmpresa = {
      ...vacia, representante_ficha: { nombre: 'Carmen Ejemplo', nif: null, cargo: 'Administración' },
      datos: { regimen_ss: 'general', mutua: 'Mutua Inventada', convenio_codigo: '28000001', calendario: 'Madrid' },
      cuentas: [{ cuenta: '28000000000', nota: null, principal: true, actividad: null }],
    }
    expect(faltanDe(llena)).toEqual(['CNAE'])
    expect(faltanDe({ ...llena, con_marca: false })).toEqual([])
    expect(resumenDe(llena)).toBe('Hostelería de Prueba (28000001) · 0 centros · 1 cuenta de cotización')
  })

  it('manda solo lo que ha cambiado', () => {
    const fila = { mutua: 'Una', pagas_anuales: 14, pagas_prorrateadas: true }
    expect(cambiosDe(SEGURIDAD_SOCIAL, fila, { mutua: 'Una ' })).toEqual({})
    expect(cambiosDe(SEGURIDAD_SOCIAL, fila, { mutua: '', inactiva: 'si' })).toEqual({ mutua: '', inactiva: true })
    expect(cambiosDe(CONVENIO_Y_PAGAS, fila, { pagas_anuales: '14', pagas_prorrateadas: 'no' })).toEqual({ pagas_prorrateadas: false })
    expect(cambiosDe(CENTRO, {}, { numero: '2' })).toEqual({ numero: '2' })
  })

  it('guarda el representante entero', () => {
    const fila = { representante_nombre: 'Carmen Ejemplo', representante_cargo: 'Administración' }
    expect(conRepresentanteEntero({ representante_cargo: 'Gerente' }, fila)).toEqual({ representante_cargo: 'Gerente', representante_nombre: 'Carmen Ejemplo', representante_nif: '' })
    expect(conRepresentanteEntero({ mutua: 'X' }, fila)).toEqual({ mutua: 'X' })
  })

  it('enseña el convenio con su nombre y su código', () => {
    const campo = CONVENIO_Y_PAGAS[0]
    expect(textoDe(campo, '28000001', vacia.convenios)).toBe('Hostelería de Prueba (28000001)')
    expect(textoDe(campo, '99', vacia.convenios)).toBe('99')
  })
})
