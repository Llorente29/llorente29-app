// CRM27 · F1 · Sección «Datos»: lo de hoy (NIF, teléfonos, correos y dirección fiscal), cada dato con su origen.
import { datosClave } from '@/modules/conta/crm/clientes/ficha/modelo'
import { PanelCampos } from '@/modules/conta/crm/clientes/campos/PanelCampos'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

type Origen = 'Sumied' | 'Bitrix24'

function Fila({ nombre, origen, children }: { nombre: string; origen: Origen; children: React.ReactNode }) {
  return (
    <div className="fc-dato">
      <span className="fc-dato-et">{nombre}</span>
      <span className="fc-dato-valor">{children}</span>
      <span className={`fc-origen fc-origen-${origen === 'Sumied' ? 'sumied' : 'bitrix'}`}>{origen}</span>
    </div>
  )
}

export default function SeccionDatos({ ctx }: { ctx: ContextoFicha }) {
  const clave = datosClave(ctx.datos.party, ctx.datos.fuentes)
  const f = ctx.fiscal
  const dir = f ? [f.fiscal_street, [f.fiscal_postal_code, f.fiscal_city].filter(Boolean).join(' '), f.fiscal_province].filter(Boolean).join(', ') : ''
  const nif = ctx.datos.party?.tax_id?.trim() || clave.nif
  const telSumied = f?.phone ? [f.phone] : []
  const corSumied = f?.email ? [f.email] : []
  const telBitrix = clave.telefonos.filter((t) => !telSumied.includes(t))
  const corBitrix = clave.correos.filter((c) => !corSumied.includes(c))
  return (
    <div className="fc-datos">
      <p className="fc-tenue">De dónde sale cada dato: <span className="fc-origen fc-origen-sumied">Sumied</span> <span className="fc-origen fc-origen-bitrix">Bitrix24</span> · lo de Bitrix24 se lee aquí y se cambia allí mientras convivan.</p>
      <h3 className="fc-grupo">Empresa</h3>
      <div className="fc-rejilla-datos">
        <Fila nombre="Razón social" origen="Sumied">{f?.legal_name?.trim() || ctx.nombre}</Fila>
        <Fila nombre="NIF" origen="Sumied">{nif ?? 'Sin NIF'}</Fila>
        {f?.trade_name && <Fila nombre="Nombre comercial" origen="Sumied">{f.trade_name}</Fila>}
        {f?.website && <Fila nombre="Web" origen="Sumied">{f.website}</Fila>}
      </div>
      <h3 className="fc-grupo">Contacto</h3>
      <div className="fc-rejilla-datos">
        {telSumied.map((t) => <Fila key={`s${t}`} nombre="Teléfono" origen="Sumied"><a href={`tel:${t}`}>{t}</a></Fila>)}
        {telBitrix.map((t) => <Fila key={`b${t}`} nombre="Teléfono" origen="Bitrix24"><a href={`tel:${t}`}>{t}</a></Fila>)}
        {corSumied.map((m) => <Fila key={`s${m}`} nombre="Correo" origen="Sumied"><a href={`mailto:${m}`}>{m}</a></Fila>)}
        {corBitrix.map((m) => <Fila key={`b${m}`} nombre="Correo" origen="Bitrix24"><a href={`mailto:${m}`}>{m}</a></Fila>)}
        {!telSumied.length && !telBitrix.length && !corSumied.length && !corBitrix.length && <p className="fc-tenue">Sin teléfono ni correo.</p>}
      </div>
      <h3 className="fc-grupo">Dirección fiscal</h3>
      <div className="fc-rejilla-datos">
        {dir ? <Fila nombre="Dirección" origen="Sumied">{dir}</Fila> : <p className="fc-tenue">Sin dirección fiscal en Sumied.</p>}
      </div>
      {/* Provisional hasta F2: los campos del sector pasarán a su sección (hoy siguen editables aquí, como en #1199). */}
      <PanelCampos cuenta={ctx.cuenta} partyId={ctx.partyId} alCambiar={() => void ctx.recargar()} />
      <p className="fc-tenue">IBAN y DNI de socios: en la ficha de cobros (los datos delicados irán con su permiso).</p>
    </div>
  )
}
