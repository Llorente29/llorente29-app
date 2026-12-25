// src/modules/conta/empresa/EnvioAutomatico.tsx
//
// «Envío automático», dentro de «Envío de facturas a clientes» (Ajustes › Ejercicio): si las facturas que Sumied emite sola (la de cada nota
// de cargo al cobrarse y las de la emisión sola del mes) salen solas al cliente. Uno por empresa, DESCONECTADO al nacer. Lo ve cualquiera de
// la cuenta; lo cambia solo el administrador de Sumied, y lo comprueba la base (conta_envio_solo_poner), que apunta quién y cuándo.
// Conectar pide confirmación y dice cuántas saldrían ya. El aviso de cargo no tiene que ver con esto.

import { useEffect, useState } from 'react'
import { Resultado } from '@/modules/conta/empresa/campos'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { diaMadrid } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { leerEnvioAutomatico, ponerEnvioAutomatico, type EnvioAutomatico as Datos } from '@/modules/conta/services/enviarFacturasService'
import { estadoEnvioAutomatico, preguntaAlConectar } from '@/modules/conta/empresa/envioAutomaticoTexto'

export function EnvioAutomatico({ companyId, envioEncendido }: { companyId: string; envioEncendido: boolean }) {
  const [d, setD] = useState<Datos | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [preguntando, setPreguntando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    leerEnvioAutomatico(companyId).then((x) => { if (vivo) { setD(x); setError(null) } }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [companyId, vuelta])

  async function poner(conectar: boolean) {
    setOcupado(true); setHecho(null); setFallo(null); setPreguntando(false)
    try { setHecho((await ponerEnvioAutomatico(companyId, conectar)).frase); setVuelta((v) => v + 1) }
    catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  return (
    <div data-prueba="envio-automatico">
      <h3 style={{ margin: '18px 0 6px', fontSize: 16 }}>Envío automático</h3>
      {error && <p className="cx-ayuda cxt-ambar" role="note">No he podido leer el envío automático: {error}</p>}
      {d && (
        <>
          <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="envio-automatico-estado">
            <strong>{d.conectado ? 'Conectado' : 'Desconectado'}</strong>{d.at ? ` desde el ${fechaLarga(diaMadrid(d.at))}${d.por ? ` (${d.por})` : ''}` : ''}. {estadoEnvioAutomatico(d, envioEncendido).join(' ')}
          </p>
          {d.puede && !preguntando && (
            <div style={{ marginTop: 10 }}>
              {d.conectado
                ? <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void poner(false) }}>Desconectar el envío automático</button>
                : <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { setHecho(null); setFallo(null); setPreguntando(true) }}>Conectar el envío automático</button>}
            </div>
          )}
          {d.puede && preguntando && (
            <div role="group" aria-label="Conectar el envío automático" style={{ marginTop: 10 }} data-prueba="envio-automatico-pregunta">
              <p style={{ margin: '0 0 8px' }}>{preguntaAlConectar(d)}</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void poner(true) }}>Sí, conectar</button>
                <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => setPreguntando(false)}>Cancelar</button>
              </div>
            </div>
          )}
        </>
      )}
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}
