// supabase/functions/_shared/erp10Configuracion.ts (antes src/modules/conta/erp10/configuracion.ts; X10c: aquí para que el servidor arme lo mismo que el Excel)
//
// X03 · Las configuraciones de importación de ERP10 (Cegid ERP despacho), TAL CUAL
// las exportó Julio de ERP10 el 17/11 (docs/conta/erp10/configuracion/*.XML), byte
// a byte salvo los finales de línea (lo comprueba
// tests/unit/modules/conta/erp10/ficheros.test.ts). Son las de la importación que
// entró la noche del 15 al 16/11.
//
// Un solo cambio, en la de recibidas: la retención de profesionales (PRO) en
// Configuracion2 › Campo034 (Valor01 y Situacion03), copiada exactamente como la
// tiene la configuración de recibidas de Diez. SIN PROBAR EN ERP10: se prueba con
// una fila antes de entregarlo a la gestoría.
//
// X08 (19/11), un cambio en la de expedidas: el «Resumen de facturas» del día (N.º
// facturas, Campo069; Primer número, 070; Último número, 071; los números los midió Julio
// en su ERP10 el 19/11, respuesta X08 · 3) en tres columnas libres, AJ, AK y AL (36 a 38),
// para no mover nada de lo que ya sale. Quien ya cargó la de antes la carga otra vez (lo
// dice el paso 2). Lo comprueba tests/unit/modules/conta/erp10/ficheros.test.ts.
//
// Las columnas salen de aquí, no se escriben a mano: si la gestoría carga otra
// configuración, se cambia este fichero y las filas cambian de sitio solas.

export const XML_RECIBIDAS = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Configuracion_Excel_Recibidas xmlns=\"Configuracion_Excel_Recibidas\">\n  <Configuracion>\n    <Campo001>33</Campo001>\n    <Campo002>5</Campo002>\n    <Campo003>29</Campo003>\n    <Campo006>9</Campo006>\n    <Campo009>39</Campo009>\n    <Campo004>7</Campo004>\n    <Campo045>28</Campo045>\n    <Campo090>33</Campo090>\n    <Campo091>40</Campo091>\n    <Campo118>33</Campo118>\n    <Campo034>38</Campo034>\n    <Campo038>34</Campo038>\n    <Campo035>35</Campo035>\n    <Campo036>36</Campo036>\n    <Campo037>37</Campo037>\n    <Campo041>27</Campo041>\n    <Campo043>30</Campo043>\n    <Campo092>31</Campo092>\n    <Campo094>32</Campo094>\n    <Campo057>26</Campo057>\n    <Campo010>10</Campo010>\n    <Campo011>11</Campo011>\n    <Campo012>12</Campo012>\n    <Campo013>13</Campo013>\n    <Campo014>14</Campo014>\n    <Campo015>15</Campo015>\n    <Campo016>16</Campo016>\n    <Campo017>17</Campo017>\n    <Campo018>18</Campo018>\n    <Campo019>19</Campo019>\n    <Campo020>20</Campo020>\n    <Campo021>21</Campo021>\n  </Configuracion>\n  <Configuracion2>\n    <Campo009>\n      <Recibidas>\n        <Valor01>OI</Valor01>\n        <Valor02>AIS</Valor02>\n        <Valor06>ISP</Valor06>\n      </Recibidas>\n    </Campo009>\n    <Campo034>\n      <Retencion/>\n      <Valor01>PRO</Valor01>\n      <Valor02>ALQ</Valor02>\n      <Situacion01>0</Situacion01>\n      <Situacion02>0</Situacion02>\n      <Situacion03>PRO</Situacion03>\n      <Situacion04>ALQ</Situacion04>\n    </Campo034>\n    <Campo064>\n      <TipoIdentificacion/>\n    </Campo064>\n    <Campo067>\n      <Recibidas/>\n    </Campo067>\n    <Campo068>\n      <TipoExencion/>\n    </Campo068>\n    <Campo072>\n      <TipoFacturaRectificativa/>\n    </Campo072>\n    <Campo073>\n      <TipoRectificacion/>\n    </Campo073>\n    <Campo116>\n      <MedioCobPag/>\n    </Campo116>\n    <Campo120>\n      <Recibidas/>\n    </Campo120>\n    <Campo121>\n      <Recibidas/>\n    </Campo121>\n  </Configuracion2>\n</Configuracion_Excel_Recibidas>\n"

