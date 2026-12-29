# Discrepancias entre las fuentes y el código

Fase 0 de la Parte 2. Estado: **respondida por el equipo el 29 de diciembre de 2026**. Donde pone «Propuesta» es la sugerencia de la IA; la decisión está en «Respuesta».

Cómo leer cada entrada:

- **Fuentes**: lo que dicen los documentos de `docs/aer/fuentes/proyecto/`.
- **Código**: lo que hace la aplicación hoy (rama `main`, commit `3569513`).
- **Antecedente**: decisión ya anotada en las notas privadas del proyecto, si la hay. No es un documento del equipo ni está en `fuentes/`, así que hace falta confirmarla.
- **Respuesta**: hueco para la decisión del equipo.

Los identificadores F-xx son los de la lista de fuentes de `registro-ia.md`.

## A. Decisiones que cambian el contenido de la ERS

### D-01. Una casa por persona o varias

- Fuentes: el usuario puede pertenecer a varias casas, ve «Mis casas» y cambia la casa activa (F-05 UT 1017, PA 1 a 4; F-05 UT 1018, PA 3; F-05 UT 1019, PA 4; F-06 PA-1017.01 y .02; F-03 «Cambio Apartamento»).
- Código: cada persona vive en una sola casa. No hay lista de casas ni selector. Para entrar en otra casa hay que abandonar la actual.
- Antecedente: el cambio de casa se quitó el 2026-11-17 y el límite de una casa se fijó el 2026-12-09.
- Propuesta: requisito «una persona pertenece como máximo a una casa»; «pertenecer a varias casas» pasa a exclusiones.
- Pregunta: ¿se confirma?
- Respuesta:Sí

### D-02. Ver los gastos de toda la casa o solo los propios

- Fuentes: la lista muestra todos los gastos de la casa y se alterna entre «Gastos del Piso» y «Mis Gastos» (F-05 UT 1011, PA 1 y 2). F-07 PA-1011.02 lo repite: «Se muestran los gastos de todo el hogar, no solo los del usuario».
- Código: cada persona ve solo los gastos que ha pagado o en los que debe una parte. No existe la vista de toda la casa. En un ticket, quien debe solo ve los productos en los que participa.
- Antecedente: consta como PA sin cumplir, no como decisión.
- Propuesta: ninguna; las dos lecturas son defendibles.
- Pregunta: ¿es un requisito pendiente (la historia queda «parcial») o el equipo decidió que solo se vean los gastos propios?
- Respuesta: solo se ven los gastos propios

### D-03. Reparto de tareas «con IA»

- Fuentes: el reparto lo hace un «algoritmo de IA» (F-05 «Asignar tareas IA», PA 1 a 3; F-03 «Asignar Tareas IA»).
- Código: lo hace un algoritmo propio de reglas, sin IA. Tiene en cuenta los puntos acumulados, la disponibilidad y las preferencias, y da siempre el mismo resultado con los mismos datos. La IA solo se usa para leer tickets.
- Propuesta: llamarlo «reparto automático» en toda la ERS y no mencionar la IA en esa historia.
- Pregunta: ¿de acuerdo, o la IA en el reparto sigue siendo un requisito pendiente?
- Respuesta: si, es reparto automatico

### D-04. Intercambio: ceder una tarea o cambiarla por otra

- Fuentes: el usuario elige a un compañero y, si acepta, la tarea pasa del usuario A al usuario B (F-05 UT 1010, PA 2 y 3). Es una cesión. La PA 1 de esa UT falta en el documento.
- Código: es un canje. Se ofrece un turno propio a cambio de un turno concreto de otra persona y, al aceptar, cambian de responsable los dos. No se puede ceder un turno sin recibir otro.
- Antecedente: hubo una versión posterior de las PA 1010 (.01 a .05) que describe el canje, la falta de disponibilidad y la cancelación. No está en `fuentes/`.
- Propuesta: documentar el canje.
- Pregunta: ¿se confirma el canje? ¿La cesión sin contrapartida se descarta o queda pendiente?
- Respuesta:Sí, entra como un intercambio de tareas.

### D-05. Rechazar una tarea asignada

