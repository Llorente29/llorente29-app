// src/modules/conta/gestoria/r24/RecobroAjustes.tsx
//
// R24 · paso 3 · Ajustes › Cobros › «Impagados: avisos con enlace de pago», en una empresa de gestoría:
//   · «Reclamar solo»: el interruptor de la empresa, APAGADO de serie. Solo lo cambia un administrador (Julio); los demás
//     lo ven, con la frase de quién y cuándo. Apagado, no sale ningún aviso, tampoco confirmándolo;
//   · cada cuántos días y cuántos avisos (de serie 3 y 3), con la frase «3 avisos: los días 0, 3 y 6. El día 9, lo
//     decide QBO.» mientras se escribe;
//   · el texto del aviso (asunto y cuerpo), con la vista previa al lado. Es un BORRADOR: lo aprueban Julio y QBO;
//   · si falta el TPV, la línea que lo dice (sin él no hay enlace ni aviso).
// Guardar confirma o falla en pantalla, con la frase de la base (regla 8).

import { useState } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { useGestoria } from '@/modules/conta/marco/nuevo/contexto'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { ajustesValidos, textoAjustes } from '../../../../../supabase/functions/_shared/cobros/recobro'
import { ASUNTO_DE_SERIE, CUERPO_DE_SERIE, MARCAS_RECOBRO, correoRecobro, textoNoVale } from '../../../../../supabase/functions/_shared/cobros/recobroCorreo'
import { cambiarReclamarSolo, guardarAjustesRecobro, leerRecobro, type DatosRecobro } from '@/modules/conta/services/recobroService'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function RecobroAjustesEnCobros() {
  const { activa } = useEmpresas()
  const { userName } = useCuentaConta()
  const gestoria = useGestoria()
  // Al volver a leer (tras guardar o cambiar el interruptor) se queda a la vista lo que había: no se pierde la frase.
  const d = useLeerConservando(gestoria === true && activa ? () => leerRecobro(activa.id) : null, `${activa?.id}:${gestoria === true}:r24-ajustes`, String(activa?.id))
  if (gestoria !== true || !activa) return null
  if (d.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">No se han podido leer los avisos de los impagados: {d.error}</p>
  if (!d.datos) return null
  return <RecobroAjustes empresaId={activa.id} d={d.datos} quien={userName ?? null} alCambiar={d.recargar} />
}

export function RecobroAjustes({ empresaId, d, quien, alCambiar }: { empresaId: string; d: DatosRecobro; quien: string | null; alCambiar: () => void }) {
  const [cada, setCada] = useState(String(d.ajustes.cadaDias))
  const [avisos, setAvisos] = useState(String(d.ajustes.avisos))
  const [asunto, setAsunto] = useState(d.ajustes.asunto ?? ASUNTO_DE_SERIE)
  const [cuerpo, setCuerpo] = useState(d.ajustes.cuerpo ?? CUERPO_DE_SERIE)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const a = { cadaDias: Number(cada), avisos: Number(avisos) }
  const malAjuste = ajustesValidos(a)
  const malTexto = textoNoVale(asunto, cuerpo)
  const previa = correoRecobro({ asunto, cuerpo }, { cliente: 'Cliente de Ejemplo, S.L.', mes: d.hoy.slice(0, 7) || '2026-11', devueltoCent: 4840, empresa: d.empresa, enlace: '[enlace de pago]', n: 1, de: malAjuste ? 3 : a.avisos })

  const guardar = async () => {
    if (malAjuste || malTexto) return
    setOcupado(true); setAviso(null)
    try {
      // El borrador de serie se guarda vacío: así, si cambia el de Sumied, la empresa lo recibe.
      const r = await guardarAjustesRecobro(empresaId, a.cadaDias, a.avisos, asunto.trim() === ASUNTO_DE_SERIE ? '' : asunto, cuerpo.trim() === CUERPO_DE_SERIE ? '' : cuerpo, quien)
      setAviso({ ok: true, texto: r.frase }); alCambiar()
    } catch (e) { setAviso({ ok: false, texto: `No se ha guardado: ${msg(e)}` }) } finally { setOcupado(false) }
  }
  const interruptor = async (on: boolean) => {
    setOcupado(true); setAviso(null)
    try { const r = await cambiarReclamarSolo(empresaId, on, quien); setAviso({ ok: true, texto: r.frase }); alCambiar() }
    catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) } finally { setOcupado(false) }
  }

  return (
    <Tarjeta titulo="Impagados: avisos con enlace de pago" apoyo="A un recibo devuelto se le manda un correo con un enlace para pagar con tarjeta lo devuelto más 2,00 € de gastos de devolución. Ningún aviso sale sin que una persona lo confirme."
      accion={<Boton variante="principal" data-prueba="recobro-guardar" onClick={() => void guardar()} disabled={ocupado || !!malAjuste || !!malTexto}>{ocupado ? 'Guardando…' : 'Guardar'}</Boton>}>
      <div className="pg-dialogo-campos" data-prueba="ajustes-recobro">
        {d.faltaTpv && <p className="r24-aviso" data-tono="duda" role="note" data-prueba="recobro-falta-tpv">{d.faltaTpv}</p>}
        {d.faltaGmail
          ? <p className="r24-aviso" data-tono="duda" role="note" data-prueba="recobro-falta-gmail">{d.faltaGmail}</p>
          : d.gmailDesde && <p className="pg-dialogo-nota" data-prueba="recobro-desde">Los avisos salen desde {d.gmailDesde}, el mismo correo de las facturas.</p>}
        <div className="r24-interruptor" data-prueba="reclamar-solo-estado">
          <span><strong>Reclamar solo</strong> · {d.ajustes.reclamarSolo ? 'encendido: los avisos de cada día salen cuando una persona los confirma' : 'apagado: no sale ningún aviso, tampoco confirmándolo'}</span>
          <Boton variante={d.ajustes.reclamarSolo ? undefined : 'principal'} disabled={ocupado || !d.esAdmin} onClick={() => void interruptor(!d.ajustes.reclamarSolo)} data-prueba="reclamar-solo">
            {d.ajustes.reclamarSolo ? 'Apagar' : 'Encender'}
          </Boton>
        </div>
        <p className="pg-dialogo-nota">
          {d.esAdmin ? 'Solo lo cambia un administrador.' : 'Solo lo cambia un administrador de la cuenta.'}
          {d.ajustes.reclamarSoloPor && d.ajustes.reclamarSoloAt ? ` Cambiado por ${d.ajustes.reclamarSoloPor} el ${d.ajustes.reclamarSoloAt.slice(8, 10)}/${d.ajustes.reclamarSoloAt.slice(5, 7)}.` : ''}
        </p>
        <div className="r24-dos">
          <label className="r24-dato">Entre aviso y aviso (días)
            <input type="number" min={1} max={15} value={cada} onChange={(e) => { setCada(e.target.value); setAviso(null) }} data-prueba="recobro-cada" style={{ minHeight: 44, font: 'inherit', padding: '0 10px', border: '1px solid var(--s-borde-control)', borderRadius: 8 }} />
          </label>
          <label className="r24-dato">Cuántos avisos, como mucho
            <input type="number" min={1} max={5} value={avisos} onChange={(e) => { setAvisos(e.target.value); setAviso(null) }} data-prueba="recobro-avisos" style={{ minHeight: 44, font: 'inherit', padding: '0 10px', border: '1px solid var(--s-borde-control)', borderRadius: 8 }} />
          </label>
        </div>
        <p className="pg-dialogo-nota" data-prueba="recobro-frase">{malAjuste ?? textoAjustes(a)}</p>
        <div className="r24-ajustes-texto">
          <div>
            <label className="r24-dato">Asunto
              <input type="text" value={asunto} onChange={(e) => { setAsunto(e.target.value); setAviso(null) }} data-prueba="recobro-asunto" style={{ minHeight: 44, font: 'inherit', padding: '0 10px', border: '1px solid var(--s-borde-control)', borderRadius: 8 }} />
            </label>
            <label className="r24-dato" style={{ marginTop: 10 }}>Texto del aviso
              <textarea value={cuerpo} onChange={(e) => { setCuerpo(e.target.value); setAviso(null) }} data-prueba="recobro-cuerpo" />
            </label>
            <p className="pg-dialogo-nota">Se rellenan solas: {MARCAS_RECOBRO.map((m) => `{${m}}`).join(', ')}. Borrador: lo aprueban Julio y QBO antes de encender.</p>
            {malTexto && <p className="r24-aviso" data-tono="mal" role="alert">{malTexto}</p>}
          </div>
          <div className="r24-asi" data-prueba="recobro-previa">
            <span className="r24-suave">Así le llega (con un cliente de ejemplo) · {previa.asunto}</span>
            <pre>{previa.texto}</pre>
          </div>
        </div>
        {d.ajustes.cambiadoPor && d.ajustes.cambiadoAt && <p className="pg-dialogo-nota">Cambiado por {d.ajustes.cambiadoPor} el {d.ajustes.cambiadoAt.slice(8, 10)}/{d.ajustes.cambiadoAt.slice(5, 7)}/{d.ajustes.cambiadoAt.slice(0, 4)}.</p>}
        {aviso && <p className="s-aviso-lista" data-tono={aviso.ok ? 'seguro' : 'falta'} role={aviso.ok ? 'status' : 'alert'} data-prueba="recobro-aviso">{aviso.texto}</p>}
      </div>
    </Tarjeta>
  )
}
