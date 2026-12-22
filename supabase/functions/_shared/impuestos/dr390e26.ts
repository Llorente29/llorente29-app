// supabase/functions/_shared/impuestos/dr390e26.ts
//
// NO SE TOCA A MANO: lo escribe scripts/conta/impuestos/dr390.mjs desde
// docs/conta/referencia/dr390e2026.json (y este, desde el Excel oficial de la AEAT
// dr390e2026.xlsx, vers. 1.00, sha256 5ce047995347c2b5ad6e5d4e407f126eeb9bd214602ed7c99e9f85175176ec15).

export interface CampoDr { n: number; pos: number | null; lon: number | null; tipo: string | null; descripcion: string; casilla: string | null; constante: string | null; validacion: string | null }
export interface HojaDr { campos: CampoDr[]; total: number | null }

export const DR390E26 = {
  "version": "1.00",
  "sha256": "5ce047995347c2b5ad6e5d4e407f126eeb9bd214602ed7c99e9f85175176ec15",
  "hojas": {
    "DP39000": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Discriminante",
          "casilla": null,
          "constante": "0",
          "validacion": "Constante \"0\""
        },
        {
          "n": 4,
          "pos": 7,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Ejercicio de devengo (EEEE)",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 5,
          "pos": 11,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Periodo (PP)",
          "casilla": null,
          "constante": "0A",
          "validacion": "\"0A\""
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Tipo y cierre",
          "casilla": null,
          "constante": "0000>",
          "validacion": "\"0000>\""
        },
        {
          "n": 7,
          "pos": 18,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Constante",
          "casilla": null,
          "constante": "<AUX>",
          "validacion": "\"<AUX>\""
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 70,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 9,
          "pos": 93,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Versión del Programa",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 1"
        },
        {
          "n": 10,
          "pos": 97,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 11,
          "pos": 101,
          "lon": 9,
          "tipo": "An",
          "descripcion": "NIF Empresa Desarrollo",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 1"
        },
        {
          "n": 12,
          "pos": 110,
          "lon": 213,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 13,
          "pos": 323,
          "lon": 6,
          "tipo": "An",
          "descripcion": "Constante",
          "casilla": null,
          "constante": "</AUX>",
          "validacion": "\"</AUX>\""
        },
        {
          "n": 14,
          "pos": 329,
          "lon": null,
          "tipo": "An",
          "descripcion": "Contenido del fichero. Aquí se debe incluir el contenido de las páginas correspondientes a la declaración según el formato descrito para cada página en este mismo documento",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 15,
          "pos": null,
          "lon": 18,
          "tipo": "An",
          "descripcion": "Constante. </T+ modelo+discriminante+Ejercicio+periodo+Tipo+>",
          "casilla": null,
          "constante": "</T3900EEEEPP0000>",
          "validacion": "\"</T3900EEEEPP0000>\""
        }
      ],
      "total": null
    },
    "DP39001": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "01000",
          "validacion": "OBLIGATORIO Constante \"01000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 1,
          "tipo": "A",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 7,
          "pos": 14,
          "lon": 9,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - NIF.",
          "casilla": null,
          "constante": null,
          "validacion": "OBLIGATORIO Cualquier NIF válido PF o PJ."
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 60,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Apellidos o Razón Social.",
          "casilla": null,
          "constante": null,
          "validacion": "OBLIGATORIO"
        },
        {
          "n": 9,
          "pos": 83,
          "lon": 20,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Nombre.",
          "casilla": null,
          "constante": null,
          "validacion": "OBLIGATORIO (persona fisica)"
        },
        {
          "n": 10,
          "pos": 103,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "2. Devengo - Ejercicio.",
          "casilla": null,
          "constante": null,
          "validacion": "OBLIGATORIO"
        },
        {
          "n": 11,
          "pos": 107,
          "lon": 2,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 12,
          "pos": 109,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Registro de devolución mensual.",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 13,
          "pos": 110,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Regimen especial del grupo de entidades",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 14,
          "pos": 111,
          "lon": 7,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Número de grupo",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 15,
          "pos": 118,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - dominante?",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 16,
          "pos": 119,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - dependiente?",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 17,
          "pos": 120,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Tipo régimen especial aplicable. Art 163 sexies.cinco. Si o No",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" - blanco, \"1\" - Si, \"2\" .- No"
        },
        {
          "n": 18,
          "pos": 121,
          "lon": 9,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - NIF entidad dominante",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 19,
          "pos": 130,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Concurso acreedores en este ejercicio",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" - blanco, \"1\" - Si, \"2\" .- No"
        },
        {
          "n": 20,
          "pos": 131,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Regimen especial del criterio de caja",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" - blanco, \"1\" - Si, \"2\" .- No"
        },
        {
          "n": 21,
          "pos": 132,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Ha sido destinatario del régimen especial del criterio de caja",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" - blanco, \"1\" - Si, \"2\" .- No"
        },
        {
          "n": 22,
          "pos": 133,
          "lon": 1,
          "tipo": "An",
          "descripcion": "1. Sujeto pasivo - Sujeto pasivo con derecho a deducir pago a cuenta de entregas de gasolinas, gasóleos y biocarburantes posteriores a la ultimación del régimen de depósito distinto del aduanero",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" - Si, \"2\" .- No"
        },
        {
          "n": 23,
          "pos": 134,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "2. Devengo - Sustitutiva?",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 24,
          "pos": 135,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "2. Devengo - Sustitutiva por rectificación de cuotas?",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 25,
          "pos": 136,
          "lon": 13,
          "tipo": "An",
          "descripcion": "2. Devengo - Nº justificante declaración anterior",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 26,
          "pos": 149,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Principal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 27,
          "pos": 189,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Principal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 28,
          "pos": 192,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Principal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 29,
          "pos": 196,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Otras - 1ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 30,
          "pos": 236,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Otras 1ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 31,
          "pos": 239,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Otras 1º",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 32,
          "pos": 243,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Otras - 2ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 33,
          "pos": 283,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Otras 2ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 34,
          "pos": 286,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Otras 2º",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 35,
          "pos": 290,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Otras - 3ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 36,
          "pos": 330,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Otras 3ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 37,
          "pos": 333,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Otras 3º",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 38,
          "pos": 337,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Otras - 4ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 39,
          "pos": 377,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Otras 4ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 40,
          "pos": 380,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Otras 4º",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 41,
          "pos": 384,
          "lon": 40,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - A - Actividades - Otras - 5ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 42,
          "pos": 424,
          "lon": 3,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - B - Código de actividad - Otras 5ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 43,
          "pos": 427,
          "lon": 4,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - C -Epígrafe I.A.E. - Otras 5º",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 44,
          "pos": 431,
          "lon": 1,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - D - Declaración anual operac. con terceras personas.",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\" ó \"1\""
        },
        {
          "n": 45,
          "pos": 432,
          "lon": 9,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - Declaración conjunta - NIF.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 46,
          "pos": 441,
          "lon": 37,
          "tipo": "An",
          "descripcion": "3. Datos estadísticos - Declaración conjunta - Razón social",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 47,
          "pos": 478,
          "lon": 9,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - NIF.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 48,
          "pos": 487,
          "lon": 80,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Apellidos y Nombre/Razón social",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 49,
          "pos": 567,
          "lon": 2,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Calle/Pza./Avda.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 50,
          "pos": 569,
          "lon": 17,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Nombre de la vía pública",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 51,
          "pos": 586,
          "lon": 5,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Número",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 52,
          "pos": 591,
          "lon": 2,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Esc.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 53,
          "pos": 593,
          "lon": 2,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Piso",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 54,
          "pos": 595,
          "lon": 2,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Prta.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 55,
          "pos": 597,
          "lon": 9,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Teléfono",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 56,
          "pos": 606,
          "lon": 20,
          "tipo": "A",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Municipio",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 57,
          "pos": 626,
          "lon": 15,
          "tipo": "A",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Provincia",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 58,
          "pos": 641,
          "lon": 5,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Físicas/Comunid. Bienes - Represent. - Código Postal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 59,
          "pos": 646,
          "lon": 80,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 1 - Nombre y Apellidos",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 60,
          "pos": 726,
          "lon": 9,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 1 - NIF",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 61,
          "pos": 735,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 1 - Fecha Poder (DDMMAAAA)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 62,
          "pos": 743,
          "lon": 12,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 1 - Notaría",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 63,
          "pos": 755,
          "lon": 80,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 2 - Nombre y Apellidos",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 64,
          "pos": 835,
          "lon": 9,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 2 - NIF",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 65,
          "pos": 844,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 2 - Fecha Poder (DDMMAAAA)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 66,
          "pos": 852,
          "lon": 12,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 2 - Notaría",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 67,
          "pos": 864,
          "lon": 80,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 3 - Nombre y Apellidos",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 68,
          "pos": 944,
          "lon": 9,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 3 - NIF",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 69,
          "pos": 953,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 3 - Fecha Poder (DDMMAAAA)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 70,
          "pos": 961,
          "lon": 12,
          "tipo": "An",
          "descripcion": "4. Representante - Personas Jurídicas - Represent. 3 - Notaría",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 71,
          "pos": 973,
          "lon": 21,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco) Incluye Nº Referencia PADRE's",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 72,
          "pos": 994,
          "lon": 13,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco) Sello electrónico",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 73,
          "pos": 1007,
          "lon": 20,
          "tipo": "An",
          "descripcion": "Identificador cliente EEDD. RESERVADO PARA LAS EEDD.",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 74,
          "pos": 1027,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 75,
          "pos": 1177,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39001000>",
          "validacion": "OBLIGATORIO Constante \"</T39001000>\""
        }
      ],
      "total": 1188
    },
    "DP39002": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "02000",
          "validacion": "OBLIGATORIO Constante \"02000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En Blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 0% - Base imponible [700]",
          "casilla": "700",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 0% - Cuota [701]",
          "casilla": "701",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 2% - Base imponible [667]",
          "casilla": "667",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 2% - Cuota [668]",
          "casilla": "668",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 4% - Base imponible [01]",
          "casilla": "01",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 4% - Cuota [02]",
          "casilla": "02",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 5% - Base imponible [702]",
          "casilla": "702",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 5% - Cuota [703]",
          "casilla": "703",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 7,5% - Base imponible [669]",
          "casilla": "669",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 7,5% - Cuota [670]",
          "casilla": "670",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 10% - Base imponible [03]",
          "casilla": "03",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 10% - Cuota [04]",
          "casilla": "04",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 21% - Base imponible [05]",
          "casilla": "05",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. ordin. - Tipo 21% - Cuota [06]",
          "casilla": "06",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 0% - Base imponible [704]",
          "casilla": "704",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 0% - Cuota [705]",
          "casilla": "705",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 22,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 2% - Base imponible [671]",
          "casilla": "671",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 23,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 2% - Cuota [672]",
          "casilla": "672",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 24,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 4% - Base imponible [500]",
          "casilla": "500",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 4% - Cuota [501]",
          "casilla": "501",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 5% - Base imponible [706]",
          "casilla": "706",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 27,
          "pos": 370,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 5% - Cuota [707]",
          "casilla": "707",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 28,
          "pos": 387,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 7,5% - Base imponible [673]",
          "casilla": "673",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 29,
          "pos": 404,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 7,5% - Cuota [674]",
          "casilla": "674",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 30,
          "pos": 421,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 10% - Base imponible [502]",
          "casilla": "502",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 31,
          "pos": 438,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 10% - Cuota [503]",
          "casilla": "503",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 455,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 21% - Base imponible [504]",
          "casilla": "504",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 472,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - operaciones intragrupo - Tipo 21% - Cuota [505]",
          "casilla": "505",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 489,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 0% - Base imponible [708]",
          "casilla": "708",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 35,
          "pos": 506,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 0% - Cuota [709]",
          "casilla": "709",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 36,
          "pos": 523,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 2% - Base imponible [675]",
          "casilla": "675",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 37,
          "pos": 540,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 2% - Cuota [676]",
          "casilla": "676",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 38,
          "pos": 557,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 4% - Base imponible [643]",
          "casilla": "643",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 574,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 4% - Cuota [644]",
          "casilla": "644",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 40,
          "pos": 591,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 5% - Base imponible [710]",
          "casilla": "710",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 41,
          "pos": 608,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 5% - Cuota [711]",
          "casilla": "711",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 42,
          "pos": 625,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 7,5% - Base imponible [677]",
          "casilla": "677",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 43,
          "pos": 642,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 7,5% - Cuota [678]",
          "casilla": "678",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 44,
          "pos": 659,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 10% - Base imponible [645]",
          "casilla": "645",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 676,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 10% - Cuota [646]",
          "casilla": "646",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 693,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 21% - Base imponible [647]",
          "casilla": "647",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 47,
          "pos": 710,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base imponible y cuota - regimen especial criterio caja - Tipo 21% - Cuota [648]",
          "casilla": "648",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 48,
          "pos": 727,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 0% - Base imponible [712]",
          "casilla": "712",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 49,
          "pos": 744,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 0% - Cuota [713]",
          "casilla": "713",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 50,
          "pos": 761,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 2% - Base imponible [679]",
          "casilla": "679",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 51,
          "pos": 778,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 2% - Cuota [680]",
          "casilla": "680",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 52,
          "pos": 795,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 4% - Base imponible [07]",
          "casilla": "07",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 53,
          "pos": 812,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 4% - Cuota [08]",
          "casilla": "08",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 54,
          "pos": 829,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 5% - Base imponible [714]",
          "casilla": "714",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 55,
          "pos": 846,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 5% - Cuota [715]",
          "casilla": "715",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 56,
          "pos": 863,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 7,5% - Base imponible [681]",
          "casilla": "681",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 57,
          "pos": 880,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 7,5% - Cuota [682]",
          "casilla": "682",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 58,
          "pos": 897,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 10% - Base imponible [09]",
          "casilla": "09",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 59,
          "pos": 914,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 10% - Cuota [10]",
          "casilla": "10",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 60,
          "pos": 931,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 21% - Base imponible [11]",
          "casilla": "11",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 61,
          "pos": 948,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. bienes usados - Tipo 21% - Cuota [12]",
          "casilla": "12",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 62,
          "pos": 965,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. agencias viajes - Tipo 21% - Base imponible [13]",
          "casilla": "13",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 63,
          "pos": 982,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Reg. espec. agencias viajes - Tipo 21% - Cuota [14]",
          "casilla": "14",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 64,
          "pos": 999,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 0% - Base imponible [716]",
          "casilla": "716",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 65,
          "pos": 1016,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 0% - Cuota [717]",
          "casilla": "717",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 66,
          "pos": 1033,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 2% - Base imponible [683]",
          "casilla": "683",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 67,
          "pos": 1050,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 2% - Cuota [684]",
          "casilla": "684",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 68,
          "pos": 1067,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 4% - Base imponible [21]",
          "casilla": "21",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 69,
          "pos": 1084,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 4% - Cuota [22]",
          "casilla": "22",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 70,
          "pos": 1101,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 5% - Base imponible [718]",
          "casilla": "718",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 71,
          "pos": 1118,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 5% - Cuota [719]",
          "casilla": "719",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 72,
          "pos": 1135,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 7,5% - Base imponible [685]",
          "casilla": "685",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 73,
          "pos": 1152,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 7,5% - Cuota [686]",
          "casilla": "686",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 74,
          "pos": 1169,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 10% - Base imponible [23]",
          "casilla": "23",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 75,
          "pos": 1186,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 10% - Cuota [24]",
          "casilla": "24",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 76,
          "pos": 1203,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 21% - Base imponible [25]",
          "casilla": "25",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 77,
          "pos": 1220,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. bienes - Tipo 21% - Cuota [26]",
          "casilla": "26",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 78,
          "pos": 1237,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 0% - Base Imponible [720]",
          "casilla": "720",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 79,
          "pos": 1254,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 0% - Cuota [721]",
          "casilla": "721",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 80,
          "pos": 1271,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 2% - Base Imponible [687]",
          "casilla": "687",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 81,
          "pos": 1288,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 2% - Cuota [688]",
          "casilla": "688",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 82,
          "pos": 1305,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 4% - Base Imponible [545]",
          "casilla": "545",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 83,
          "pos": 1322,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 4% - Cuota [546]",
          "casilla": "546",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 84,
          "pos": 1339,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 5% - Base Imponible [722]",
          "casilla": "722",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 85,
          "pos": 1356,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 5% - Cuota [723]",
          "casilla": "723",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 86,
          "pos": 1373,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 7,5% - Base Imponible [689]",
          "casilla": "689",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 87,
          "pos": 1390,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 7,5% - Cuota [690]",
          "casilla": "690",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 88,
          "pos": 1407,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 10% - Base Imponible [547]",
          "casilla": "547",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 89,
          "pos": 1424,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 10% - Cuota [548]",
          "casilla": "548",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 90,
          "pos": 1441,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 21% - Base Imponible [551]",
          "casilla": "551",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 91,
          "pos": 1458,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Adquis. intracomunit. servicios - Tipo 21% - Cuota [552]",
          "casilla": "552",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 92,
          "pos": 1475,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - IVA deveng. invers. sujeto pasivo - Base imponible [27]",
          "casilla": "27",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 93,
          "pos": 1492,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - IVA deveng. invers. sujeto pasivo - Cuota [28]",
          "casilla": "28",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 94,
          "pos": 1509,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases y cuotas - Base imponible [29]",
          "casilla": "29",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 95,
          "pos": 1526,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases y cuotas - Cuota [30]",
          "casilla": "30",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 96,
          "pos": 1543,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases y cuotas intragrupo - Base [649]",
          "casilla": "649",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 97,
          "pos": 1560,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases y cuotas intragrupo - Cuota [650]",
          "casilla": "650",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 98,
          "pos": 1577,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases/cuotas concurso acreedores - Base imponible [31]",
          "casilla": "31",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 99,
          "pos": 1594,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modificac. bases/cuotas concurso acreedores - Cuota [32]",
          "casilla": "32",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 100,
          "pos": 1611,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Total bases y cuotas IVA - Base imponible [33]",
          "casilla": "33",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 101,
          "pos": 1628,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Total bases y cuotas IVA - Cuota [34]",
          "casilla": "34",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 102,
          "pos": 1645,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 103,
          "pos": 1795,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39002000>",
          "validacion": "OBLIGATORIO Constante \"</T39002000>\""
        }
      ],
      "total": 1806
    },
    "DP3900B": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "02B00",
          "validacion": "OBLIGATORIO Constante \"02B00\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En Blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0% - Base imponible [663]",
          "casilla": "663",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0% - Cuota [664]",
          "casilla": "664",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,26% - Base imponible [691]",
          "casilla": "691",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,26% - Cuota [692]",
          "casilla": "692",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,5% - Base imponible [35]",
          "casilla": "35",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,5% - Cuota [36]",
          "casilla": "36",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,62% - Base imponible [665]",
          "casilla": "665",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 0,62% - Cuota [666]",
          "casilla": "666",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1% - Base imponible [693]",
          "casilla": "693",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1% - Cuota [694]",
          "casilla": "694",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1,4% - Base imponible [599]",
          "casilla": "599",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1,4% - Cuota [600]",
          "casilla": "600",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 5,2% - Base imponible [601]",
          "casilla": "601",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 5,2% - Cuota [602]",
          "casilla": "602",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1,75% - Base imponible [41]",
          "casilla": "41",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Recargo de equivalencia - Tipo 1,75% - Cuota [42]",
          "casilla": "42",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 22,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modific. recargo equivalencia - Base imponible [43]",
          "casilla": "43",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 23,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modific. recargo equivalencia - Cuota [44]",
          "casilla": "44",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modific. recargo equiv. Concurso acreedores - Base imponible [45]",
          "casilla": "45",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Modific. recargo equiv. Concurso acreedores - Cuota [46]",
          "casilla": "46",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Base Imponible y cuota - Total cuotas IVA y recargo equivalencia [47]",
          "casilla": "47",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 370,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 28,
          "pos": 520,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39002B00>",
          "validacion": "OBLIGATORIO Constante \"</T39002B00>\""
        }
      ],
      "total": 531
    },
    "DP39003": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "03000",
          "validacion": "OBLIGATORIO Constante \"03000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En Blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 2% - Base imponible [695]",
          "casilla": "695",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 2% - Cuota [696]",
          "casilla": "696",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 4% - Base imponible [190]",
          "casilla": "190",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 4% - Cuota [191]",
          "casilla": "191",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 5% - Base imponible [724]",
          "casilla": "724",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 5% - Cuota [725]",
          "casilla": "725",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 7,5% - Base imponible [697]",
          "casilla": "697",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 7,5% - Cuota [698]",
          "casilla": "698",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 10% - Base imponible [603]",
          "casilla": "603",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 10% - Cuota [604]",
          "casilla": "604",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 21% - Base imponible [605]",
          "casilla": "605",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. corrientes bienes y servic. - Tipo 21% - Cuota [606]",
          "casilla": "606",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. inter. corrientes bienes y servic. - Base imponible [48]",
          "casilla": "48",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. inter. corrientes bienes y servic. - Cuota [49]",
          "casilla": "49",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 2% - Base imponible [745]",
          "casilla": "745",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 2% - Cuota [746]",
          "casilla": "746",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 22,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 4% - Base imponible [506]",
          "casilla": "506",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 23,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 4% - Cuota [507]",
          "casilla": "507",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 5% - Base imponible [726]",
          "casilla": "726",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 5% - Cuota [727]",
          "casilla": "727",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 7,5% - Base imponible [747]",
          "casilla": "747",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 370,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 7,5% - Cuota [748]",
          "casilla": "748",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 28,
          "pos": 387,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 10% - Base imponible [607]",
          "casilla": "607",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 29,
          "pos": 404,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 10% - Cuota [608]",
          "casilla": "608",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 30,
          "pos": 421,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 21% - Base imponible [609]",
          "casilla": "609",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 31,
          "pos": 438,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intragrupo corrientes - Tipo 21% - Cuota [610]",
          "casilla": "610",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 455,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. intragrupo corrientes - Base imponible [512]",
          "casilla": "512",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 472,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. intragrupo corrientes - Cuota [513]",
          "casilla": "513",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 489,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 2% - Base imponible [749]",
          "casilla": "749",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 35,
          "pos": 506,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 2% - Cuota [750]",
          "casilla": "750",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 36,
          "pos": 523,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 4% - Base imponible [196]",
          "casilla": "196",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 37,
          "pos": 540,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 4% - Cuota [197]",
          "casilla": "197",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 557,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 5% - Base imponible [728]",
          "casilla": "728",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 39,
          "pos": 574,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 5% - Cuota [729]",
          "casilla": "729",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 40,
          "pos": 591,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 7,5% - Base imponible [751]",
          "casilla": "751",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 41,
          "pos": 608,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 7,5% - Cuota [752]",
          "casilla": "752",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 42,
          "pos": 625,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 10% - Base imponible [611]",
          "casilla": "611",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 43,
          "pos": 642,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 10% - Cuota [612]",
          "casilla": "612",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 659,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 21% - Base imponible [613]",
          "casilla": "613",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 676,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. inter. bienes de inversion - Tipo 21% - Cuota [614]",
          "casilla": "614",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 693,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. inter. bienes de inversion - Base imponible [50]",
          "casilla": "50",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 47,
          "pos": 710,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. inter. bienes de inversion - Cuota [51]",
          "casilla": "51",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 48,
          "pos": 727,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 2% - Base imponible [753]",
          "casilla": "753",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 49,
          "pos": 744,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 2% - Cuota [754]",
          "casilla": "754",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 50,
          "pos": 761,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 4% - Base imponible [514]",
          "casilla": "514",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 51,
          "pos": 778,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 4% - Cuota [515]",
          "casilla": "515",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 52,
          "pos": 795,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 5% - Base imponible [730]",
          "casilla": "730",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 53,
          "pos": 812,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 5% - Cuota [731]",
          "casilla": "731",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 54,
          "pos": 829,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 7,5% - Base imponible [755]",
          "casilla": "755",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 55,
          "pos": 846,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 7,5% - Cuota [756]",
          "casilla": "756",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 56,
          "pos": 863,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 10% - Base imponible [615]",
          "casilla": "615",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 57,
          "pos": 880,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 10% - Cuota [616]",
          "casilla": "616",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 58,
          "pos": 897,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 21% - Base imponible [617]",
          "casilla": "617",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 59,
          "pos": 914,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Oper. intra. bienes de inversion - Tipo 21% - Cuota [618]",
          "casilla": "618",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 60,
          "pos": 931,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. intra. bienes de inversion - Base imponible [520]",
          "casilla": "520",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 61,
          "pos": 948,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total oper. intra. bienes de inversion - Cuota [521]",
          "casilla": "521",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 62,
          "pos": 965,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 2% - Base imponible [757]",
          "casilla": "757",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 63,
          "pos": 982,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 2% - Cuota [758]",
          "casilla": "758",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 64,
          "pos": 999,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 4% - Base imponible [202]",
          "casilla": "202",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 65,
          "pos": 1016,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 4% - Cuota [203]",
          "casilla": "203",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 66,
          "pos": 1033,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 5% - Base imponible [732]",
          "casilla": "732",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 67,
          "pos": 1050,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 5% - Cuota [733]",
          "casilla": "733",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 68,
          "pos": 1067,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 7,5% - Base imponible [759]",
          "casilla": "759",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 69,
          "pos": 1084,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 7,5% - Cuota [760]",
          "casilla": "760",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 70,
          "pos": 1101,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 10% - Base imponible [619]",
          "casilla": "619",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 71,
          "pos": 1118,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 10% - Cuota [620]",
          "casilla": "620",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 72,
          "pos": 1135,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 21% - Base imponible [621]",
          "casilla": "621",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 73,
          "pos": 1152,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Import. bienes corrientes - Tipo 21% - Cuota [622]",
          "casilla": "622",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 74,
          "pos": 1169,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total import. bienes corrientes - Base imponible [52]",
          "casilla": "52",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 75,
          "pos": 1186,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total import. bienes corrientes - Cuota [53]",
          "casilla": "53",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 76,
          "pos": 1203,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 2% - Base imponible [761]",
          "casilla": "761",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 77,
          "pos": 1220,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 2% - Cuota [762]",
          "casilla": "762",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 78,
          "pos": 1237,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 4% - Base imponible [208]",
          "casilla": "208",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 79,
          "pos": 1254,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 4% - Cuota [209]",
          "casilla": "209",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 80,
          "pos": 1271,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 5% - Base imponible [734]",
          "casilla": "734",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 81,
          "pos": 1288,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 5% - Cuota [735]",
          "casilla": "735",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 82,
          "pos": 1305,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 7,5% - Base imponible [763]",
          "casilla": "763",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 83,
          "pos": 1322,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 7,5% - Cuota [764]",
          "casilla": "764",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 84,
          "pos": 1339,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 10% - Base imponible [623]",
          "casilla": "623",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 85,
          "pos": 1356,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 10% - Cuota [624]",
          "casilla": "624",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 86,
          "pos": 1373,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 21% - Base imponible [625]",
          "casilla": "625",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 87,
          "pos": 1390,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Importacion bienes inversion - Tipo 21% - Cuota [626]",
          "casilla": "626",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 88,
          "pos": 1407,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total importacion bienes inversion - Base imponible [54]",
          "casilla": "54",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 89,
          "pos": 1424,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total importacion bienes inversion - Cuota [55]",
          "casilla": "55",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 90,
          "pos": 1441,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 2% - Base imponible [765]",
          "casilla": "765",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 91,
          "pos": 1458,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 2% - Cuota [766]",
          "casilla": "766",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 92,
          "pos": 1475,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 4% - Base imponible [214]",
          "casilla": "214",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 93,
          "pos": 1492,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 4% - Cuota [215]",
          "casilla": "215",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 94,
          "pos": 1509,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 5% - Base imponible [736]",
          "casilla": "736",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 95,
          "pos": 1526,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 5% - Cuota [737]",
          "casilla": "737",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 96,
          "pos": 1543,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 7,5% - Base imponible [767]",
          "casilla": "767",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 97,
          "pos": 1560,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 7,5% - Cuota [768]",
          "casilla": "768",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 98,
          "pos": 1577,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 10% - Base imponible [627]",
          "casilla": "627",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 99,
          "pos": 1594,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 10% - Cuota [628]",
          "casilla": "628",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 100,
          "pos": 1611,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 21% - Base imponible [629]",
          "casilla": "629",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 101,
          "pos": 1628,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes corrientes - Tipo 21% - Cuota [630]",
          "casilla": "630",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 102,
          "pos": 1645,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. bienes corrientes - Base imponible [56]",
          "casilla": "56",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 103,
          "pos": 1662,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. bienes corrientes - Cuota [57]",
          "casilla": "57",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 104,
          "pos": 1679,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 105,
          "pos": 1829,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39003000>",
          "validacion": "OBLIGATORIO Constante \"</T39003000>\""
        }
      ],
      "total": 1840
    },
    "DP39004": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "04000",
          "validacion": "OBLIGATORIO Constante \"04000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En Blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 2% - Base imponible [769]",
          "casilla": "769",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 2% - Cuota [770]",
          "casilla": "770",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 4% - Base imponible [220]",
          "casilla": "220",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 4% - Cuota [221]",
          "casilla": "221",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 5% - Base imponible [738]",
          "casilla": "738",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 5% - Cuota [739]",
          "casilla": "739",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 7,5% - Base imponible [771]",
          "casilla": "771",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 7,5% - Cuota [772]",
          "casilla": "772",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 10% - Base imponible [631]",
          "casilla": "631",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 10% - Cuota [632]",
          "casilla": "632",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 21% - Base imponible [633]",
          "casilla": "633",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. bienes inversion - Tipo 21% - Cuota [634]",
          "casilla": "634",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. bienes inversion - Base imponible [58]",
          "casilla": "58",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. bienes inversion - Cuota [59]",
          "casilla": "59",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 2% - Base imponible [773]",
          "casilla": "773",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 21,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 2% - Cuota [774]",
          "casilla": "774",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 22,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 4% - Base imponible [587]",
          "casilla": "587",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 23,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 4% - Cuota [588]",
          "casilla": "588",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 5% - Base imponible [740]",
          "casilla": "740",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 25,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 5% - Cuota [741]",
          "casilla": "741",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 26,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 7,5% - Base imponible [775]",
          "casilla": "775",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 27,
          "pos": 370,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 7,5% - Cuota [776]",
          "casilla": "776",
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 28,
          "pos": 387,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 10% - Base imponible [635]",
          "casilla": "635",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 29,
          "pos": 404,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 10% - Cuota [636]",
          "casilla": "636",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 30,
          "pos": 421,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 21% - Base imponible [637]",
          "casilla": "637",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 31,
          "pos": 438,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Adqui. intra. servicios - Tipo 21% - Cuota [638]",
          "casilla": "638",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 455,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. servicios - Base imponible [597]",
          "casilla": "597",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 472,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Total adqui. intra. servicios - Cuota [598]",
          "casilla": "598",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 489,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Compensac. rég. especial agric./ganad./pesca - Base impon. [60]",
          "casilla": "60",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 35,
          "pos": 506,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Compensac. rég. especial agric./ganad./pesca - Cuota deduc. [61]",
          "casilla": "61",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 36,
          "pos": 523,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Cuotas deducibles en virtud de resolución administrativa o sentencia firmes con tipos no vigentes - Base impon. [660]",
          "casilla": "660",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 37,
          "pos": 540,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Cuotas deducibles en virtud de resolución administrativa o sentencia firmes con tipos no vigentes - Cuota deduc. [661]",
          "casilla": "661",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 557,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Rectificación de deducciones - Base imponible [639]",
          "casilla": "639",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 574,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Rectificación de deducciones - Cuota [62]",
          "casilla": "62",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 40,
          "pos": 591,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Rectificación de deducciones intragrupo - Base impon. [651]",
          "casilla": "651",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 41,
          "pos": 608,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Rectificación de deducciones intragrupo - Cuota [652]",
          "casilla": "652",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 42,
          "pos": 625,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Regularización de inversiones [63]",
          "casilla": "63",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 43,
          "pos": 642,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Regularización por aplicación porcentaje definitivo de prorrata [522]",
          "casilla": "522",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 659,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - IVA deducible - Suma de deducciones [64]",
          "casilla": "64",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 676,
          "lon": 17,
          "tipo": "N",
          "descripcion": "5. Operaciones Reg. Gral. - Resultado régimen general [65]",
          "casilla": "65",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 693,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 47,
          "pos": 843,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39004000>",
          "validacion": "OBLIGATORIO Constante \"</T39004000>\""
        }
      ],
      "total": 854
    },
    "DP39005": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "05000",
          "validacion": "OBLIGATORIO Constante \"05000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "Blanco (No complementaria) o \"C\" (Complementaria)"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 4,
          "tipo": "An",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - Epígrafe I.A.E. [66]",
          "casilla": "66",
          "constante": null,
          "validacion": null
        },
        {
          "n": 7,
          "pos": 17,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 1",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 8,
          "pos": 27,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 1",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 44,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 2",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 54,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 2",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 71,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 3",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 81,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 3",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 13,
          "pos": 98,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 4",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 14,
          "pos": 108,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 4",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 125,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 5",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 135,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 5",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 152,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 6",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 162,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 6",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 179,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - A - Nº unidades Módulo 7",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 189,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - B - Importe Módulo 7",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 206,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - C- Cuota devengada operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 22,
          "pos": 223,
          "lon": 17,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 23,
          "pos": 240,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - D- Cuota soportadas operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 257,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - E - Índice corrector",
          "casilla": null,
          "constante": null,
          "validacion": "1 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 260,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - F - Resultado",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 277,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - G - % Cuota mínima",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 282,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - H - Devolución cuotas soportadas otros países",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 28,
          "pos": 299,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - I - Cuota mínima",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 29,
          "pos": 316,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - Cuota derivada régimen simplificado [J1]",
          "casilla": "J1",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 30,
          "pos": 333,
          "lon": 4,
          "tipo": "An",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - Epígrafe I.A.E. [66]",
          "casilla": "66",
          "constante": null,
          "validacion": null
        },
        {
          "n": 31,
          "pos": 337,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 1",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 347,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 1",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 364,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 2",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 374,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 2",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 35,
          "pos": 391,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 3",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 36,
          "pos": 401,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 3",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 37,
          "pos": 418,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 4",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 428,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 4",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 445,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 5",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 40,
          "pos": 455,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 5",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 41,
          "pos": 472,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 6",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 42,
          "pos": 482,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 6",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 43,
          "pos": 499,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - A - Nº unidades Módulo 7",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 509,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - B - Importe Módulo 7",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 526,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - C- Cuota devengada operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 543,
          "lon": 17,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 47,
          "pos": 560,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - D- Cuota soportadas operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 48,
          "pos": 577,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - E - Índice corrector",
          "casilla": null,
          "constante": null,
          "validacion": "1 enteros 2 decimales"
        },
        {
          "n": 49,
          "pos": 580,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - F - Resultado",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 50,
          "pos": 597,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - G - % Cuota mínima",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 51,
          "pos": 602,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - H - Devolución cuotas soportadas otros países",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 52,
          "pos": 619,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - I - Cuota mínima",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 53,
          "pos": 636,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - Cuota derivada régimen simplificado [J2]",
          "casilla": "J2",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 54,
          "pos": 653,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 55,
          "pos": 655,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Volumen ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 56,
          "pos": 672,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Indice cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero 5 decimales"
        },
        {
          "n": 57,
          "pos": 678,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 58,
          "pos": 695,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Cuota soportada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 59,
          "pos": 712,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 1 - Cuota derivada Regimen Simplificado [K1]",
          "casilla": "K1",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 60,
          "pos": 729,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 61,
          "pos": 731,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Volumen ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 62,
          "pos": 748,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Indice cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero 5 decimales"
        },
        {
          "n": 63,
          "pos": 754,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 64,
          "pos": 771,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Cuota soportada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 65,
          "pos": 788,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 2 - Cuota derivada Regimen Simplificado [K2]",
          "casilla": "K2",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 66,
          "pos": 805,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 67,
          "pos": 807,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Volumen ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 68,
          "pos": 824,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Indice cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero 5 decimales"
        },
        {
          "n": 69,
          "pos": 830,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 70,
          "pos": 847,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Cuota soportada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 71,
          "pos": 864,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 3 - Cuota derivada Regimen Simplificado [K3]",
          "casilla": "K3",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 72,
          "pos": 881,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 73,
          "pos": 883,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Volumen ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 74,
          "pos": 900,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Indice cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero 5 decimales"
        },
        {
          "n": 75,
          "pos": 906,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 76,
          "pos": 923,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Cuota soportada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 77,
          "pos": 940,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 4 - Cuota derivada Regimen Simplificado [K4]",
          "casilla": "K4",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 78,
          "pos": 957,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 79,
          "pos": 959,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Volumen ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 80,
          "pos": 976,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Indice cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero 5 decimales"
        },
        {
          "n": 81,
          "pos": 982,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 82,
          "pos": 999,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Cuota soportada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 83,
          "pos": 1016,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Act. Agrícolas y Ganaderas - Actividad 5 - Cuota derivada Regimen Simplificado [K5]",
          "casilla": "K5",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 84,
          "pos": 1033,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado - Suma cuotas actividades no agríc., ganad. y forest. [74]",
          "casilla": "74",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 85,
          "pos": 1050,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado - Suma cuotas actividades agríc., ganad. y forest. [75]",
          "casilla": "75",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 86,
          "pos": 1067,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado en adquisiciones intracomunitarias [76]",
          "casilla": "76",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 87,
          "pos": 1084,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado - IVA devengado por inversión del sujeto pasivo [77]",
          "casilla": "77",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 88,
          "pos": 1101,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado - IVA devengado en entregas de activos fijos [78]",
          "casilla": "78",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 89,
          "pos": 1118,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - IVA devengado - Total cuota resultante [79]",
          "casilla": "79",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 90,
          "pos": 1135,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Deducciones - IVA soportado en adquisicion de activos fijos [80]",
          "casilla": "80",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 91,
          "pos": 1152,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Deducciones - Regularización de bienes de inversion [81]",
          "casilla": "81",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 92,
          "pos": 1169,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Deducciones - Suma de deducciones [82]",
          "casilla": "82",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 93,
          "pos": 1186,
          "lon": 17,
          "tipo": "N",
          "descripcion": "6. Operaciones Reg. Simplificado - Resultado régimen simplificado [83]",
          "casilla": "83",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 94,
          "pos": 1203,
          "lon": 1,
          "tipo": "An",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 1 - Epigrafe IAE - Indicador auxiliar de actividad en el caso de epígrafes 691.9 y 722",
          "casilla": null,
          "constante": null,
          "validacion": "blanco, \"1\" o \"2\" (Nota 2)"
        },
        {
          "n": 95,
          "pos": 1204,
          "lon": 1,
          "tipo": "An",
          "descripcion": "6. Operaciones Reg. Simplificado - Actividad 2 - Epigrafe IAE - Indicador auxiliar de actividad en el caso de epígrafes 691.9 y 722",
          "casilla": null,
          "constante": null,
          "validacion": "blanco, \"1\" o \"2\" (Nota 2)"
        },
        {
          "n": 96,
          "pos": 1205,
          "lon": 303,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 97,
          "pos": 1508,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39005000>",
          "validacion": "OBLIGATORIO Constante \"</T39005000>\""
        }
      ],
      "total": 1519
    },
    "DP39006": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo..",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "06000",
          "validacion": "OBLIGATORIO. Constante \"06000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "7. Resultado liquidación anual - Regularización cuotas art. 80.Cinco.5ª LIVA [658]",
          "casilla": "658",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "7. Resultado liquidación anual - Suma de resultados [84]",
          "casilla": "84",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "7. Resultado liquidación anual - IVA a la importación liquidado por la Aduana (sólo sujetos pasivos con opción de diferimiento) [659]",
          "casilla": "659",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "7. Resultado liquidación anual - Compensación de cuotas ejercicio anterior [85]",
          "casilla": "85",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "7. Resultado liquidación anual - Pago a cuenta atribuible a la Administración del Estado deducido en el ejercicio por entregas de gasolinas,gasóleos y biocarburantes [112]",
          "casilla": "112",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "7. Resultado liquidación anual - Resultado de la liquidación [86]",
          "casilla": "86",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Territorio común [87]",
          "casilla": "87",
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 13,
          "pos": 120,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Araba/Álava [88]",
          "casilla": "88",
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 14,
          "pos": 125,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Gipuzkoa [89]",
          "casilla": "89",
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 130,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Bizkaia [90]",
          "casilla": "90",
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 135,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Navarra [91]",
          "casilla": "91",
          "constante": null,
          "validacion": "3 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 140,
          "lon": 17,
          "tipo": "N",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Regularización cuotas art. 80.Cinco.5ª LIVA [658]",
          "casilla": "658",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 157,
          "lon": 17,
          "tipo": "N",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Suma de resultados [84]",
          "casilla": "84",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 174,
          "lon": 17,
          "tipo": "N",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Resultado atribuible a territorio común [92]",
          "casilla": "92",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 191,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - IVA a la importación liquidado por la Aduana(sólo sujetos pasivos con opción de diferimiento) [659]",
          "casilla": "659",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 208,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Compens. cuotas ej. anterior atrib. territ. com. [93]",
          "casilla": "93",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 22,
          "pos": 225,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Pago a cuenta atribuible a la Administración del Estado deducido en el ejercicio por entregas de gasolinas,gasóleos y biocarburantes [112]",
          "casilla": "112",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 23,
          "pos": 242,
          "lon": 17,
          "tipo": "N",
          "descripcion": "8. Tributación razón de territorio - Administraciones - Resultado liq. anual atribuible territ. comun [94]",
          "casilla": "94",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 259,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Total resultados a ingresar autoliquidaciones de IVA del ejercicio [95]",
          "casilla": "95",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 276,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Total devoluc. mensuales IVA suj. pasivos Regtro. de devolución mensual [96]",
          "casilla": "96",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 293,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Total devoluc. Por cuotas en la adquisicion de elementos de transporte [524]",
          "casilla": "524",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 310,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Resultado declaración-liquidación último periodo - A compensar [97]",
          "casilla": "97",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 28,
          "pos": 327,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Resultado declaración-liquidación último periodo - A devolver [98]",
          "casilla": "98",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 29,
          "pos": 344,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Cuotas pendientes de compensación generadas en el ejercicio y distintas de las incluidas en la casilla 97 [662]",
          "casilla": "662",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 30,
          "pos": 361,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Total resultados positivos del ejercicio (modelo 322) [525]",
          "casilla": "525",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 31,
          "pos": 378,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "9. Resultado de las liquidaciones - Total resultados negativos del ejercicio (modelo 322) [526]",
          "casilla": "526",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 395,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen general [99]",
          "casilla": "99",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 412,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones régimen especial del criterio de caja [653]",
          "casilla": "653",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 429,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Entregas intracomunitarias de bienes y servicios [103]",
          "casilla": "103",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 35,
          "pos": 446,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Exportaciones y otras operaciones exentas con derecho a deducción [104]",
          "casilla": "104",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 36,
          "pos": 463,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones exentas sin derecho a deducción [105]",
          "casilla": "105",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 37,
          "pos": 480,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones no sujetas por reglas de localización (excepto las incluidas en la casilla 126) [110]",
          "casilla": "110",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 497,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones sujetas con inversión del sujeto pasivo [125]",
          "casilla": "125",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 514,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - OSS. Operaciones no sujetas por reglas de localización acogidas a la OSS [126]",
          "casilla": "126",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 40,
          "pos": 531,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - OSS. Operaciones sujetas y acogidas a la OSS [127]",
          "casilla": "127",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 41,
          "pos": 548,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones intragrupo valoradas conforme a lo dispuesto en los arts. 78 y 79 LIVA [128]",
          "casilla": "128",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 42,
          "pos": 565,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen simplificado [100]",
          "casilla": "100",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 43,
          "pos": 582,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen especias de la agricultura, ganadería y pesca [101]",
          "casilla": "101",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 599,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen especial del recargo de equivalencia [102].",
          "casilla": "102",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 616,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen especias de bienes usados, objetos de arte, antigüedades y objetos de colección [227].",
          "casilla": "227",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 633,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Operaciones en régimen especial de agencias de viajes [228].",
          "casilla": "228",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 47,
          "pos": 650,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Entrega de bienes inmuebles y operaciones financieras no habituales [106]",
          "casilla": "106",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 48,
          "pos": 667,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Entrega de bienes de inversion [107]",
          "casilla": "107",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 49,
          "pos": 684,
          "lon": 17,
          "tipo": "N",
          "descripcion": "10. Volumen de operaciones - Total volumen de operaciones [108]",
          "casilla": "108",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 50,
          "pos": 701,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 51,
          "pos": 851,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39006000>",
          "validacion": "OBLIGATORIO Constante \"</T39006000>\""
        }
      ],
      "total": 862
    },
    "DP39007": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página",
          "casilla": null,
          "constante": "07000",
          "validacion": "OBLIGATORIO. Constante \"07000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "Blanco (No complementaria) o \"C\" (Complementaria)"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Adquisiciones interiores exentas [230]",
          "casilla": "230",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. específicas - Adquisiciones intracomunitarias exentas [109]",
          "casilla": "109",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Importaciones exentas [231]",
          "casilla": "231",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Bases imponibles IVA soportado no deducible [232]",
          "casilla": "232",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. específicas - Oper. sujetas que originan el derecho a la devolución mensual [111]",
          "casilla": "111",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. específicas - Entrega interior bienes devengada por invers. sujet. pasiv. operac. triangul. [113]",
          "casilla": "113",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Servicios localizados en el territorio de aplicación del impuesto por inversión del sujeto pasivo [523]",
          "casilla": "523",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Importes de las entregas de bienes regimen especial criterio caja - Base imponible [654]",
          "casilla": "654",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Importes de las entregas de bienes regimen especial criterio caja - Cuota [655]",
          "casilla": "655",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Importes de las adquisiciones de bienes regimen especial criterio caja - Base imponible [656]",
          "casilla": "656",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "11. Oper. Específicas - Importes de las adquisiciones de bienes regimen especial criterio caja - Cuota [657]",
          "casilla": "657",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 40,
          "tipo": "An",
          "descripcion": "12. Prorratas - 1 - Actividad desarrollada",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 18,
          "pos": 240,
          "lon": 4,
          "tipo": "An",
          "descripcion": "12. Prorratas - 1 - Código CNAE [114]",
          "casilla": "114",
          "constante": null,
          "validacion": "CNAE-2025"
        },
        {
          "n": 19,
          "pos": 244,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 1 - Importe de operaciones [115]",
          "casilla": "115",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 261,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 1 - Importe de operaciones con derecho a deducción [116]",
          "casilla": "116",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 278,
          "lon": 1,
          "tipo": "An",
          "descripcion": "12. Prorratas - 1 - Tipo de prorrata [117]",
          "casilla": "117",
          "constante": null,
          "validacion": "\"G\", \"E\" o blanco."
        },
        {
          "n": 22,
          "pos": 279,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 1 - % de prorrata [118]",
          "casilla": "118",
          "constante": null,
          "validacion": "3 enteros 2 decimales, menor o igual que 100."
        },
        {
          "n": 23,
          "pos": 284,
          "lon": 40,
          "tipo": "An",
          "descripcion": "12. Prorratas - 2 - Actividad desarrollada",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 24,
          "pos": 324,
          "lon": 4,
          "tipo": "An",
          "descripcion": "12. Prorratas - 2 - Código CNAE [114]",
          "casilla": "114",
          "constante": null,
          "validacion": "CNAE-2025"
        },
        {
          "n": 25,
          "pos": 328,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 2 - Importe de operaciones [115]",
          "casilla": "115",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 345,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 2 - Importe de operaciones con derecho a deducción [116]",
          "casilla": "116",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 362,
          "lon": 1,
          "tipo": "An",
          "descripcion": "12. Prorratas - 2 - Tipo de prorrata [117]",
          "casilla": "117",
          "constante": null,
          "validacion": "\"G\", \"E\" o blanco."
        },
        {
          "n": 28,
          "pos": 363,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 2 - % de prorrata [118]",
          "casilla": "118",
          "constante": null,
          "validacion": "3 enteros 2 decimales, menor o igual que 100."
        },
        {
          "n": 29,
          "pos": 368,
          "lon": 40,
          "tipo": "An",
          "descripcion": "12. Prorratas - 3 - Actividad desarrollada",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 30,
          "pos": 408,
          "lon": 4,
          "tipo": "An",
          "descripcion": "12. Prorratas - 3 - Código CNAE [114]",
          "casilla": "114",
          "constante": null,
          "validacion": "CNAE-2025"
        },
        {
          "n": 31,
          "pos": 412,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 3 - Importe de operaciones [115]",
          "casilla": "115",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 429,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 3 - Importe de operaciones con derecho a deducción [116]",
          "casilla": "116",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 446,
          "lon": 1,
          "tipo": "An",
          "descripcion": "12. Prorratas - 3 - Tipo de prorrata [117]",
          "casilla": "117",
          "constante": null,
          "validacion": "\"G\", \"E\" o blanco."
        },
        {
          "n": 34,
          "pos": 447,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 3 - % de prorrata [118]",
          "casilla": "118",
          "constante": null,
          "validacion": "3 enteros 2 decimales, menor o igual que 100."
        },
        {
          "n": 35,
          "pos": 452,
          "lon": 40,
          "tipo": "An",
          "descripcion": "12. Prorratas - 4 - Actividad desarrollada",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 36,
          "pos": 492,
          "lon": 4,
          "tipo": "An",
          "descripcion": "12. Prorratas - 4 - Código CNAE [114]",
          "casilla": "114",
          "constante": null,
          "validacion": "CNAE-2025"
        },
        {
          "n": 37,
          "pos": 496,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 4 - Importe de operaciones [115]",
          "casilla": "115",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 513,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 4 - Importe de operaciones con derecho a deducción [116]",
          "casilla": "116",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 530,
          "lon": 1,
          "tipo": "An",
          "descripcion": "12. Prorratas - 4 - Tipo de prorrata [117]",
          "casilla": "117",
          "constante": null,
          "validacion": "\"G\", \"E\" o blanco."
        },
        {
          "n": 40,
          "pos": 531,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 4 - % de prorrata [118]",
          "casilla": "118",
          "constante": null,
          "validacion": "3 enteros 2 decimales, menor o igual que 100."
        },
        {
          "n": 41,
          "pos": 536,
          "lon": 40,
          "tipo": "An",
          "descripcion": "12. Prorratas - 5 - Actividad desarrollada",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 42,
          "pos": 576,
          "lon": 4,
          "tipo": "An",
          "descripcion": "12. Prorratas - 5 - Código CNAE [114]",
          "casilla": "114",
          "constante": null,
          "validacion": "CNAE-2025"
        },
        {
          "n": 43,
          "pos": 580,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 5 - Importe de operaciones [115]",
          "casilla": "115",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 597,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 5 - Importe de operaciones con derecho a deducción [116]",
          "casilla": "116",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 614,
          "lon": 1,
          "tipo": "An",
          "descripcion": "12. Prorratas - 5 - Tipo de prorrata [117]",
          "casilla": "117",
          "constante": null,
          "validacion": "\"G\", \"E\" o blanco."
        },
        {
          "n": 46,
          "pos": 615,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "12. Prorratas - 5 - % de prorrata [118]",
          "casilla": "118",
          "constante": null,
          "validacion": "3 enteros 2 decimales, menor o igual que 100."
        },
        {
          "n": 47,
          "pos": 620,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 48,
          "pos": 770,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39007000>",
          "validacion": "OBLIGATORIO Constante \"</T39007000>\""
        }
      ],
      "total": 781
    },
    "DP39008": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "OBLIGATORIO Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo",
          "casilla": null,
          "constante": "390",
          "validacion": "OBLIGATORIO Constante \"390\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página",
          "casilla": null,
          "constante": "08000",
          "validacion": "OBLIGATORIO. Constante \"08000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "OBLIGATORIO Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Operac. Interiores - Bienes y servic. - Base imponible [139]",
          "casilla": "139",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 7,
          "pos": 30,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Operac. Interiores - Bienes y servic. - Cuota deducible [140]",
          "casilla": "140",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 8,
          "pos": 47,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Operac. Interiores - Bienes inversión - Base imponible [141]",
          "casilla": "141",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 9,
          "pos": 64,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Operac. Interiores - Bienes inversión - Cuota deducible [142]",
          "casilla": "142",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 10,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Importaciones - Bienes corrientes - Base imponible [143]",
          "casilla": "143",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 11,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Importaciones - Bienes corrientes - Cuota deducible [144]",
          "casilla": "144",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 12,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Importaciones - Bienes inversión - Base imponible [145]",
          "casilla": "145",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 13,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Importaciones - Bienes inversión - Cuota deducible [146]",
          "casilla": "146",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 14,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Base imponible [147]",
          "casilla": "147",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 15,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Cuota deducible [148]",
          "casilla": "148",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 16,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Adquisic. intracomun. - Bienes inversión - Base imponible [149]",
          "casilla": "149",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 17,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - IVA ded. Adquisic. intracomun. - Bienes inversión - Cuota deducible [150]",
          "casilla": "150",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 18,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Compensac. rég. especial agric./ganad./pesca - Base impon. [151]",
          "casilla": "151",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 19,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Compensac. rég. especial agric./ganad./pesca - Cuota deduc. [152]",
          "casilla": "152",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 20,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Rectificación de deducciones - Base impon. [640]",
          "casilla": "640",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 21,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Rectificación de deducciones - Cuota deduc. [153]",
          "casilla": "153",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 22,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Regularización de inversiones [154]",
          "casilla": "154",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 23,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 1 - Suma de deducciones [155]",
          "casilla": "155",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 24,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Operac. Interiores - Bienes y servic. - Base imponible [156]",
          "casilla": "156",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 25,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Operac. Interiores - Bienes y servic. - Cuota deducible [157]",
          "casilla": "157",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 26,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Operac. Interiores - Bienes inversión - Base imponible [158]",
          "casilla": "158",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 27,
          "pos": 370,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Operac. Interiores - Bienes inversión - Cuota deducible [159]",
          "casilla": "159",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 28,
          "pos": 387,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Importaciones - Bienes corrientes - Base imponible [160]",
          "casilla": "160",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 29,
          "pos": 404,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Importaciones - Bienes corrientes - Cuota deducible [161]",
          "casilla": "161",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 30,
          "pos": 421,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Importaciones - Bienes inversión - Base imponible [162]",
          "casilla": "162",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 31,
          "pos": 438,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Importaciones - Bienes inversión - Cuota deducible [163]",
          "casilla": "163",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 32,
          "pos": 455,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Base imponible [164]",
          "casilla": "164",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 33,
          "pos": 472,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Cuota deducible [165]",
          "casilla": "165",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 34,
          "pos": 489,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Adquisic. intracomun. - Bienes inversión - Base imponible [166]",
          "casilla": "166",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 35,
          "pos": 506,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - IVA ded. Adquisic. intracomun. - Bienes inversión - Cuota deducible [167]",
          "casilla": "167",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 36,
          "pos": 523,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Compensac. rég. especial agric./ganad./pesca - Base impon. [168]",
          "casilla": "168",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 37,
          "pos": 540,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Compensac. rég. especial agric./ganad./pesca - Cuota deduc. [169]",
          "casilla": "169",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 38,
          "pos": 557,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Rectificación de deducciones - Base impon. [641]",
          "casilla": "641",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 39,
          "pos": 574,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Rectificación de deducciones - Cuota decuc. [170]",
          "casilla": "170",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 40,
          "pos": 591,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Regularización de inversiones [171]",
          "casilla": "171",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 41,
          "pos": 608,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 2 - Suma de deducciones [172]",
          "casilla": "172",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 42,
          "pos": 625,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Operac. Interiores - Bienes y servic. - Base imponible [173]",
          "casilla": "173",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 43,
          "pos": 642,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Operac. Interiores - Bienes y servic. - Cuota deducible [174]",
          "casilla": "174",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 44,
          "pos": 659,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Operac. Interiores - Bienes inversión - Base imponible [175]",
          "casilla": "175",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 45,
          "pos": 676,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Operac. Interiores - Bienes inversión - Cuota deducible [176]",
          "casilla": "176",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 46,
          "pos": 693,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Importaciones - Bienes corrientes - Base imponible [177]",
          "casilla": "177",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 47,
          "pos": 710,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Importaciones - Bienes corrientes - Cuota deducible [178]",
          "casilla": "178",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 48,
          "pos": 727,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Importaciones - Bienes inversión - Base imponible [179]",
          "casilla": "179",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 49,
          "pos": 744,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Importaciones - Bienes inversión - Cuota deducible [180]",
          "casilla": "180",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 50,
          "pos": 761,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Base imponible [181]",
          "casilla": "181",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 51,
          "pos": 778,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Adquisic. intracomun. - Bienes corrientes - Cuota deducible [182]",
          "casilla": "182",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 52,
          "pos": 795,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Adquisic. intracomun. - Bienes inversión - Base imponible [183]",
          "casilla": "183",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 53,
          "pos": 812,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - IVA ded. Adquisic. intracomun. - Bienes inversión - Cuota deducible [184]",
          "casilla": "184",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 54,
          "pos": 829,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Compensac. rég. especial agric./ganad./pesca - Base impon. [185]",
          "casilla": "185",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 55,
          "pos": 846,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Compensac. rég. especial agric./ganad./pesca - Cuota deduc. [186]",
          "casilla": "186",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 56,
          "pos": 863,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Rectificación de deducciones - Base impon. [642]",
          "casilla": "642",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 57,
          "pos": 880,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Rectificación de deducciones - Cuota deduc. [187]",
          "casilla": "187",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 58,
          "pos": 897,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Regularización de inversiones [188]",
          "casilla": "188",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 59,
          "pos": 914,
          "lon": 17,
          "tipo": "N",
          "descripcion": "13. Reg. Deducc. Diferenc.- 3 - Suma de deducciones [189]",
          "casilla": "189",
          "constante": null,
          "validacion": "15 enteros 2 decimales"
        },
        {
          "n": 60,
          "pos": 931,
          "lon": 150,
          "tipo": "An",
          "descripcion": "RESERVADO PARA LA A.E.A.T. (Dejar en blanco)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 61,
          "pos": 1081,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indentificador de Fin de registro",
          "casilla": null,
          "constante": "</T39008000>",
          "validacion": "OBLIGATORIO Constante \"</T39008000>\""
        }
      ],
      "total": 1092
    }
  }
} as const satisfies { version: string; sha256: string; hojas: Record<string, HojaDr> }