- Fuentes: «Rechazo, aceptación o cambio de tareas» está entre las funciones prioritarias (F-01).
- Código: solo existe el cambio. Nadie acepta ni rechaza un turno que le asignan. Cualquier miembro puede quitar un turno desde la ficha de la tarea.
- Propuesta: registrar «aceptar o rechazar un turno asignado» como historia pendiente.
- Pregunta: ¿pendiente o descartada?
- Respuesta:Es descartada.

### D-06. Partes del backlog que no existen en la aplicación

- Fuentes: «Sistema de inventario» (17 h) y «Temas» (7 h) en F-03; «Lista de compras» en F-01.
- Código: no hay inventario, ni lista de la compra, ni cambio de tema. El tutorial de bienvenida sí promete llevar el control de «compras».
- Propuesta: las tres como historias pendientes de prioridad baja («Could»), sin criterios detallados.
- Pregunta: ¿historias pendientes o exclusiones del alcance?
- Respuesta:Exclusiones del alcance.

### D-07. Tareas quincenales y mensuales

- Fuentes: no se mencionan.
- Código: los datos admiten cinco frecuencias, pero el formulario solo ofrece «Una vez», «Semanal» y «Diaria», y el reparto automático ignora las quincenales y mensuales.
- Propuesta: la ERS recoge solo las tres que se pueden elegir.
- Pregunta: ¿se confirma?
- Respuesta:Si

### D-08. Funciones implementadas sin ningún documento que las pida

- Fuentes: no aparecen.
- Código: existen y funcionan:
  - notas de la casa, con menciones a compañeros
  - eliminar la cuenta y política de privacidad
  - cambiar el nombre de la casa y generar un código de invitación nuevo
  - avisos de entrada y salida de miembros
  - mitad de puntos si el turno se entrega después de su día
  - eliminación de la casa cuando sale su única persona
  - documentos como enlace de Google, además de archivo
  - filtro por fechas en Movimientos
- Propuesta: incluirlas como «implementada», con la fuente «aplicación actual (F-13)», y reservar «[Propuesto, sin fuente]» para lo que proponga la IA y no exista en ningún sitio.
- Pregunta: ¿vale ese criterio, o también deben llevar la marca «[Propuesto, sin fuente]»? Afecta directamente al criterio C05 del checklist.
- Respuesta:Sí, vale, ese criterios. Se implementaron sin nada.
- Decisión final: estado «implementada» y fuente «código fuente del proyecto» (F-13).

### D-09. Prioridades del backlog frente a lo construido

- Fuentes: F-01 pone como menos prioritarios el acceso, la verificación, los puntos, las preferencias, el calendario personal y las notificaciones. F-04 define el MVP: creación de la casa, liquidación de deudas, gestión de tareas y escáner de tickets.
- Código: todo eso está implementado.
- Propuesta: MoSCoW según las fuentes, no según lo construido. «Must», el MVP de F-04; «Should», lo menos prioritario de F-01 que está hecho; «Could», lo pendiente. Única excepción: registro e inicio de sesión en «Must», porque sin ellos no se puede usar el resto.
- Pregunta: ¿se acepta la regla y la excepción?
- Respuesta:Sí, se acepta la regla y la excepción.

### D-10. Límite de horas del proyecto

- Fuentes: F-03 suma 245 h y pide bajar. F-04 da 216 h totales, 72 h por sprint y 195 h estimadas, y dice que entra en el margen del 10 % (194,4 h), aunque lo supera en 0,6 h. Las UT del Sprint 1 listadas en F-04 suman 65 h.
- Código: no aplica.
- Propuesta: usar 216 h (6 personas, 4 h por semana, 9 semanas en 3 sprints) como límite.
- Pregunta: ¿es la cifra oficial?
- Respuesta:Si

## B. El código cambió después de las pruebas de aceptación

En todas, la propuesta es documentar lo que hace el código, porque parece un cambio deliberado.

