// src/modules/conta/impuestos/ConfirmarEnvio.tsx
//
// La última pregunta antes de mandar un 303, un 111 o un 115 a Hacienda: qué se manda, de quién, cuánto y cómo se paga.

import { Boton, Dialogo } from '@/modules/conta/diseno'
import { datosDelEnvio, type Envio } from './envio'
import type { Puerta } from './declaracion'

export function ConfirmarEnvio({ envio, puerta, enviando, alCerrar, alConfirmar }: {
  envio: Envio; puerta: Puerta | null; enviando: boolean; alCerrar: () => void; alConfirmar: () => void
}) {
  const prueba = puerta?.entorno === 'pruebas'
  return (
    <Dialogo titulo={prueba ? '¿Mandar esta prueba a Hacienda?' : '¿Presentar a Hacienda?'} alCerrar={enviando ? () => undefined : alCerrar}
      explicacion={prueba ? puerta.mensaje : 'Al enviarlo aceptas estos datos como tuyos.'}
      acciones={<>
        <Boton disabled={enviando} onClick={alCerrar}>Cancelar</Boton>
        <Boton variante="principal" disabled={enviando} onClick={alConfirmar}>{enviando ? 'Enviando…' : prueba ? 'Sí, mandar la prueba' : `Sí, presentar el ${envio.modelo}`}</Boton>
      </>}>
      <dl className="s-impuestos-envio" data-prueba="datos-del-envio">
        {datosDelEnvio(envio).map((x) => <div key={x.que}><dt>{x.que}</dt><dd>{x.valor}</dd></div>)}
      </dl>
      <p className="s-apoyo">Hacienda revisa el modelo al recibirlo. Si encuentra un error, no se presenta nada y te dice qué falla.</p>
    </Dialogo>
  )
}
