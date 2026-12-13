// src/modules/conta/ventas/PagosYTpv.tsx
//
// FP1 · Ajustes › Pagos y TPV (Julio, 13/12): todas las formas de pago de la empresa en un sitio, fácil de encontrar,
// como la entrada propia de Redsys en Bitrix24 y la página de pagos de TaxDome, Holded u Odoo. Documento:
// https://claude.ai/artifact/AwiBHWAHUMGhf8ouBXe1pR (apartado 7).
//   · El catálogo (conta_formas_pago): cada forma con su proveedor, su estado en palabras y lo que le falta. Se
//     enciende o se apaga, y se marca si sale en el aviso de recobro (solo lo que funciona de verdad). Cada cambio se
//     guarda al pulsar y dice lo que ha pasado (regla 8). Nada se manda a ningún cliente desde aquí.
//   · El prefijo del número de pedido del TPV, para compartir el terminal con otro programa (Bitrix24) sin repetir números.
//   · Debajo, los proveedores (ComoTePagan): Stripe y el TPV del banco, con sus datos. Siguen también en Ajustes › Cobros.
// Es por empresa: QBO, Anny o cualquier otra, cada una con lo suyo (la empresa activa de arriba).

import { useState } from 'react'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { Boton, Campo, Chip, Tarjeta, Texto } from '@/modules/conta/diseno'
import { ejemploPedido, enElAviso, errorPrefijo, sePuedeAvisar, sePuedeEncender, textoEstado, tonoEstado, type FormaPago } from '@/modules/conta/lib/formasPago'
import { guardarFormaPago, guardarPrefijoRedsys, leerFormasPago } from '@/modules/conta/services/cobrosService'
import { ComoTePagan } from './ComoTePagan'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PagosYTpv() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(activa ? () => leerFormasPago(activa.id) : null, `${activa?.id}:${vuelta}:formas-pago`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [prefijo, setPrefijo] = useState<string | null>(null)

  if (!activa) return <p className="s-aviso-lista" data-tono="duda" role="status">Elige una empresa arriba para ver sus formas de pago.</p>
  if (datos.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer las formas de pago: {datos.error}</p>
  const formas = datos.datos
  if (!formas) return <div className="s-lista" aria-busy="true" aria-label="Cargando las formas de pago"><div className="s-lista-cargando" /></div>

  const tarjeta = formas.find((f) => f.forma === 'tarjeta')
  const prefijoEscrito = prefijo ?? tarjeta?.prefijo ?? ''
  const fallaPrefijo = errorPrefijo(prefijoEscrito)

  const cambiar = async (f: FormaPago, encendida: boolean, enAviso: boolean) => {
    setOcupado(f.forma); setAviso(null)
    try {
      const r = await guardarFormaPago(activa.id, f.forma, encendida, enAviso && encendida, f.orden, userName ?? null)
      setAviso({ ok: r.ok, texto: r.texto }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado ${f.nombre}: ${msg(e)}` }) }
    finally { setOcupado(null) }
  }
  const guardarPrefijo = async () => {
    if (fallaPrefijo) { setAviso({ ok: false, texto: fallaPrefijo }); return }
    setOcupado('prefijo'); setAviso(null)
    try {
      const r = await guardarPrefijoRedsys(activa.id, prefijoEscrito, userName ?? null)
      setAviso({ ok: r.ok, texto: r.texto }); setPrefijo(null); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha guardado el prefijo: ${msg(e)}` }) }
    finally { setOcupado(null) }
  }

  return (
    <div className="pg-dialogo-campos" data-prueba="pagos-y-tpv">
      <Tarjeta titulo={`Formas de pago de ${activa.nombre}`}
        apoyo="Enciende las que usa esta empresa y marca cuáles salen en el aviso de recobro. Solo sale en el aviso lo que funciona de verdad. Desde aquí no se manda nada a ningún cliente.">
        <ul className="pg-lista-simple" aria-label="Formas de pago">
          {formas.map((f) => (
            <li key={f.forma} data-forma={f.forma}>
              <div>
                <strong>{f.nombre}</strong>{' '}
                <Chip tono={tonoEstado(f)}>{textoEstado(f)}</Chip>
                {f.proveedor && <span className="pg-dialogo-nota"> · {f.proveedor}</span>}
              </div>
              <p className="pg-dialogo-nota">{f.que} {f.detalle}</p>
              <div>
                <label>
                  <input type="checkbox" checked={f.encendida} disabled={!sePuedeEncender(f) || ocupado !== null}
                    onChange={(e) => void cambiar(f, e.target.checked, f.enAviso)} />{' '}La usa
                </label>{'  '}
                <label title={sePuedeAvisar(f) ? undefined : 'Solo sale en el aviso lo que está encendido y funciona de verdad.'}>
                  <input type="checkbox" checked={f.enAviso && sePuedeAvisar(f)} disabled={!sePuedeAvisar(f) || ocupado !== null}
                    onChange={(e) => void cambiar(f, f.encendida, e.target.checked)} />{' '}Sale en el aviso de recobro
                </label>
                {f.decidido && <span className="pg-dialogo-nota"> · cambiado por {f.decidido.por ?? 'alguien'}{f.decidido.at ? ` el ${f.decidido.at.slice(8, 10)}/${f.decidido.at.slice(5, 7)}/${f.decidido.at.slice(0, 4)}` : ''}</span>}
              </div>
            </li>
          ))}
        </ul>
        <p className="pg-dialogo-nota"><strong>En el aviso de recobro saldría hoy:</strong> {enElAviso(formas)}</p>
      </Tarjeta>

      {tarjeta?.conTpv && (
        <Tarjeta titulo="Número de pedido del TPV"
          apoyo="Si compartes el terminal con otro programa (por ejemplo, Bitrix24), pon un prefijo para que Sumied no repita un número de pedido: el banco rechaza un pedido repetido en el mismo terminal."
          accion={<Boton variante="principal" onClick={() => void guardarPrefijo()} disabled={ocupado !== null || prefijo === null || fallaPrefijo !== null}>{ocupado === 'prefijo' ? 'Guardando…' : 'Guardar'}</Boton>}>
          <Campo etiqueta="Prefijo" error={fallaPrefijo} ayuda={ejemploPedido(prefijoEscrito)}>{(p) => (
            <Texto {...p} valor={prefijoEscrito} alCambiar={(x) => { setPrefijo(x); setAviso(null) }} inputMode="numeric" autoComplete="off" placeholder="Sin prefijo" />
          )}</Campo>
        </Tarjeta>
      )}

      {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}

      <ComoTePagan empresaId={activa.id} editar />
      <p className="pg-dialogo-nota">
        El TPV del banco y Stripe se guardan primero en pruebas: no cobran ni salen en ningún aviso. Pasar a real se pide al equipo de Sumied cuando lo hayas probado.
      </p>
    </div>
  )
}