| ID | Qué dicen las fuentes | Qué hace el código | Antecedente | Respuesta |
| :-- | :-- | :-- | :-- | :-- |
| D-11 | Tras registrarse se entra en la aplicación (F-05 UT 1014 PA 1; F-08 PA-1706.02) | Antes hay que confirmar el correo con un enlace que dura 24 h | Verificación del correo (PA-1014.06, no está en `fuentes/`) | |
| D-12 | Con un correo repetido se muestra «ya está en uso» (F-05 UT 1014 PA 2) | La respuesta es siempre la misma y se avisa por correo a quien ya tiene la cuenta | Decidido el 2026-12-09 | |
| D-13 | El correo se edita en el perfil y se avisa si está ocupado (F-05 UT 1016 PA 3 y 4) | Opción aparte: pide la contraseña, exige confirmar un enlace en el correo nuevo, avisa al antiguo y no revela si está ocupado | Decidido el 2026-12-08 | |
| D-14 | Un pago sin confirmar sigue contando como deuda (F-06 PA-1017.05) | Ya cuenta como pagado; si quien cobra lo rechaza, la deuda vuelve | Decidido el 2026-12-10 | |
| D-15 | No se abandona la casa si se debe dinero (F-06 PA-1017.05) | Tampoco si le deben a esa persona o si tiene un pago sin confirmar | Sin fecha | |
| D-16 | El administrador que está solo no puede abandonar la casa: tendría que eliminarla (F-06 PA-1017.06) | Puede abandonarla y la casa se elimina con todo su historial | Decidido el 2026-12-03 | |
| D-17 | Cerrar sesión solo borra la sesión del dispositivo (F-06 PA-1015.06) | También la invalida en el sistema | 2026-11-07 | |
| D-18 | «Forzar reparto (ignorar calendario)» o «Cancelar», y confirmación previa en una ventana (F-05 «Asignar tareas IA» PA 1 y 3) | Vista previa editable del reparto, con el interruptor «Ignorar el calendario». También está al asignar a mano y al pedir un cambio | Sin fecha | |
| D-19 | Documentos fijos: «Contrato de alquiler» y «Documentos legales» (F-09 PA-1701.01) | Lista de documentos con nombre libre. Todos los ven y renombran; los borra o sustituye quien los subió o el administrador | Decidido el 2026-12-10 | |
| D-20 | Vista «Mis Tareas» solo con las propias, y un tablón aparte (F-05 UT 1012 y «Vista tablón de tareas») | Una sola pantalla por día, que separa «Te toca a ti» y «De la casa» | Sin fecha | |
| D-21 | Las notificaciones se abren desde el perfil (F-05 UT 1018 y 1019) | Se abren desde Inicio | Sin fecha | |
| D-22 | El perfil muestra el correo, la fecha de entrada y el número de compañeros (F-05 UT 1016 PA 1; F-06 PA-1016.01) | Muestra foto, nombre, rol, y nombre y dirección de la casa | Rediseño de F-09 | |
| D-23 | Botón «Solicitar reembolso» en la tarjeta de balance (F-07 PA-1011.01) | Botón «Gestionar pagos»: quien debe marca el pago y quien cobra lo confirma. No se puede pedir un reembolso | Sin fecha | |

Dudas concretas dentro de esta tabla:

- **D-23**: ¿«solicitar reembolso» era solo el texto del botón o una función que falta?
- **D-15**: ¿bloquear la salida a quien le deben dinero es intencionado?
- La D23 es un texto del botón, la función no es función, y la D15 sí que se bloquea la salida a quien le deben dinero y quien debe dinero.
## C. Fuentes que faltan o no cuadran entre sí

### D-24. Encargo y actas

La Parte 1 dice que las fuentes son «actas, encargo y backlog propio». En `fuentes/` hay backlog, pruebas de aceptación y tres retrospectivas, pero no el encargo de PIN ni ningún acta de reunión. No se pueden citar sin tenerlos.

- Pregunta: ¿se pueden añadir a `fuentes/proyecto/`? Si no existen, ¿se citan solo las retrospectivas?
- Respuesta:Solo las retrospectivas.

### D-25. Pruebas de aceptación más recientes

Los comentarios del código citan PA que no están en `fuentes/`: 997, 1002, 1004, 1005, 1014.06, 1021 (verificación, .01 a .09), 1524, 1698, 1700 y 1703. Además, citan otra numeración de la 1017 (cinco PA en lugar de siete, sin la lista de casas) y de la 1010. Todo indica una versión posterior de las PA.

- Pregunta: ¿se pueden exportar a `fuentes/proyecto/`? Es lo que más mejoraría las historias: hoy crear la casa, invitar, apuntar gastos, calcular deudas, el escáner, crear tareas y verificarlas solo tienen una línea en el backlog.
- Respuesta:No se pueden exportar.

### D-26. Requisitos no funcionales