export const XML_EXPEDIDAS = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Configuracion_Excel_Expedidas xmlns=\"Configuracion_Excel_Expedidas\">\n  <Configuracion>\n    <Campo001>5</Campo001>\n    <Campo002>5</Campo002>\n    <Campo006>9</Campo006>\n    <Campo004>7</Campo004>\n    <Campo045>28</Campo045>\n    <Campo118>5</Campo118>\n    <Campo041>27</Campo041>\n    <Campo043>29</Campo043>\n    <Campo092>30</Campo092>\n    <Campo094>31</Campo094>\n    <Campo095>32</Campo095>\n    <Campo097>33</Campo097>\n    <Campo098>34</Campo098>\n    <Campo100>35</Campo100>\n    <Campo057>26</Campo057>\n    <Campo010>10</Campo010>\n    <Campo011>11</Campo011>\n    <Campo012>12</Campo012>\n    <Campo013>13</Campo013>\n    <Campo014>14</Campo014>\n    <Campo015>15</Campo015>\n    <Campo016>16</Campo016>\n    <Campo017>17</Campo017>\n    <Campo018>18</Campo018>\n    <Campo019>19</Campo019>\n    <Campo020>20</Campo020>\n    <Campo021>21</Campo021>\n    <Campo124>22</Campo124>\n    <Campo125>23</Campo125>\n    <Campo126>24</Campo126>\n    <Campo069>36</Campo069>\n    <Campo070>37</Campo070>\n    <Campo071>38</Campo071>\n  </Configuracion>\n  <Configuracion2>\n    <Campo009>\n      <Emitidas/>\n    </Campo009>\n    <Campo034>\n      <Retencion/>\n    </Campo034>\n    <Campo064>\n      <TipoIdentificacion/>\n    </Campo064>\n    <Campo067>\n      <Emitidas/>\n    </Campo067>\n    <Campo068>\n      <TipoExencion/>\n    </Campo068>\n    <Campo072>\n      <TipoFacturaRectificativa/>\n    </Campo072>\n    <Campo073>\n      <TipoRectificacion/>\n    </Campo073>\n    <Campo116>\n      <MedioCobPag/>\n    </Campo116>\n    <Campo120>\n      <Emitidas/>\n    </Campo120>\n    <Campo121>\n      <Emitidas/>\n    </Campo121>\n  </Configuracion2>\n</Configuracion_Excel_Expedidas>\n"

export const XML_SUBCUENTAS = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Configuracion_Excel_Subcuentas xmlns=\"Configuracion_Excel_Subcuentas\">\n  <Configuracion_Subcuentas>\n    <Campo004>3</Campo004>\n    <Campo001>1</Campo001>\n    <Campo002>2</Campo002>\n    <Campo023>4</Campo023>\n  </Configuracion_Subcuentas>\n  <Configuracion2>\n    <Campo005>\n      <TipoIdentificacion/>\n    </Campo005>\n    <Campo016>\n      <TipoIvaP1/>\n    </Campo016>\n    <Campo017>\n      <TipoIvaP2/>\n    </Campo017>\n    <Campo018>\n      <TipoIvaP3/>\n    </Campo018>\n    <Campo020>\n      <TipoOperacionP/>\n    </Campo020>\n    <Campo022>\n      <TipoRetencionP/>\n    </Campo022>\n    <Campo030>\n      <TipoIvaC1/>\n    </Campo030>\n    <Campo031>\n      <TipoIvaC2/>\n    </Campo031>\n    <Campo032>\n      <TipoIvaC3/>\n    </Campo032>\n    <Campo033>\n      <TipoOperacionC/>\n    </Campo033>\n    <Campo034>\n      <TipoExencion/>\n    </Campo034>\n    <Campo035>\n      <TipoRetencionC/>\n    </Campo035>\n  </Configuracion2>\n</Configuracion_Excel_Subcuentas>\n"

export const XML_ASIENTOS = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Configuracion_Excel_Asientos xmlns=\"Configuracion_Excel_Asientos\">\n  <Configuracion_Asientos>\n    <Campo002>2</Campo002>\n    <Campo001>1</Campo001>\n    <Campo003>12</Campo003>\n    <Campo019>26</Campo019>\n    <Campo007>5</Campo007>\n    <Campo005>3</Campo005>\n    <Campo008>6</Campo008>\n    <Campo006>4</Campo006>\n    <Campo012>9</Campo012>\n    <Campo010>7</Campo010>\n    <Campo013>10</Campo013>\n    <Campo011>8</Campo011>\n  </Configuracion_Asientos>\n</Configuracion_Excel_Asientos>\n"

// X36c (02/12) · La configuración de expedidas QUE SE CARGA EN ERP10 desde la salida de Sumied: la de arriba, sin mover
// nada de lo que ya sale, más, en columnas libres detrás de la AL:
//   · AM (39) «Url documento» (Campo056): el PDF de cada factura (X36b);
//   · AO (41) «N.I.F.» (Campo003) y AP (42) «Nombre» (Campo005): los de la ficha del cliente;
//   · AQ a AU (43 a 47) la retención: tipo (Campo034), base (035), % (036), cuota (037) y subcuenta (038), con los tipos
//     PRO y ALQ en Configuracion2 › Campo034 copiados tal cual de la de recibidas que exportó ERP10 (la de arriba).
// La AN (40) lleva la serie de la factura (1, 3, 4, S…), SIN campo en la configuración: qué código de ERP10 es «Serie» en
// la importación de emitidas no está medido. ERP10 no lee una columna que no está en la configuración.
// SIN PROBAR EN ERP10: se prueba en la empresa de pruebas antes de la de verdad.
export const COLUMNA_SERIE_EXPEDIDAS = 40
export const XML_EXPEDIDAS_ERP10 = XML_EXPEDIDAS
  .replace(/(\s*)<\/Configuracion>/, '$1  <Campo056>39</Campo056>$1  <Campo003>41</Campo003>$1  <Campo005>42</Campo005>'
    + '$1  <Campo034>43</Campo034>$1  <Campo035>44</Campo035>$1  <Campo036>45</Campo036>$1  <Campo037>46</Campo037>$1  <Campo038>47</Campo038>$1</Configuracion>')
  .replace(/<Campo034>\n {6}<Retencion\/>\n {4}<\/Campo034>/,
    '<Campo034>\n      <Retencion/>\n      <Valor01>PRO</Valor01>\n      <Valor02>ALQ</Valor02>\n      <Situacion01>0</Situacion01>\n'
    + '      <Situacion02>0</Situacion02>\n      <Situacion03>PRO</Situacion03>\n      <Situacion04>ALQ</Situacion04>\n    </Campo034>')
