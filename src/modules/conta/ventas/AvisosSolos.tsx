// src/modules/conta/ventas/AvisosSolos.tsx
//
// FP2h (14/12), C7b2 (17/12) y SUS5 (Julio, 29/12: «el de recobros automático, los 3 más el de suspensión igual») · Ajustes › Pagos
// y TPV › «Recobro automático». Encendido, cada mañana a las 9:00 salen solos los avisos que tocan y, el día de suspensión de la
// empresa, la suspensión. Apagado de serie; solo un administrador.
//   · Antes de encender se enseña a quién le saldría algo mañana y a quién no, y por qué (conta_recobro_auto_prevision).
//   · Se puede dejar la suspensión para una persona.
//   · Nada sale si el cliente ha pagado o puede haberlo hecho, si está en pausa o si ya no debe: lo mira la base.
// Debajo, lo que hizo la última pasada (regla 8). Lo mismo llega por la campana, y la víspera, a quién se suspende.

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, Dialogo } from '@/modules/conta/diseno'
import { diaYHora } from '@/lib/fechas'
import { cambiarRecobroSolo, leerAvisosSolos, leerPrevisionSolo, type PrevistoSolo } from '@/modules/conta/services/cobrosService'
import { euros } from '../../../../supabase/functions/_shared/cobros/avisoCorreo.ts'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const dia = (f: string) => f.split('-').reverse().join('/')
const queLeSale = (c: Pick<PrevistoSolo, 'tipo' | 'n'>) => (c.tipo === 'suspension' ? 'suspensión' : `aviso ${c.n}`)

/** A quién le saldría algo mañana y a quién no: una fila por cliente que debe. Las dos listas suman los que deben. */
export function ListaPrevista({ clientes, el }: { clientes: readonly PrevistoSolo[]; el: string }) {
  const salen = clientes.filter((c) => !c.motivo)
  const no = clientes.filter((c) => c.motivo)
  const suma = (l: readonly PrevistoSolo[]) => euros(l.reduce((t, c) => t + c.importe_cent, 0))
  if (clientes.length === 0) return <p data-prueba="prevision-frase">Ahora mismo ningún cliente debe nada: mañana, {dia(el)}, no sale nada.</p>
  return (
    <>
      <p data-prueba="prevision-frase">
        <b>{clientes.length === 1 ? '1 cliente debe' : `${clientes.length} clientes deben`} {suma(clientes)}.</b>{' '}
        Mañana, {dia(el)}, a las 9:00 {salen.length === 0 ? 'no le saldría nada a nadie' : `${salen.length === 1 ? 'le saldría a 1' : `les saldría a ${salen.length}`} (${suma(salen)})`}{salen.length > 0 && no.length > 0 ? ` y a ${no.length} no (${suma(no)})` : ''}.
      </p>
      {salen.length > 0 && (
        <ul className="fp-apoyo" data-prueba="prevision-salen">
          {salen.map((c) => <li key={c.recibo}><b>{c.cliente}</b>: {queLeSale(c)}, {euros(c.importe_cent)}</li>)}
        </ul>
      )}
      {no.length > 0 && (
        <>
          <b>No les sale nada</b>
          <ul className="fp-apoyo" data-prueba="prevision-no-salen">
            {no.map((c) => <li key={c.recibo}><b>{c.cliente}</b>, {euros(c.importe_cent)}: {c.motivo}</li>)}
          </ul>
        </>
      )}
    </>
  )
}