El código cita RNF-01 (seguridad y aislamiento entre casas) y RNF-02 (accesibilidad, WCAG 2.1 AA), pero no hay ningún documento que los defina en `fuentes/`.

- Pregunta: ¿existe esa lista de RNF y se puede añadir? Si no, los dos se tomarán del código y el resto de cifras irán marcadas como propuesta.
- Respuesta:No existe la lista de RNF.

### D-27. Dos versiones de las PA de 1015, 1016 y 1017

F-05 (PA Sprint 2) y F-06 (PA-UT1015-1017) describen lo mismo con textos y reglas distintos. F-06 parece posterior: es más detallada y coincide más con el código.

- Propuesta: F-06 prevalece sobre F-05.
- Respuesta:Sí.

### D-28. Trazabilidad y matrices

La Parte 1 excluye la trazabilidad, pero la teoría y el checklist de prácticas de la asignatura piden matrices (actor-CU, CU-RNF y CU-interfaz).

- Propuesta: manda la Parte 1. Cada historia lleva su campo «fuente» y cada prototipo nombra en una frase qué cubre, sin matrices.
- Respuesta:manda la parte 1.

## D. Vocabulario

### D-29. Nombres del producto y de los conceptos

| Concepto | Nombres encontrados | Propuesta para la ERS |
| :-- | :-- | :-- |
| Producto | JOMIS, room8 (F-08), Room8 | JOMIS (antes Room8) |
| Vivienda | casa, piso, hogar, apartamento, JOM | Casa; en la interfaz, «JOM» |
| Quien vive en ella | miembro, compañero, usuario, estudiante, JOMIS, JOMIES (F-09) | Miembro; en la interfaz, «JOMIS» |
| Quien la gestiona | administrador, admin, casero (en los datos) | Administrador: es un miembro más, no el casero |
| Tarea con persona, día y hora | asignación, turno, tarea | Turno; «tarea» es lo que hay que hacer |
| Cambio de turnos | swap, cambio, intercambio | Intercambio |
| Pago entre miembros | saldar, liquidar, pagar, reembolso | Pago; la acción es «saldar una deuda» |
| Clasificación por puntos | ranking, reputación, leaderboard | Ranking |

- Pregunta: ¿se aceptan estos términos?
- Respuesta:Sí

## E. Asuntos menores

- **D-30. Herramienta de demostración.** En el perfil hay una opción «Borrar asignaciones de tareas (demo)» que cualquier miembro puede usar. No sale en las capturas. Propuesta: dejarla fuera de la ERS. Respuesta: Si
- **D-31. Ideas descartadas.** F-02 son ideas, no requisitos. Propuesta: citar en exclusiones los atajos y widgets, el canje de puntos por recompensas, el «semáforo» de visitas y zonas comunes, y el inventario predictivo. Respuesta:Si
- **D-32. Quién reparte los productos de un ticket.** En F-02 cada compañero marca lo que ha consumido; en el código lo marca quien paga. F-01 solo pide elegir y corregir productos. Propuesta: documentar lo que hace el código. Respuesta:Si
- **D-33. Capturas algo anteriores al código.** La 02 y la 03 dicen «Al registrarte aceptas la política de privacidad»; el texto actual es «confirmas que has leído». La 28 nombra al proveedor que lee el ticket. Propuesta: usarlas igual, evitando la 28. Respuesta:Si
- **D-34. README del backend.** En un punto dice que los recordatorios avisan de lo que vence en 24 horas y en otro, 3 horas antes. El código usa 3 horas. Propuesta: 3 horas. Respuesta:Si
- **D-35. Capturas con posibles restos sin tapar.** En la 09 se lee varias veces «Prueba Carreras», que parece una cuenta de prueba. En la 07 y la 08 quedan trozos de texto junto a cajas grises («…ez», «Otra vez») y las iniciales de los miembros. Propuesta: no insertar la 08 ni la 09. Respuesta:Si
- **D-36. Partes formales del documento.** El encargo fija once apartados exactos y el checklist de prácticas pide portada, historial de revisiones, índice y pie de página. Propuesta: añadirlas como partes formales, sin contarlas como apartados y sin nombres de personas (solo «Equipo M11.04»). Respuesta:Esto cuando lo leas tenlo en cuenta. Lo de la checklist RS te la voy a borrar porque es de prácticas, no es de esto, o sea que no tienes que tenerlo en cuenta en ningún momento.
