// src/modules/conta/empresa/FirmaCorreoCampos.tsx
//
// La firma con logo del correo de las facturas (Ajustes › Ejercicio › «Envío de facturas a clientes»), por empresa. Los campos
// y el logo; el estado y el guardado viven en ApartadoEnvioFacturas, que pinta la vista previa con la firma puesta.

import type { ChangeEvent } from 'react'
import type { FirmaEmpresa } from '@/modules/conta/services/enviarFacturasService'
import { AVISO_BORRADOR } from '../../../../supabase/functions/_shared/facturaQboCorreo'

interface Props {
  f: FirmaEmpresa
  cambiar: (parte: Partial<FirmaEmpresa>) => void
  logoSrc: string | null
  alElegirLogo: (e: ChangeEvent<HTMLInputElement>) => void
  alQuitarLogo: () => void
  ocupado: boolean
  movil: boolean
}

export function FirmaCorreoCampos({ f, cambiar, logoSrc, alElegirLogo, alQuitarLogo, ocupado, movil }: Props) {
  const campo = (id: string, etiqueta: string, valor: string, clave: keyof FirmaEmpresa, extra: { area?: boolean; max?: number; tipo?: string } = {}) => (
    <div className="cx-campo" key={id}><label htmlFor={`firma-${id}`}>{etiqueta}</label>
      {extra.area
        ? <textarea id={`firma-${id}`} className="cx-input" rows={id === 'aviso' ? 6 : 2} value={valor} maxLength={extra.max} disabled={ocupado} onChange={(e) => cambiar({ [clave]: e.target.value } as Partial<FirmaEmpresa>)} data-prueba={`firma-${id}`} />
        : <input id={`firma-${id}`} className="cx-input" type={extra.tipo ?? 'text'} value={valor} maxLength={extra.max} disabled={ocupado} onChange={(e) => cambiar({ [clave]: e.target.value } as Partial<FirmaEmpresa>)} data-prueba={`firma-${id}`} />}
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-prueba="firma-campos">
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={f.activa} disabled={ocupado} onChange={(e) => cambiar({ activa: e.target.checked })} data-prueba="firma-activa" />
        Poner esta firma debajo del texto de cada factura
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr' : '1fr 1fr', gap: 8 }}>
        {campo('nombre', 'Nombre (color y negrita)', f.nombre, 'nombre', { max: 80 })}
        {campo('empresa', 'Empresa (cursiva; también va en el aviso legal)', f.empresa, 'empresa', { max: 120 })}
      </div>
      {campo('lema', 'Lema', f.lema, 'lema', { max: 120 })}
      {campo('direccion', 'Dirección (una línea por renglón)', f.direccion, 'direccion', { area: true, max: 300 })}
      <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr' : '1fr 1fr', gap: 8 }}>
        {campo('telefonos', 'Teléfonos', f.telefonos, 'telefonos', { max: 120 })}
        {campo('correo', 'Correo', f.correo, 'correo', { max: 120, tipo: 'email' })}
      </div>
      <div className="cx-campo"><label htmlFor="firma-logo">Logo (png o jpeg, 300 KB como mucho)</label>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {logoSrc && <img src={logoSrc} alt="Logo de la firma" style={{ maxHeight: 48, maxWidth: 140 }} />}
          <input id="firma-logo" type="file" accept="image/png,image/jpeg" disabled={ocupado} onChange={alElegirLogo} data-prueba="firma-logo" />
          {logoSrc && <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={alQuitarLogo}>Quitar el logo</button>}
        </div>
      </div>
      <div className="cx-campo"><label htmlFor="firma-aviso">Aviso legal (vacío: el de Sumied, con la empresa de arriba)</label>
        <textarea id="firma-aviso" className="cx-input" rows={6} value={f.aviso} maxLength={3000} disabled={ocupado} placeholder={AVISO_BORRADOR}
          onChange={(e) => cambiar({ aviso: e.target.value })} data-prueba="firma-aviso" /></div>
    </div>
  )
}
