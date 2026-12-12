// src/modules/conta/esqueleto/analiticaSabida.ts
//
// F25 · D6b · ¿Ya se sabe la analítica de la empresa? La analítica es DE UNA EMPRESA: mientras no se sabe cuál es la
// empresa (la lista de empresas aún no ha llegado al cargar la página), tampoco se sabe su analítica.
//
// Por qué (D6b, e2e 48516673627): al recargar /conta/documentos/nueva, la ficha recibida pidió los proveedores (de la
// cuenta) antes de que llegara la lista de empresas. El contexto se leía con la empresa en blanco y decía «sabida» (sin
// ejes): la ficha se pintaba, ponía el foco en «Fecha factura» y, al llegar la empresa, la clave cambiaba, «sabida»
// volvía a false y la ficha se despintaba y se volvía a pintar. El foco se perdía sin volver (ya estaba «puesto» para
// esta ficha: 1366, `#kf-fecha` sin foco) o se perdía en mitad de escribir el proveedor («Ficha U»: el resto de las
// teclas y el Intro fueron al vacío, 1456). Ganarle o no esa carrera a la lista de empresas era cuestión de milésimas.
//
// Núcleo puro: se prueba sin React ni base (tests/unit/modules/conta/d6b/analiticaSabida.test.ts).

/** Lo que hace falta para decirlo: lo del contexto ya leído, lo dicho antes de tiempo y si la empresa ya se sabe. */
export interface PiezasAnalitica<A> {
  /** ¿Ya se sabe cuál es la empresa? (la lista de empresas ha llegado). Sin saberla, nada de lo de la empresa se sabe. */
  empresaSabida: boolean
  /** El contexto leído es el de esta cuenta y esta empresa. */
  alDia: boolean
  /** Si esa lectura falló. */
  error: string | null
  /** La analítica del contexto leído. */
  delContexto: A | null | undefined
  /** La dicha en cuanto se leyó (antes que el resto del contexto), si es de esta cuenta y esta empresa. */
  temprana: { analitica: A | null } | null
}

/**
 * Los ejes y si ya se saben. Sabida: en cuanto se leen (antes que el resto del contexto) o al acabar de leerlo (también
 * si falla: entonces null, «como antes del S01») — pero solo con la empresa ya sabida: así no pasa nunca de sabida a no
 * sabida mientras carga la página (lo que despintaba la ficha recibida con el foco dentro).
 */
export function analiticaSabida<A>({ empresaSabida, alDia, error, delContexto, temprana }: PiezasAnalitica<A>): { sabida: boolean; ejes: A | null } {
  if (!empresaSabida) return { sabida: false, ejes: null }
  return {
    sabida: alDia || !!temprana,
    ejes: alDia && error === null ? delContexto ?? null : temprana?.analitica ?? null,
  }
}