export function AvisosSolos({ empresa, quien, envioEncendido }: { empresa: string; quien: string | null; envioEncendido: boolean }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerAvisosSolos(empresa), `${empresa}:${vuelta}:avisos-solos`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const [conSusp, setConSusp] = useState(true)
  const prevision = useLeer(abierto ? () => leerPrevisionSolo(empresa) : null, `${empresa}:${vuelta}:${abierto}:prevision-solo`)
  const d = datos.datos
  const encendido = !!d?.encendido
  const susp = !!d?.suspensionDesde
  const diaSusp = d?.suspensionDia ?? null
  const u = d?.ultima ?? null
  const cambiar = async (si: boolean) => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarRecobroSolo(empresa, si, conSusp && diaSusp != null, quien) }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false); setAbierto(false) }
  }
  const abrir = () => { setAviso(null); setConSusp(encendido ? susp : diaSusp != null); setAbierto(true) }
  const sinEnviar = (u?.detalle ?? []).filter((l) => !l.enviado)

  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Recobro automático" data-prueba="avisos-solos">
      <div>
        <b>Recobro automático</b>
        <p className="fp-apoyo" data-prueba="avisos-solos-estado">{encendido
          ? `Encendido: cada mañana a las 9:00 salen solos los avisos que tocan. ${susp && diaSusp ? `El día ${diaSusp}, si sigue sin pagar, sale sola la suspensión del servicio.` : 'La suspensión la confirma una persona.'}${d?.primerAvisoDesde ? '' : ' El primer aviso lo manda una persona.'}`
          : 'Apagado: los avisos y la suspensión los manda una persona desde «Hoy toca» en Recibos y cobros.'}
          {encendido && !envioEncendido ? ' Ojo: «Enviar los avisos a clientes» está apagado, así que no saldrá ninguno.' : ''}</p>
        <p className="fp-apoyo">No sale nada a quien ha pagado o puede haberlo hecho (banco, enlace o GoCardless), a quien está en pausa o a quien ya no debe.</p>
        {encendido && (
          <p className="fp-apoyo" data-prueba="avisos-solos-ultima">
            {u
              ? `Última pasada, ${diaYHora(u.at)}: ${u.enviados === 1 ? '1 correo enviado' : `${u.enviados} correos enviados`}${u.sinEnviar ? `, ${u.sinEnviar} sin enviar` : ''}.`
              : 'Aún no ha pasado ninguna mañana.'}
          </p>
        )}
        {encendido && sinEnviar.length > 0 && (
          <ul className="fp-apoyo" data-prueba="avisos-solos-sin-enviar">
            {sinEnviar.map((l) => <li key={`${l.recibo}:${l.tipo ?? 'aviso'}`}>{l.cliente} ({queLeSale({ tipo: l.tipo ?? 'aviso', n: l.n })}): {l.texto.replace(/^No ha salido: /, '')}</li>)}
          </ul>
        )}
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante={encendido ? 'secundario' : 'principal'} onClick={abrir} disabled={ocupado || !d}>{encendido ? 'Ver o cambiar' : 'Encender'}</Boton>
      {abierto && (
        <Dialogo titulo={encendido ? 'Recobro automático' : 'Encender el recobro automático'} alCerrar={() => setAbierto(false)}
          acciones={<>
            {encendido && <Boton variante="secundario" onClick={() => void cambiar(false)} disabled={ocupado}>Apagar</Boton>}
            <Boton variante="principal" onClick={() => void cambiar(true)} disabled={ocupado || !prevision.datos || !envioEncendido || (encendido && conSusp === susp)}>
              {encendido ? 'Guardar el cambio' : 'Encender'}
            </Boton>
          </>}>
          {prevision.error && <p role="alert">No se ha podido leer a quién le saldría: {prevision.error}</p>}
          {!prevision.datos && !prevision.error && <div className="s-lista" aria-busy="true" aria-label="Mirando a quién le saldría algo"><div className="s-lista-cargando" /></div>}
          {prevision.datos && <ListaPrevista clientes={prevision.datos.clientes} el={prevision.datos.dia} />}
          {diaSusp != null
            ? <label className="fp-check"><input type="checkbox" checked={conSusp} onChange={(e) => setConSusp(e.target.checked)} /> También la suspensión del servicio, el día {diaSusp}. Sin marcar, la confirma una persona.</label>
            : <p className="fp-apoyo">Sin día de suspensión, solo salen los avisos. Se pone en el calendario, aquí abajo.</p>}
          {!envioEncendido && <p role="alert">Enciende antes «Enviar los avisos a clientes»: sin él no sale ningún correo.</p>}
        </Dialogo>
      )}
    </div>
  )
}
