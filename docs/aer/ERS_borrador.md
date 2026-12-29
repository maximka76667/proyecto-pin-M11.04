# Especificación de Requisitos Software de JOMIS

Los códigos F-xx remiten a la lista de fuentes del apartado 2.

## 1. Propósito y objetivos del sistema

### 1.1 Propósito

JOMIS (antes Room8) es una aplicación para personas que comparten vivienda. Reúne en un solo lugar los gastos comunes, las tareas domésticas y la información de la casa.

El sistema aborda tres problemas de convivencia:

- Calcular quién debe dinero a quién cuando varias personas pagan gastos comunes (F-01, F-03).
- Repartir las tareas domésticas y saber si se han hecho (F-01, F-03).
- Compartir los documentos y los avisos de la casa con todos sus miembros (F-01, F-03, F-13).

### 1.2 Objetivos

| ID | Objetivo | Meta medible | Fuente |
| :-- | :-- | :-- | :-- |
| OBJ-01 | Repartir los gastos comunes sin descuadres | En el 100 % de los gastos, la suma de las partes es igual al importe del gasto, al céntimo | F-01, F-03, F-13 |
| OBJ-02 | Reducir el número de pagos entre miembros | Las deudas de una casa de *n* miembros se saldan con un máximo de *n* − 1 pagos | F-03, F-13 |
| OBJ-03 | Evitar que los miembros copien a mano los productos de un ticket | El 100 % de los gastos registrados desde un ticket se guarda después de que un miembro revise los productos leídos | F-01, F-04, F-13 |
| OBJ-04 | Repartir las tareas de la semana según los puntos y la disponibilidad de cada miembro | El 100 % de las tareas que entran en el reparto automático termina con un turno propuesto o en la lista de tareas sin hueco | F-03, F-05, F-13 |
| OBJ-05 | Comprobar que las tareas se hacen | En una casa con dos o más miembros, el 100 % de los turnos completados tiene la confirmación de un miembro distinto de quien hizo la tarea | F-01, F-03, F-13 |
| OBJ-06 | Mantener la información de cada casa accesible solo para sus miembros | Ninguna persona ajena a una casa consulta ni modifica los datos de esa casa | F-06, F-13 |

### 1.3 Alcance

El proyecto dispone de 216 horas: 6 personas, 4 horas semanales y 3 sprints de 3 semanas (F-04). Ese límite condiciona el alcance.

- **Producto mínimo:** creación de la casa, liquidación de deudas, gestión de tareas y lectura de tickets (F-04).
- **Ampliación:** acceso y perfil, verificación, puntos, preferencias, disponibilidad, avisos, documentos, idiomas, tutorial y notas (F-01, F-03, F-13).

Ningún documento pide las funciones de la tabla siguiente, pero están implementadas. Su fuente es el código fuente del proyecto.

| Función | Estado | Fuente |
| :-- | :-- | :-- |
| Publicar notas en la casa y mencionar en ellas a otros miembros | Implementada | Código fuente del proyecto (F-13) |
| Eliminar la cuenta y consultar la política de privacidad | Implementada | Código fuente del proyecto (F-13) |
| Cambiar el nombre de la casa y generar un código de invitación nuevo | Implementada | Código fuente del proyecto (F-13) |
| Avisar de la entrada y la salida de miembros | Implementada | Código fuente del proyecto (F-13) |
| Dar la mitad de los puntos por un turno entregado después de su día | Implementada | Código fuente del proyecto (F-13) |
| Eliminar la casa cuando la abandona su único miembro | Implementada | Código fuente del proyecto (F-13) |
| Guardar un documento como enlace, además de como archivo | Implementada | Código fuente del proyecto (F-13) |
| Filtrar los movimientos por fechas | Implementada | Código fuente del proyecto (F-13) |
| Activar o desactivar los recordatorios de tareas | Implementada | Código fuente del proyecto (F-13) |

Quedan fuera del alcance:

- Pertenecer a más de una casa a la vez (F-15).
- Ver gastos de la casa en los que no se participa (F-15).
- Aceptar o rechazar un turno recién asignado, y ceder un turno sin recibir otro a cambio (F-15).
- El inventario, la lista de la compra y la elección del tema visual (F-15).
- Mover dinero: el sistema registra los pagos, pero los miembros los hacen por su cuenta (F-13).

La lista completa está en el apartado 11.

## 2. Lista de fuentes de requisitos

Los documentos F-01 a F-12 son del equipo. F-02 recoge ideas: solo se cita para explicar exclusiones o a personas afectadas, nunca como origen de un requisito.

| ID | Fuente | Qué aporta |
| :-- | :-- | :-- |
| | **Stakeholders relevantes** | |
| F-15 | Decisiones del equipo de desarrollo del 29 de diciembre de 2026 | Respuestas a las contradicciones entre documentos y aplicación |
| | **Documentos propios** | |
| F-01 | Especificaciones del backlog | Funciones iniciales y su prioridad |
| F-02 | Funcionalidades extra | Ideas sin compromiso |
| F-03 | Backlog de unidades de trabajo | Funciones previstas con sus horas |
| F-04 | Unidades de trabajo del Sprint 1 | Producto mínimo y límite de horas |
| F-05 | Pruebas de aceptación del Sprint 2 | Comportamiento esperado de tareas, gastos, acceso, perfil, casas y avisos |
| F-06 | Pruebas de aceptación 1015 a 1017 | Contraseña, perfil y pertenencia a la casa. Prevalece sobre F-05 |
| F-07 | Pruebas de aceptación 1011 | Pantallas de gastos y movimientos |
| F-08 | Pruebas de aceptación 1706 | Pantallas de acceso y registro |
| F-09 | Pruebas de aceptación 1701 | Pantallas de perfil y miembros |
| F-10 | Retrospectiva del Sprint 1 | Seguimiento del proyecto |
| F-11 | Retrospectiva del Sprint 2 | Seguimiento del proyecto |
| F-12 | Retrospectiva del Sprint 3 | Seguimiento del proyecto |
| | **Documentación del sistema actual** | |
| F-13 | Código fuente del proyecto, versión del 17 de diciembre de 2026 | Funciones implementadas y sus reglas. Es la única fuente de las que ningún documento pide |
| F-14 | Capturas de la aplicación | Prototipos de interfaz |
| | **Reglamentos y normas** | |
| F-16 | Reglamento General de Protección de Datos (RGPD) | Tratamiento de datos personales |
| F-17 | Ley Orgánica 3/2018 (LOPDGDD) | Edad mínima y derechos digitales |
| F-18 | Pautas de accesibilidad WCAG 2.1, nivel AA | Accesibilidad de la interfaz |

F-16, F-17 y F-18 constan porque la aplicación las cita (F-13). El encargo de la asignatura PIN y las actas de reunión no estaban disponibles: ningún requisito de este documento se apoya en ellos.

## 3. Perfiles de stakeholders

| Categoría | Stakeholder | Relación con el sistema | Objetivo o interés | Fuente |
| :-- | :-- | :-- | :-- | :-- |
| Cliente | Equipo de desarrollo | Decide el alcance y construye el sistema | Entregar el producto mínimo dentro de las 216 horas | F-04, F-15 |
| Usuario directo | Visitante | Se registra, inicia sesión o recupera su contraseña | Entrar en el sistema con una cuenta propia | F-03, F-08 |
| Usuario directo | Usuario | Tiene cuenta, pero todavía no pertenece a una casa | Crear una casa o unirse a una | F-03, F-13 |
| Usuario directo | Miembro | Apunta gastos, salda deudas, hace tareas y consulta la información de la casa | Compartir gastos y tareas con cuentas claras | F-01, F-03 |
| Usuario directo | Administrador | Es un miembro que además gestiona la casa y sus miembros | Controlar quién pertenece a la casa | F-06, F-09 |
| Usuario indirecto | Antiguo miembro | Ya no accede a la casa, pero sus gastos y tareas siguen en el historial | Irse sin cuentas pendientes | F-06, F-13 |
| Usuario indirecto | Propietario de la vivienda | No usa el sistema; su contrato de alquiler puede guardarse en él | Que el contrato solo lo vean los miembros de la casa [Propuesto, sin fuente] | F-01, F-02 |
| Otro | Equipo de Bellas Artes | Estudiantes que colaboran en el proyecto con el diseño visual de la interfaz | Que la aplicación refleje el diseño acordado con el equipo de desarrollo | F-11, F-12, F-15 |

## 4. Glosario

La última columna recoge otros nombres que aparecen en las fuentes o en la interfaz. En este documento se usa siempre el término de la primera.

### 4.1 Términos del dominio

| Término | Definición | Equivalencias |
| :-- | :-- | :-- |
| JOMIS | Nombre del sistema que describe este documento | Room8 |
| Casa | Vivienda compartida que agrupa a sus miembros, gastos, tareas y documentos | Piso, hogar, apartamento, «JOM» |
| Visitante | Persona que no ha iniciado sesión | |
| Usuario | Persona con cuenta en el sistema | Estudiante |
| Miembro | Usuario que pertenece a una casa | Compañero, «JOMIS», «JOMIES» |
| Administrador | Miembro que gestiona la casa y a sus miembros. Hay uno por casa y no es el propietario de la vivienda | Admin, casero |
| Antiguo miembro | Usuario que perteneció a una casa y ya no pertenece a ella | |
| Código de invitación | Código que permite a un usuario unirse a una casa | Enlace de invitación |
| Gasto | Importe que paga un miembro y se reparte entre varios | Transacción |
| Participante | Miembro que asume una parte de un gasto | Deudor |
| Ticket | Justificante de compra cuyos productos se convierten en un gasto | Recibo |
| Producto | Línea de un ticket, con nombre, cantidad y precio | |
| Deuda | Importe que un miembro debe a otro | |
| Balance | Diferencia entre lo que le deben a un miembro y lo que ese miembro debe | Saldo |
| Pago | Entrega de dinero con la que un miembro salda una deuda. Está pendiente hasta que quien cobra lo confirma | Liquidación, reembolso |
| Movimiento | Gasto o pago que aparece en el historial de un miembro | |
| Tarea | Trabajo doméstico definido en la casa, con duración, frecuencia y puntos | |
| Turno | Tarea asignada a un miembro en un día y una hora | Asignación |
| Reparto automático | Propuesta de turnos para una semana que el sistema calcula con los puntos, la disponibilidad y las preferencias de los miembros | Reparto con IA |
| Intercambio | Cambio de un turno propio por el turno de otro miembro, con el acuerdo de los dos | *Swap*, cambio |
| Verificación | Comprobación de un turno entregado que hace un miembro distinto de quien lo hizo | Validación |
| Verificador | Miembro que el sistema elige para hacer una verificación | |
| Puntos | Valor que gana un miembro al completar un turno | |
| Ranking | Clasificación de los miembros de una casa por puntos | Reputación, *leaderboard* |
| Disponibilidad | Franjas de la semana en las que un miembro puede recibir turnos | Calendario personal |
| Preferencia | Grado en que un miembro quiere recibir una tarea: la prefiere, le es indiferente o prefiere evitarla | |
| Aviso | Mensaje del sistema a un miembro sobre un hecho de su casa | Notificación |
| Nota | Texto breve que un miembro deja a la vista de su casa | |
| Documento | Archivo o enlace guardado para todos los miembros de una casa | |

### 4.2 Términos técnicos

| Término | Definición |
| :-- | :-- |
| ERS | Especificación de Requisitos Software: este documento |
| MoSCoW | Método de priorización con cuatro niveles: *Must*, *Should*, *Could* y *Won't* |
| Producto mínimo | Conjunto menor de funciones con el que el sistema resulta útil. También se llama MVP |
| RGPD | Reglamento General de Protección de Datos de la Unión Europea |
| WCAG | Pautas internacionales de accesibilidad para contenido digital |

## 5. Modelo de dominio

El modelo recoge los conceptos sobre los que el sistema guarda información. Se muestra en tres vistas para que se lea bien: las clases Casa y Miembro son las mismas en todas.

**Vista 1. Casa e información compartida**

![Modelo de dominio: casa e información compartida](diagramas/dominio-casa.png)

**Vista 2. Gastos y pagos**

![Modelo de dominio: gastos y pagos](diagramas/dominio-gastos.png)

**Vista 3. Tareas y turnos**

![Modelo de dominio: tareas y turnos](diagramas/dominio-tareas.png)

Reglas que el diagrama no expresa:

- El administrador de una casa es uno de los miembros de esa casa.
- Un gasto tiene al menos un participante distinto de quien lo paga.
- Un producto que no comparte ningún miembro queda a cargo de quien paga el gasto.
- Quien hace un pago y quien lo recibe son miembros distintos.
- El verificador de un turno es un miembro distinto del responsable del turno.
- Un turno tiene como máximo una verificación vigente. Si se rechaza y se entrega de nuevo, la verificación nueva sustituye a la anterior.
- Los dos turnos de un intercambio tienen responsables distintos.
- Los gastos, los pagos y los turnos completados de un antiguo miembro se conservan.

La deuda, el balance y el ranking no aparecen como clases porque se calculan a partir de los gastos, los pagos y los puntos. El visitante y el usuario sin casa tampoco aparecen: no guardan relación con los demás conceptos.

## 6. Diagrama de contexto

![Diagrama de contexto](diagramas/contexto.png)

| Actor | Tipo | Relación con el sistema |
| :-- | :-- | :-- |
| Visitante | Persona | Se registra, inicia sesión y recupera su contraseña |
| Usuario | Persona | Crea una casa o se une a una |
| Miembro | Persona | Usa los gastos, las tareas y la información de su casa. Hereda de Usuario |
| Administrador | Persona | Gestiona la casa y a sus miembros. Hereda de Miembro |
| Google (inicio de sesión) | Sistema externo | Confirma la identidad de quien entra con su cuenta de Google |
| Google Calendar | Sistema externo | Aporta las horas ocupadas de los miembros que conectan su calendario |
| Servicio de lectura de tickets | Sistema externo | Extrae los productos de la foto de un ticket |
| Servicio de correo electrónico | Sistema externo | Entrega los mensajes de la cuenta |
| Servicio de notificaciones al móvil | Sistema externo | Entrega los avisos en el móvil |

El sistema no se conecta con bancos ni con plataformas de pago.

## 7. Diagrama de casos de uso

Los casos de uso se reparten en seis diagramas para que se lean bien. El límite del sistema y los actores son los mismos que en el diagrama de contexto.

**7.1. Cuenta y perfil**

![Casos de uso: cuenta y perfil](diagramas/cu-cuenta.png)

**7.2. Casa y miembros**

![Casos de uso: casa y miembros](diagramas/cu-casa.png)

**7.3. Gastos y deudas**

![Casos de uso: gastos y deudas](diagramas/cu-gastos.png)

**7.4. Tareas, turnos e intercambios**

![Casos de uso: tareas, turnos e intercambios](diagramas/cu-tareas.png)

**7.5. Disponibilidad, preferencias y ranking**

![Casos de uso: disponibilidad, preferencias y ranking](diagramas/cu-planificacion.png)

**7.6. Avisos, notas y documentos**

![Casos de uso: avisos, notas y documentos](diagramas/cu-informacion.png)

Un miembro hereda los casos de uso del usuario, aunque solo puede crear una casa o unirse a otra después de abandonar la suya. El inicio de sesión es un caso de uso independiente: es necesario antes de los demás, pero no forma parte de ellos.

## 8. Historias de usuario

### 8.1 Lista de historias

La prioridad sigue el método MoSCoW:

- ***Must*:** forma parte del producto mínimo definido en F-04, o es necesaria para entrar en el sistema.
- ***Should*:** la piden otros documentos del proyecto, fuera del producto mínimo.
- ***Could*:** solo figura en el backlog de unidades de trabajo (F-03), sin pruebas de aceptación, o solo en el código fuente del proyecto (F-13).
- ***Won't*:** está excluida del alcance. Estas funciones se recogen en el apartado 11, sin historia propia.

El estado puede ser implementada, parcial o pendiente. Las 47 historias están implementadas en la versión descrita, porque el equipo excluyó del alcance las funciones sin desarrollar (F-15). Las que solo citan F-13 no tienen ningún documento que las pida.

**Cuenta y perfil**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-01 | Registrarse | Visitante | *Must* | F-03, F-05, F-08 | Implementada |
| HU-02 | Iniciar sesión | Visitante | *Must* | F-03, F-05, F-08 | Implementada |
| HU-03 | Recuperar la contraseña | Visitante | *Should* | F-08, F-13 | Implementada |
| HU-04 | Cerrar sesión | Usuario | *Should* | F-03, F-06 | Implementada |
| HU-05 | Cambiar la contraseña | Miembro | *Should* | F-03, F-06 | Implementada |
| HU-06 | Editar el nombre y la foto del perfil | Miembro | *Should* | F-05, F-06 | Implementada |
| HU-07 | Cambiar el correo de la cuenta | Miembro | *Should* | F-05, F-13 | Implementada |
| HU-08 | Eliminar la cuenta | Usuario | *Could* | F-13 | Implementada |
| HU-09 | Elegir el idioma | Miembro | *Could* | F-03 | Implementada |
| HU-10 | Seguir el tutorial de bienvenida | Miembro | *Could* | F-03 | Implementada |

**Casa y miembros**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-11 | Crear una casa | Usuario | *Must* | F-03, F-04 | Implementada |
| HU-12 | Unirse a una casa | Usuario | *Must* | F-01, F-03, F-04 | Implementada |
| HU-13 | Invitar a una persona | Miembro | *Must* | F-03, F-04, F-13 | Implementada |
| HU-14 | Consultar los miembros de la casa | Miembro | *Should* | F-09 | Implementada |
| HU-15 | Abandonar la casa | Miembro | *Should* | F-06, F-13 | Implementada |
| HU-16 | Eliminar a un miembro | Administrador | *Should* | F-09, F-13 | Implementada |
| HU-17 | Ceder la administración | Administrador | *Should* | F-06, F-09 | Implementada |
| HU-18 | Cambiar el nombre de la casa | Administrador | *Could* | F-13 | Implementada |

**Gastos y deudas**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-19 | Registrar un gasto | Miembro | *Must* | F-01, F-03, F-04 | Implementada |
| HU-20 | Modificar o eliminar un gasto | Miembro | *Must* | F-03, F-04 | Implementada |
| HU-21 | Leer y revisar un ticket | Miembro | *Must* | F-01, F-03, F-04 | Implementada |
| HU-22 | Repartir los productos de un ticket | Miembro | *Must* | F-01, F-11, F-13 | Implementada |
| HU-23 | Consultar el balance y las deudas | Miembro | *Must* | F-01, F-03, F-04, F-07 | Implementada |
| HU-24 | Consultar los movimientos | Miembro | *Should* | F-03, F-05, F-07, F-15 | Implementada |
| HU-25 | Saldar una deuda | Miembro | *Must* | F-01, F-03, F-04 | Implementada |
| HU-26 | Confirmar o rechazar un pago | Miembro | *Must* | F-06, F-13 | Implementada |

**Tareas, turnos e intercambios**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-27 | Crear una tarea | Miembro | *Must* | F-01, F-03, F-04 | Implementada |
| HU-28 | Modificar o eliminar una tarea | Miembro | *Must* | F-03, F-04 | Implementada |
| HU-29 | Asignar o quitar un turno | Miembro | *Must* | F-03, F-04, F-13 | Implementada |
| HU-30 | Consultar los turnos de la casa | Miembro | *Must* | F-03, F-04, F-05 | Implementada |
| HU-31 | Repartir las tareas de la semana | Miembro | *Should* | F-01, F-03, F-05, F-15 | Implementada |
| HU-32 | Entregar un turno | Miembro | *Should* | F-01, F-03, F-13 | Implementada |
| HU-33 | Verificar un turno | Miembro | *Should* | F-01, F-03, F-13 | Implementada |
| HU-34 | Solicitar un intercambio | Miembro | *Should* | F-01, F-03, F-05, F-15 | Implementada |
| HU-35 | Responder a un intercambio | Miembro | *Should* | F-01, F-03, F-05, F-15 | Implementada |
| HU-36 | Consultar los puntos y el ranking | Miembro | *Should* | F-01, F-03 | Implementada |

**Disponibilidad y preferencias**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-37 | Indicar la disponibilidad semanal | Miembro | *Should* | F-01, F-05 | Implementada |
| HU-38 | Conectar Google Calendar | Miembro | *Should* | F-01, F-05 | Implementada |
| HU-39 | Consultar la disponibilidad de la casa | Miembro | *Should* | F-03, F-13 | Implementada |
| HU-40 | Indicar las preferencias de tareas | Miembro | *Should* | F-01, F-03 | Implementada |

**Avisos, notas y documentos**

| ID | Historia | Rol | Prioridad | Fuente | Estado |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HU-41 | Recibir avisos de gastos y pagos | Miembro | *Should* | F-01, F-03, F-05 | Implementada |
| HU-42 | Recibir avisos de tareas | Miembro | *Should* | F-01, F-03, F-05 | Implementada |
| HU-43 | Recibir avisos de miembros y menciones | Miembro | *Could* | F-13 | Implementada |
| HU-44 | Activar o desactivar los recordatorios de tareas | Miembro | *Could* | F-13 | Implementada |
| HU-45 | Publicar o eliminar una nota | Miembro | *Could* | F-13 | Implementada |
| HU-46 | Guardar un documento | Miembro | *Should* | F-01, F-03, F-09 | Implementada |
| HU-47 | Consultar, modificar o eliminar un documento | Miembro | *Should* | F-03, F-09, F-13 | Implementada |

### 8.2 Detalle de las historias

Cada ficha sigue la plantilla de la asignatura: identificador, nombre, prioridad, frase «Como… quiero… para…» y criterios de aceptación. Se añaden la fuente, el estado y las excepciones.

Los criterios describen lo que hace la versión actual, comprobado en el código fuente del proyecto (F-13). La fuente de cada ficha indica de dónde sale la historia. Los textos entre comillas son los que muestra la aplicación.

#### Cuenta y perfil

##### HU-01. Registrarse

**Prioridad:** *Must*. **Fuente:** F-03, F-05, F-08. **Estado:** implementada.

Como **visitante**, quiero crear una cuenta con mi correo para entrar en JOMIS con mis propios datos.

Criterios de aceptación:

- El sistema deberá pedir el nombre, el correo y la contraseña.
- El sistema deberá ofrecer en el registro crear una casa o unirse a una con un código de invitación.
- El sistema deberá aceptar solo nombres de 1 a 50 caracteres.
- El sistema deberá aceptar solo contraseñas de 8 caracteres o más, con al menos una letra y un número.
- El sistema deberá enviar un enlace de confirmación, válido durante 24 horas, al correo indicado.
- El sistema deberá permitir el acceso a la cuenta solo después de que el visitante abra ese enlace.
- El sistema deberá mostrar un acceso a la política de privacidad antes de crear la cuenta.

Excepciones:

- **Campo vacío o no válido:** si un dato obligatorio falta o no cumple su regla, el sistema deberá indicarlo junto al campo y no crear la cuenta.
- **Correo ya registrado:** si el correo pertenece a una cuenta confirmada, el sistema deberá mostrar la misma respuesta que en un registro nuevo y avisar por correo a su titular.
- **Enlace caducado:** si han pasado más de 24 horas, el sistema deberá rechazar el enlace. Al repetir el registro, deberá enviar uno nuevo.
- **Código de invitación no válido:** si el código no corresponde a ninguna casa, el sistema deberá mostrar «El código introducido no es válido o ha caducado» y no crear la cuenta.

##### HU-02. Iniciar sesión

**Prioridad:** *Must*. **Fuente:** F-03, F-05, F-08. **Estado:** implementada.

Como **visitante**, quiero iniciar sesión con mi correo o con mi cuenta de Google para acceder a la información de mi casa.

Criterios de aceptación:

- El sistema deberá permitir el acceso con correo y contraseña o con una cuenta de Google.
- El sistema deberá mantener la sesión abierta durante 30 días, salvo que el usuario la cierre antes.
- El sistema deberá mostrar la pantalla de inicio a quien pertenece a una casa.
- El sistema deberá ofrecer crear una casa o unirse a una a quien no pertenece a ninguna.

Excepciones:

- **Credenciales incorrectas:** si el correo o la contraseña no coinciden, el sistema deberá mostrar «Correo o contraseña incorrectos», sin indicar cuál de los dos falla.
- **Correo sin confirmar:** si la cuenta no está confirmada, el sistema deberá mostrar «Tienes que confirmar tu email antes de entrar» y denegar el acceso.
- **Demasiados intentos:** si se acumulan 10 intentos fallidos con el mismo correo y desde la misma conexión en 15 minutos, el sistema deberá rechazar los siguientes hasta que pase ese plazo.

##### HU-03. Recuperar la contraseña

**Prioridad:** *Should*. **Fuente:** F-08, F-13. **Estado:** implementada.

Como **visitante**, quiero recuperar mi contraseña desde mi correo para volver a entrar si la he olvidado.

Criterios de aceptación:

- El sistema deberá enviar un código de 8 dígitos al correo indicado, si pertenece a una cuenta.
- El sistema deberá aceptar cada código una sola vez y durante los 15 minutos siguientes a su envío.
- El sistema deberá pedir la contraseña nueva dos veces.
- El sistema deberá aplicar a la contraseña nueva las reglas del registro.
- El sistema deberá cerrar todas las sesiones abiertas de la cuenta al guardar la contraseña nueva.

Excepciones:

- **Correo no registrado:** si el correo no pertenece a ninguna cuenta, el sistema deberá mostrar el mismo mensaje que si existiera: «Si el email está registrado, te hemos enviado un código».
- **Código incorrecto o caducado:** si el código no es válido, el sistema deberá mostrar «El código no es válido o ha caducado». Tras 5 intentos fallidos, deberá anularlo.
- **Petición repetida:** si no han pasado 60 segundos desde el último código, el sistema no deberá enviar otro.

##### HU-04. Cerrar sesión

**Prioridad:** *Should*. **Fuente:** F-03, F-06. **Estado:** implementada.

Como **usuario**, quiero cerrar mi sesión para que nadie use mi cuenta desde ese dispositivo.

Criterios de aceptación:

- El sistema deberá pedir confirmación antes de cerrar la sesión.
- El sistema deberá invalidar la sesión.
- El sistema deberá mostrar la pantalla de acceso después de cerrar la sesión.
- El sistema deberá exigir un nuevo inicio de sesión para volver a ver los datos de la casa.

Excepciones:

- **Sesión ya caducada:** si la sesión había caducado, el sistema deberá mostrar igualmente la pantalla de acceso.

##### HU-05. Cambiar la contraseña

**Prioridad:** *Should*. **Fuente:** F-03, F-06. **Estado:** implementada.

Como **miembro**, quiero cambiar mi contraseña para mantener protegida mi cuenta.

Criterios de aceptación:

- El sistema deberá pedir la contraseña actual y la nueva, esta última dos veces.
- El sistema deberá aplicar a la contraseña nueva las reglas del registro.
- El sistema deberá mantener abierta la sesión en uso.
- El sistema deberá cerrar las demás sesiones de la cuenta.
- El sistema deberá avisar del cambio por correo.

Excepciones:

- **Contraseña actual incorrecta:** si no coincide, el sistema deberá mostrar «La contraseña actual es incorrecta» y conservar la anterior.
- **Repetición distinta:** si las dos contraseñas nuevas no son iguales, el sistema deberá mostrar «Las contraseñas nuevas no coinciden».
- **Misma contraseña:** si la nueva es igual a la actual, el sistema deberá rechazarla.
- **Cuenta de Google:** si la cuenta no tiene contraseña, el sistema no deberá ofrecer esta opción.

##### HU-06. Editar el nombre y la foto del perfil

**Prioridad:** *Should*. **Fuente:** F-05, F-06. **Estado:** implementada.

Como **miembro**, quiero cambiar mi nombre y mi foto para que los demás miembros me reconozcan.

Criterios de aceptación:

- El sistema deberá mostrar en el perfil la foto, el nombre y el rol del miembro, y el nombre y la dirección de su casa.
- El sistema deberá aceptar solo nombres de 1 a 50 caracteres.
- El sistema deberá aceptar fotos en formato JPG, PNG o WebP de hasta 5 MB.
- El sistema deberá permitir quitar la foto. Sin foto, deberá mostrar la inicial del nombre.

Excepciones:

- **Nombre vacío o largo:** si el nombre no cumple su regla, el sistema deberá indicar el motivo y conservar el anterior.
- **Foto no admitida:** si el formato o el tamaño no son válidos, el sistema deberá indicar el motivo y conservar la foto anterior.
- **Sin conexión:** si no se puede guardar, el sistema deberá mostrar «No se ha podido conectar. Inténtalo de nuevo».

##### HU-07. Cambiar el correo de la cuenta

**Prioridad:** *Should*. **Fuente:** F-05, F-13. **Estado:** implementada.

Como **miembro**, quiero cambiar el correo de mi cuenta para seguir recibiendo los mensajes si dejo de usar el anterior.

Criterios de aceptación:

- El sistema deberá pedir la contraseña y el correo nuevo.
- El sistema deberá enviar al correo nuevo un enlace de confirmación válido durante 24 horas.
- El sistema deberá mantener el correo anterior hasta que se abra ese enlace.
- El sistema deberá mostrar el cambio de correo pendiente.
- El sistema deberá permitir la cancelación del cambio pendiente.
- El sistema deberá avisar al correo anterior, con una opción para deshacer el cambio durante 7 días.

Excepciones:

- **Correo de otra cuenta:** si el correo nuevo ya está registrado, el sistema deberá mostrar la misma respuesta que con uno libre y avisar a esa dirección.
- **Mismo correo:** si el correo nuevo es el actual, el sistema deberá mostrar «Ese ya es tu correo».
- **Cuenta de Google:** si la cuenta no tiene contraseña, el sistema no deberá ofrecer esta opción.

##### HU-08. Eliminar la cuenta

**Prioridad:** *Could*. **Fuente:** F-13. **Estado:** implementada.

Como **usuario**, quiero eliminar mi cuenta para que JOMIS deje de guardar mis datos personales.

Criterios de aceptación:

- El sistema deberá pedir la contraseña antes de eliminar la cuenta. En las cuentas de Google, deberá pedir que se escriba «ELIMINAR».
- El sistema deberá sustituir el nombre por «Usuario eliminado» en los gastos y tareas que se conservan en la casa.
- El sistema deberá sacar al usuario de su casa con las reglas de HU-15.
- El sistema deberá permitir consultar la política de privacidad desde el perfil.

Excepciones:

- **Cuentas pendientes:** si el usuario debe dinero, le deben dinero o tiene un pago sin confirmar, el sistema deberá rechazar la eliminación e indicar el motivo.
- **Administrador con más miembros:** si el usuario administra una casa con otros miembros, el sistema deberá exigir que ceda antes la administración.
- **Demasiados intentos:** si la contraseña falla 5 veces en 15 minutos, el sistema deberá rechazar los intentos siguientes hasta que pase ese plazo.

##### HU-09. Elegir el idioma

**Prioridad:** *Could*. **Fuente:** F-03. **Estado:** implementada.

Como **miembro**, quiero elegir el idioma de la aplicación para usarla en la lengua que mejor entiendo.

Criterios de aceptación:

- El sistema deberá ofrecer castellano, inglés, euskera, valenciano, polaco y ruso.
- El sistema deberá mostrar los textos de la interfaz en el idioma elegido.
- El sistema deberá conservar el idioma elegido en la cuenta del miembro.

Excepciones:

- **Textos de los miembros:** si un texto lo ha escrito un miembro, como una nota o el título de una tarea, el sistema deberá mostrarlo sin traducir.

##### HU-10. Seguir el tutorial de bienvenida

**Prioridad:** *Could*. **Fuente:** F-03. **Estado:** implementada.

Como **miembro**, quiero seguir un tutorial la primera vez que entro para saber qué puedo hacer en cada pantalla.

Criterios de aceptación:

- El sistema deberá mostrar tres pantallas de presentación y un recorrido por la barra de navegación.
- El sistema deberá mostrar el tutorial una sola vez por cuenta.

Excepciones:

- **Tutorial omitido:** si el miembro elige «Omitir», el sistema deberá cerrar el tutorial y no volver a mostrarlo.

#### Casa y miembros

##### HU-11. Crear una casa

**Prioridad:** *Must*. **Fuente:** F-03, F-04. **Estado:** implementada.

Como **usuario**, quiero crear una casa para gestionar en ella los gastos y las tareas con quienes vivo.

Criterios de aceptación:

- El sistema deberá pedir el nombre y la dirección de la casa.
- El sistema deberá aceptar nombres de 3 a 50 caracteres y direcciones de hasta 300.
- El sistema deberá convertir en administrador a quien crea la casa.
- El sistema deberá generar un código de invitación para la casa.

Excepciones:

- **Datos no válidos:** si falta el nombre o la dirección, o el nombre no cumple su regla, el sistema deberá indicar el motivo y no crear la casa.
- **Usuario con casa:** si el usuario ya pertenece a una casa, el sistema deberá mostrar «Sal de tu piso antes de crear otro».

##### HU-12. Unirse a una casa

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04. **Estado:** implementada.

Como **usuario**, quiero unirme a una casa con un código o un enlace para compartir los gastos y las tareas con quienes ya viven en ella.

Criterios de aceptación:

- El sistema deberá aceptar el código de invitación o el enlace que lo contiene.
- El sistema deberá añadir al usuario a la casa con el rol de miembro.
- El sistema deberá avisar de la incorporación a los demás miembros.

Excepciones:

- **Código no válido:** si el código no corresponde a ninguna casa, el sistema deberá mostrar «El código introducido no es válido o ha caducado».
- **Usuario con casa:** si el usuario ya pertenece a una casa, el sistema deberá indicarle que tiene que abandonarla antes de unirse a otra.

##### HU-13. Invitar a una persona

**Prioridad:** *Must*. **Fuente:** F-03, F-04, F-13. **Estado:** implementada.

Como **miembro**, quiero compartir el código de invitación de mi casa para que otra persona se una a ella.

Criterios de aceptación:

- El sistema deberá permitir que cualquier miembro comparta el código de invitación y su enlace.
- El sistema deberá permitir que cualquier miembro genere un código nuevo.
- El sistema deberá generar un código nuevo cuando un miembro abandona la casa o es eliminado de ella.

Excepciones:

- **Código sustituido:** si alguien usa un código anterior al vigente, el sistema deberá rechazarlo.

##### HU-14. Consultar los miembros de la casa

**Prioridad:** *Should*. **Fuente:** F-09. **Estado:** implementada.

Como **miembro**, quiero ver quién vive en mi casa para saber con quién comparto los gastos y las tareas.

Criterios de aceptación:

- El sistema deberá mostrar la foto o la inicial, el nombre y el rol de cada miembro de la casa.
- El sistema deberá mostrar las opciones «Hacer admin» y «Eliminar miembro» solo al administrador.

Excepciones:

- **Persona ajena:** si quien consulta no pertenece a la casa, el sistema deberá denegar el acceso con el mensaje «No perteneces a este piso».

##### HU-15. Abandonar la casa

**Prioridad:** *Should*. **Fuente:** F-06, F-13. **Estado:** implementada.

Como **miembro**, quiero abandonar mi casa para dejar de compartir gastos y tareas cuando me mudo.

Criterios de aceptación:

- El sistema deberá pedir confirmación antes de la salida.
- El sistema deberá retirar el acceso del miembro a los datos de la casa.
- El sistema deberá eliminar sus turnos sin hacer desde ese día, sus intercambios pendientes y sus preferencias.
- El sistema deberá conservar sus gastos, sus pagos, sus puntos y sus turnos en verificación.
- El sistema deberá avisar de la salida a los demás miembros.

Excepciones:

- **Cuentas pendientes:** si el miembro debe dinero, le deben dinero o tiene un pago sin confirmar, el sistema deberá mostrar «No puedes abandonar la casa con deudas pendientes».
- **Administrador con más miembros:** si el administrador no está solo, el sistema deberá exigir que ceda antes la administración.
- **Único miembro:** si no queda nadie más en la casa, el sistema deberá advertir de que se borrará con todo su historial y eliminarla al confirmar.

##### HU-16. Eliminar a un miembro

**Prioridad:** *Should*. **Fuente:** F-09, F-13. **Estado:** implementada.

Como **administrador**, quiero eliminar a un miembro de la casa para que solo accedan a ella quienes viven allí.

Criterios de aceptación:

- El sistema deberá pedir confirmación antes de eliminar al miembro.
- El sistema deberá aplicar al miembro eliminado los mismos efectos que en HU-15.
- El sistema deberá informar una vez al miembro eliminado de que ya no pertenece a la casa.

Excepciones:

- **Cuentas pendientes:** si el miembro tiene deudas, cobros o pagos sin confirmar, el sistema deberá rechazar la eliminación e indicar el motivo.
- **Miembro sin permiso:** si quien lo intenta no es el administrador, el sistema deberá mostrar «Solo el administrador de la casa puede eliminar miembros».

##### HU-17. Ceder la administración

**Prioridad:** *Should*. **Fuente:** F-06, F-09. **Estado:** implementada.

Como **administrador**, quiero ceder la administración a otro miembro para que la casa siga gestionada si me voy.

Criterios de aceptación:

- El sistema deberá pedir confirmación antes de la cesión.
- El sistema deberá asignar el rol de administrador al miembro elegido y el de miembro a quien lo cede.
- El sistema deberá mantener un único administrador por casa.

Excepciones:

- **Persona ajena:** si la persona elegida ya no pertenece a la casa, el sistema deberá rechazar la cesión.
- **Miembro sin permiso:** si quien lo intenta no es el administrador, el sistema deberá rechazar la cesión.

##### HU-18. Cambiar el nombre de la casa

**Prioridad:** *Could*. **Fuente:** F-13. **Estado:** implementada.

Como **administrador**, quiero cambiar el nombre de la casa para que los miembros la identifiquen.

Criterios de aceptación:

- El sistema deberá aceptar nombres de 3 a 50 caracteres.
- El sistema deberá mostrar el nombre nuevo a todos los miembros.

Excepciones:

- **Nombre no válido:** si el nombre no cumple su regla, el sistema deberá indicar el motivo y conservar el anterior.
- **Miembro sin permiso:** si el miembro no es el administrador, el sistema no deberá permitir el cambio.

#### Gastos y deudas

##### HU-19. Registrar un gasto

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero registrar un gasto que he pagado para que se reparta entre quienes participan en él.

Criterios de aceptación:

- El sistema deberá pedir el importe, el concepto, la categoría, la fecha y los participantes.
- El sistema deberá registrar como pagador al miembro que apunta el gasto.
- El sistema deberá aceptar importes mayores que 0 € y hasta 10.000,00 €.
- El sistema deberá ofrecer las categorías Compra, Suministros, Hogar, Ocio y Otro.
- El sistema deberá repartir el importe a partes iguales, con una diferencia máxima de un céntimo entre participantes y sin alterar el total.
- El sistema deberá avisar del gasto a los participantes distintos del pagador.

Excepciones:

- **Sin otro participante:** si el pagador es el único elegido, el sistema deberá mostrar «Elige al menos a otra persona: un gasto solo tuyo no genera deudas».
- **Importe o concepto no válido:** si el importe está fuera de los límites, o el concepto está vacío o supera los 100 caracteres, el sistema deberá indicarlo y no guardar el gasto.
- **Fecha futura:** si la fecha es posterior al día actual, el sistema deberá rechazarla.

##### HU-20. Modificar o eliminar un gasto

**Prioridad:** *Must*. **Fuente:** F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero modificar o eliminar un gasto que he pagado para corregir un error sin descuadrar las cuentas.

Criterios de aceptación:

- El sistema deberá permitir la modificación y la eliminación solo al pagador del gasto.
- El sistema deberá volver a calcular las deudas de los participantes después del cambio.
- El sistema deberá pedir confirmación antes de eliminar un gasto o un ticket completo.
- El sistema deberá avisar del cambio o de la eliminación a los participantes afectados.

Excepciones:

- **Antiguo miembro en el gasto:** si un participante ya no vive en la casa, el sistema deberá impedir eliminar el gasto y cambiar su importe o sus participantes.
- **Cambio simultáneo:** si el gasto ha cambiado mientras se editaba, el sistema deberá avisar, mostrar los datos actuales y no guardar la edición anterior.

##### HU-21. Leer y revisar un ticket

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero leer un ticket con una foto y revisar sus productos para no tener que copiarlos a mano.

Criterios de aceptación:

- El sistema deberá aceptar una foto hecha con la cámara o elegida de la galería, en formato JPG, PNG, WebP o HEIC y de hasta 8 MB.
- El sistema deberá mostrar el nombre, la cantidad y el precio de cada producto leído.
- El sistema deberá permitir corregir, añadir y eliminar productos.
- El sistema deberá permitir elegir qué productos se comparten.
- El sistema deberá permitir introducir los productos a mano, sin foto.
- El sistema deberá guardar el gasto solo después de que el miembro revise los productos y lo confirme.
- El sistema no deberá conservar la foto del ticket.

Excepciones:

- **Ticket no legible:** si no se reconoce ningún producto, el sistema deberá mostrar «Ticket no legible. Introduce el gasto manualmente.».
- **Precio no reconocido:** si falta el precio de un producto, el sistema deberá dejarlo vacío y exigir que se complete antes de guardar.
- **Lectura no disponible:** si el servicio de lectura falla o no responde a tiempo, el sistema deberá avisar y ofrecer la entrada manual.
- **Límite de lecturas:** si un miembro supera las 20 lecturas en una hora, el sistema deberá rechazar las siguientes hasta que pase ese plazo.

##### HU-22. Repartir los productos de un ticket

**Prioridad:** *Must*. **Fuente:** F-01, F-11, F-13. **Estado:** implementada.

Como **miembro**, quiero repartir los productos de un ticket entre los miembros para que cada uno pague solo lo que le corresponde.

Criterios de aceptación:

- El sistema deberá permitir repartir el ticket completo a partes iguales o elegir quién comparte cada producto.
- El sistema deberá mostrar lo que corresponde a cada miembro antes de guardar.
- El sistema deberá dejar a cargo del pagador los productos que no comparta ningún miembro.
- El sistema deberá mantener la parte de cada participante a un céntimo, como máximo, de su reparto exacto.
- El sistema deberá mostrar a cada participante solo los productos en los que participa.

Excepciones:

- **Sin otro participante:** si ningún producto se asigna a un miembro distinto del pagador, el sistema deberá impedir que se guarde.
- **Límites del ticket:** si el ticket supera los 100 productos o los 10.000,00 €, el sistema deberá rechazarlo e indicar el motivo.

##### HU-23. Consultar el balance y las deudas

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04, F-07. **Estado:** implementada.

Como **miembro**, quiero ver mi balance y mis deudas para saber cuánto debo y cuánto me deben.

Criterios de aceptación:

- El sistema deberá mostrar el balance del miembro en su casa.
- El sistema deberá mostrar a quién debe dinero el miembro, quién se lo debe y el importe de cada deuda.
- El sistema deberá reducir las deudas de una casa de *n* miembros a un máximo de *n* − 1 pagos.
- El sistema deberá contar como pagado un pago pendiente de confirmar.
- El sistema deberá mostrar a cada miembro solo las deudas en las que participa.

Excepciones:

- **Sin deudas:** si el miembro no debe ni le deben dinero, el sistema deberá mostrar «No tienes deudas ni pagos por confirmar.».

##### HU-24. Consultar los movimientos

**Prioridad:** *Should*. **Fuente:** F-03, F-05, F-07, F-15. **Estado:** implementada.

Como **miembro**, quiero consultar mis movimientos para comprobar de dónde sale mi balance.

Criterios de aceptación:

- El sistema deberá mostrar los dos movimientos más recientes en la pantalla de gastos y un acceso a la lista completa.
- El sistema deberá mostrar solo los movimientos en los que el miembro participa.
- El sistema deberá agrupar los movimientos por día, del más reciente al más antiguo, en páginas de 20.
- El sistema deberá mostrar el concepto, el importe y el pagador de cada movimiento.
- El sistema deberá permitir filtrar por el mes actual, el mes anterior o un intervalo de fechas.

Excepciones:

- **Sin movimientos:** si no hay ninguno, el sistema deberá mostrar «Aún no hay movimientos.».
- **Filtro sin resultados:** si no hay movimientos en el intervalo, el sistema deberá mostrar «No hay movimientos en estas fechas.».

##### HU-25. Saldar una deuda

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero marcar una deuda como pagada para que quien cobra sepa que le he dado el dinero.

Criterios de aceptación:

- El sistema deberá registrar el pago por el importe completo de la deuda.
- El sistema deberá dejar el pago pendiente hasta que quien cobra responda.
- El sistema deberá descontar del balance el pago pendiente.
- El sistema deberá avisar del pago a quien cobra.

Excepciones:

- **Pago repetido:** si ya hay un pago pendiente para esa deuda, el sistema deberá mostrar «Ya has avisado de este pago; falta que lo confirme».
- **Balance cambiado:** si el importe de la deuda ha cambiado, el sistema deberá pedir que se revise y se confirme de nuevo.

##### HU-26. Confirmar o rechazar un pago

**Prioridad:** *Must*. **Fuente:** F-06, F-13. **Estado:** implementada.

Como **miembro**, quiero confirmar o rechazar un pago que me han marcado para que las cuentas reflejen el dinero recibido.

Criterios de aceptación:

- El sistema deberá permitir la respuesta solo a quien cobra.
- El sistema deberá dar la deuda por saldada cuando se confirma el pago.
- El sistema deberá restaurar la deuda cuando se rechaza el pago.
- El sistema deberá avisar de la respuesta a quien hizo el pago.

Excepciones:

- **Pago ya resuelto:** si el pago ya tenía respuesta, el sistema deberá mostrar «Este pago ya no está pendiente de confirmar».

#### Tareas, turnos e intercambios

##### HU-27. Crear una tarea

**Prioridad:** *Must*. **Fuente:** F-01, F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero crear una tarea de la casa para poder repartirla entre los miembros.

Criterios de aceptación:

- El sistema deberá pedir el título, la duración, la frecuencia y la categoría.
- El sistema deberá permitir una descripción y unos puntos opcionales.
- El sistema deberá aceptar títulos de hasta 100 caracteres y descripciones de hasta 500.
- El sistema deberá aceptar duraciones de 1 a 1.440 minutos.
- El sistema deberá proponer una duración de 30 minutos.
- El sistema deberá aceptar de 1 a 1.000 puntos. Si no se indican, deberá asignar 1,5 puntos por minuto de duración.
- El sistema deberá ofrecer las frecuencias «Una vez», «Diaria» y «Semanal».
- El sistema deberá ofrecer las categorías Limpieza, Mantenimiento, Compras y Otras.

Excepciones:

- **Título repetido:** si la casa ya tiene una tarea con ese título, el sistema deberá mostrar «Ya existe una tarea con este nombre en tu hogar».
- **Datos no válidos:** si un dato obligatorio falta o está fuera de sus límites, el sistema deberá indicarlo y no crear la tarea.

##### HU-28. Modificar o eliminar una tarea

**Prioridad:** *Must*. **Fuente:** F-03, F-04. **Estado:** implementada.

Como **miembro**, quiero modificar o eliminar una tarea para mantener al día lo que hay que hacer en la casa.

Criterios de aceptación:

- El sistema deberá permitir el cambio a cualquier miembro de la casa.
- El sistema deberá aplicar a los datos nuevos las reglas de HU-27.
- El sistema deberá pedir confirmación antes de eliminar la tarea.
- El sistema deberá conservar los puntos ya ganados con una tarea eliminada.

Excepciones:

- **Intercambio pendiente:** si la tarea tiene un turno en un intercambio pendiente, el sistema deberá impedir que se modifique o se elimine.
- **Turno en verificación:** si la tarea tiene un turno en verificación, el sistema deberá impedir que se elimine y que se cambien sus puntos.
- **Duración incompatible:** si con la duración nueva un turno pendiente pasa de medianoche o se solapa con otro, el sistema deberá rechazar el cambio.

##### HU-29. Asignar o quitar un turno

**Prioridad:** *Must*. **Fuente:** F-03, F-04, F-13. **Estado:** implementada.

Como **miembro**, quiero asignar una tarea a uno o varios miembros, o quitarles un turno para decidir quién la hace y cuándo.

Criterios de aceptación:

- El sistema deberá pedir los miembros, el día y la hora.
- El sistema deberá crear un turno para cada miembro elegido.
- El sistema deberá mostrar qué miembros están disponibles en ese día y esa hora.
- El sistema deberá permitir la asignación sin tener en cuenta la disponibilidad si el miembro activa «Ignorar el calendario».
- El sistema deberá avisar del turno a cada miembro asignado.
- El sistema deberá permitir que cualquier miembro quite un turno pendiente.

Excepciones:

- **Miembro no disponible:** si un miembro no está disponible y no se ignora el calendario, el sistema deberá rechazar la asignación e indicar quién es.
- **Turnos solapados:** si el miembro ya tiene otro turno a esa hora, el sistema deberá rechazar la asignación, aunque se ignore el calendario.
- **Fin después de medianoche:** si el turno termina después de medianoche, el sistema deberá rechazarlo.
- **Turno que no se puede quitar:** si el turno está completado, en verificación o en un intercambio pendiente, el sistema deberá impedir que se quite.

##### HU-30. Consultar los turnos de la casa

**Prioridad:** *Must*. **Fuente:** F-03, F-04, F-05. **Estado:** implementada.

Como **miembro**, quiero ver los turnos de la casa por día y semana para saber qué me toca y qué hacen los demás.

Criterios de aceptación:

- El sistema deberá mostrar los turnos del día elegido.
- El sistema deberá permitir cambiar de día y de semana.
- El sistema deberá separar los turnos propios de los del resto de la casa.
- El sistema deberá mostrar el responsable, la hora, los puntos y el estado de cada turno.
- El sistema deberá distinguir los turnos atrasados, los que esperan verificación y los completados.
- El sistema deberá mostrar el porcentaje de turnos de la casa completados en la semana elegida.

Excepciones:

- **Día sin turnos:** si no hay turnos, el sistema deberá mostrar «Nadie tiene tareas asignadas este día.».

##### HU-31. Repartir las tareas de la semana

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-05, F-15. **Estado:** implementada.

Como **miembro**, quiero repartir de forma automática las tareas de una semana para que la carga quede equilibrada sin discutirla.

Criterios de aceptación:

- El sistema deberá proponer un miembro, un día y una hora para cada tarea sin asignar de la semana elegida.
- El sistema deberá dar prioridad a los miembros con menos puntos acumulados.
- El sistema deberá proponer turnos entre las 8:00 y las 22:00, dentro de la disponibilidad de cada miembro.
- El sistema deberá usar las preferencias para decidir entre miembros con una carga parecida.
- El sistema deberá mostrar la propuesta con los puntos resultantes de cada miembro.
- El sistema deberá permitir cambios en la propuesta antes de aplicarla.
- El sistema deberá crear los turnos solo después de que el miembro confirme la propuesta.

Excepciones:

- **Sin tareas:** si no hay nada que repartir, el sistema deberá mostrar «No hay tareas pendientes de repartir esta semana.».
- **Sin horas libres:** si una tarea no cabe en ninguna agenda, el sistema deberá indicar cuál es, el motivo y la opción «Ignorar el calendario».
- **Semana modificada:** si otro miembro ha cambiado los turnos durante la revisión, el sistema deberá avisar y no aplicar una propuesta incompatible.
- **Semana pasada:** si la semana elegida ya ha terminado, el sistema no deberá permitir el reparto.

##### HU-32. Entregar un turno

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-13. **Estado:** implementada.

Como **miembro**, quiero marcar un turno como hecho para que otro miembro lo compruebe y yo gane los puntos.

Criterios de aceptación:

- El sistema deberá permitir la entrega solo al responsable del turno.
- El sistema deberá elegir al azar un verificador entre los demás miembros.
- El sistema deberá avisar al verificador elegido.
- El sistema deberá dejar el turno en espera hasta que el verificador responda.
- El sistema deberá dar la mitad de los puntos, redondeada hacia abajo, si el turno se entrega después de su día.

Excepciones:

- **Entrega anticipada:** si el día del turno no ha llegado, el sistema deberá mostrar «Este turno es de otro día: podrás marcarlo como hecho ese día».
- **Único miembro:** si en la casa no vive nadie más, el sistema deberá completar el turno y dar los puntos sin verificación.
- **Intercambio pendiente:** si el turno está en un intercambio pendiente, el sistema deberá impedir la entrega.

##### HU-33. Verificar un turno

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-13. **Estado:** implementada.

Como **miembro**, quiero confirmar o rechazar un turno entregado por otro miembro para que los puntos correspondan a tareas hechas.

Criterios de aceptación:

- El sistema deberá permitir la respuesta solo al verificador elegido.
- El sistema deberá completar el turno cuando se confirma.
- El sistema deberá dar los puntos al responsable del turno confirmado.
- El sistema deberá pedir un motivo de 3 a 300 caracteres cuando se rechaza.
- El sistema deberá devolver el turno rechazado a pendiente, o a atrasado si su día ya ha pasado.
- El sistema deberá avisar del resultado al responsable del turno.

Excepciones:

- **Sin respuesta:** si pasan 24 horas sin respuesta, el sistema deberá elegir a otro verificador. Si no hay otro posible, deberá mantener al mismo con un plazo nuevo.
- **Turno ya verificado:** si el turno ya tenía respuesta, el sistema deberá mostrar «Esta tarea ya ha sido verificada».
- **Responsable fuera de la casa:** si se rechaza el turno de un antiguo miembro, el sistema deberá quitar el turno.

##### HU-34. Solicitar un intercambio

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-05, F-15. **Estado:** implementada.

Como **miembro**, quiero proponer a otro miembro cambiar uno de mis turnos por uno suyo para hacer mi parte en un momento que me conviene.

Criterios de aceptación:

- El sistema deberá pedir un turno propio y un turno de otro miembro de la casa.
- El sistema deberá comprobar que cada miembro está disponible a la hora del turno que recibiría, salvo que se active «Ignorar el calendario».
- El sistema deberá avisar de la solicitud al otro miembro.
- El sistema deberá bloquear los dos turnos mientras la solicitud esté pendiente.
- El sistema deberá permitir que quien la envió la cancele mientras esté pendiente.

Excepciones:

- **Miembro no disponible:** si uno de los dos no está disponible, el sistema deberá rechazar la solicitud e indicar quién y por qué.
- **Turno no intercambiable:** si un turno está completado, en verificación o es de un día pasado, el sistema deberá rechazar la solicitud.
- **Solicitud existente:** si uno de los turnos ya está en otro intercambio pendiente, el sistema deberá rechazar la solicitud.

##### HU-35. Responder a un intercambio

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-05, F-15. **Estado:** implementada.

Como **miembro**, quiero aceptar o rechazar un intercambio que me proponen para decidir si me conviene el cambio.

Criterios de aceptación:

- El sistema deberá mostrar los dos turnos de la solicitud con su día y su hora.
- El sistema deberá permitir la respuesta solo a quien recibe la solicitud.
- El sistema deberá intercambiar los responsables de los dos turnos cuando se acepta.
- El sistema deberá mantener los responsables cuando se rechaza.
- El sistema deberá desbloquear los dos turnos después de la respuesta.
- El sistema deberá avisar de la respuesta a quien propuso el intercambio.
- El sistema deberá conservar los intercambios aceptados en un historial.

Excepciones:

- **Solicitud resuelta:** si la solicitud ya no está pendiente, el sistema deberá mostrar «Esta petición de intercambio ya se resolvió».
- **Disponibilidad cambiada:** si uno de los dos ya no está disponible, el sistema deberá rechazar la aceptación, salvo que la solicitud ignore el calendario.

##### HU-36. Consultar los puntos y el ranking

**Prioridad:** *Should*. **Fuente:** F-01, F-03. **Estado:** implementada.

Como **miembro**, quiero ver los puntos de cada miembro para comparar cuánto ha hecho cada uno.

Criterios de aceptación:

- El sistema deberá mostrar los miembros ordenados de más a menos puntos del mes elegido.
- El sistema deberá permitir consultar los meses anteriores.
- El sistema deberá asignar la misma posición a los miembros con los mismos puntos.

Excepciones:

- **Mes sin puntos:** si nadie ha ganado puntos en el mes, el sistema deberá indicarlo y explicar cómo se consiguen.

#### Disponibilidad y preferencias

##### HU-37. Indicar la disponibilidad semanal

**Prioridad:** *Should*. **Fuente:** F-01, F-05. **Estado:** implementada.

Como **miembro**, quiero indicar en qué horas puedo hacer tareas para no recibir turnos cuando estoy ocupado.

Criterios de aceptación:

- El sistema deberá permitir una o varias franjas libres para cada día de la semana.
- El sistema deberá repetir esas franjas todas las semanas.
- El sistema deberá considerar libre toda la semana hasta que el miembro indique otra cosa.

Excepciones:

- **Franja no válida:** si el fin no es posterior al inicio o la franja se solapa con otra, el sistema deberá rechazarla e indicar el motivo.
- **Sin horas libres:** si el miembro guarda la semana sin ninguna franja, el sistema deberá advertir de que no recibirá tareas y pedir confirmación.

##### HU-38. Conectar Google Calendar

**Prioridad:** *Should*. **Fuente:** F-01, F-05. **Estado:** implementada.

Como **miembro**, quiero conectar mi Google Calendar para que mis compromisos cuenten como horas ocupadas.

Criterios de aceptación:

- El sistema deberá pedir el consentimiento del miembro antes de leer su calendario.
- El sistema deberá tratar los eventos del calendario como horas no disponibles.
- El sistema no deberá crear, modificar ni eliminar eventos en el calendario.
- El sistema deberá mostrar el título de los eventos solo a su dueño. A los demás miembros deberá mostrarles «Ocupado».
- El sistema deberá permitir la desconexión del calendario en cualquier momento.

Excepciones:

- **Consentimiento denegado:** si el miembro no da permiso, el sistema deberá avisar de que no se ha conectado y mantener la disponibilidad indicada a mano.
- **Google no disponible:** si el calendario no responde, el sistema deberá usar los últimos datos guardados.

##### HU-39. Consultar la disponibilidad de la casa

**Prioridad:** *Should*. **Fuente:** F-03, F-13. **Estado:** implementada.

Como **miembro**, quiero ver las horas libres de todos los miembros para elegir cuándo asignar una tarea.

Criterios de aceptación:

- El sistema deberá mostrar la disponibilidad de la casa por semana y por día.
- El sistema deberá distinguir las horas libres, las ocupadas y las que tienen un turno.
- El sistema deberá indicar a qué miembro corresponde cada franja.

Excepciones:

- **Datos sin actualizar:** si no se puede consultar el calendario externo de un miembro, el sistema deberá avisar y mostrar los datos guardados.

##### HU-40. Indicar las preferencias de tareas

**Prioridad:** *Should*. **Fuente:** F-01, F-03. **Estado:** implementada.

Como **miembro**, quiero indicar qué tareas prefiero y cuáles prefiero evitar para que el reparto automático lo tenga en cuenta.

Criterios de aceptación:

- El sistema deberá ofrecer tres grados para cada tarea: la prefiero, me es indiferente o prefiero evitarla.
- El sistema deberá considerar indiferentes las tareas sin preferencia indicada.
- El sistema deberá aplicar las preferencias en los repartos posteriores al cambio.

Excepciones:

- **Preferencia contraria al equilibrio:** si una preferencia impide equilibrar los puntos, el sistema deberá dar prioridad al equilibrio.

#### Avisos, notas y documentos

##### HU-41. Recibir avisos de gastos y pagos

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-05. **Estado:** implementada.

Como **miembro**, quiero recibir avisos sobre los gastos y los pagos que me afectan para enterarme sin tener que revisar las cuentas.

Criterios de aceptación:

- El sistema deberá avisar al miembro cuando se añade, se modifica o se elimina un gasto en el que participa.
- El sistema deberá avisar al miembro cuando le marcan un pago y cuando le confirman o rechazan uno.
- El sistema deberá distinguir los avisos leídos de los no leídos.
- El sistema deberá permitir marcar como leídos uno o todos los avisos.
- El sistema deberá permitir filtrar los avisos por tareas o por gastos.
- El sistema deberá abrir el gasto o el pago relacionado cuando el miembro selecciona el aviso.
- El sistema deberá enviar los avisos también al móvil si el miembro lo ha autorizado.

Excepciones:

- **Sin avisos:** si no hay ninguno, el sistema deberá mostrar un mensaje que lo indique.
- **Aviso ajeno:** si un miembro intenta cambiar un aviso de otro, el sistema deberá impedirlo.

##### HU-42. Recibir avisos de tareas

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-05. **Estado:** implementada.

Como **miembro**, quiero recibir avisos sobre mis tareas para no olvidar mis turnos ni las respuestas que me piden.

Criterios de aceptación:

- El sistema deberá avisar al miembro cuando recibe un turno.
- El sistema deberá avisar al miembro 3 horas antes de su turno y cuando el turno queda atrasado.
- El sistema deberá avisar de las solicitudes de intercambio y de sus respuestas a los miembros implicados.
- El sistema deberá avisar al verificador de cada verificación pendiente, y al responsable de su resultado.
- El sistema deberá abrir la tarea o la solicitud relacionada cuando el miembro selecciona el aviso.

Excepciones:

- **Recordatorios desactivados:** si el miembro los ha desactivado, el sistema no deberá avisarle de los turnos próximos ni de los atrasados.

##### HU-43. Recibir avisos de miembros y menciones

**Prioridad:** *Could*. **Fuente:** F-13. **Estado:** implementada.

Como **miembro**, quiero recibir avisos de quién entra y sale de la casa y de quién me menciona para estar al tanto de lo que pasa en ella.

Criterios de aceptación:

- El sistema deberá avisar a los miembros cuando alguien se une a la casa o deja de pertenecer a ella.
- El sistema deberá avisar al miembro mencionado en una nota.

Excepciones:

- **Mención propia:** si un miembro se menciona a sí mismo, el sistema no deberá avisarle.

##### HU-44. Activar o desactivar los recordatorios de tareas

**Prioridad:** *Could*. **Fuente:** F-13. **Estado:** implementada.

Como **miembro**, quiero activar o desactivar los recordatorios de tareas para decidir si quiero que me los envíen.

Criterios de aceptación:

- El sistema deberá mostrar en el perfil si los recordatorios están activados.
- El sistema deberá aplicar la elección a los avisos de turno próximo y de turno atrasado.
- El sistema deberá conservar la elección en la cuenta del miembro.

Excepciones:

- **Otros avisos:** si los recordatorios están desactivados, el sistema deberá seguir enviando los demás avisos de tareas.

##### HU-45. Publicar o eliminar una nota

**Prioridad:** *Could*. **Fuente:** F-13. **Estado:** implementada.

Como **miembro**, quiero dejar una nota en la casa o eliminar una mía para comunicar algo breve a los demás miembros.

Criterios de aceptación:

- El sistema deberá aceptar notas de 1 a 280 caracteres.
- El sistema deberá permitir elegir uno de cuatro colores.
- El sistema deberá permitir añadir un icono.
- El sistema deberá permitir mencionar a otros miembros con «@» y su nombre.
- El sistema deberá mostrar a todos los miembros las 50 notas más recientes, con su autor.
- El sistema deberá permitir la eliminación de una nota solo a su autor.

Excepciones:

- **Texto no válido:** si la nota está vacía o supera los 280 caracteres, el sistema deberá indicarlo y no publicarla.

##### HU-46. Guardar un documento

**Prioridad:** *Should*. **Fuente:** F-01, F-03, F-09. **Estado:** implementada.

Como **miembro**, quiero guardar un documento de la casa para que todos los miembros lo encuentren en el mismo sitio.

Criterios de aceptación:

- El sistema deberá aceptar archivos PDF, JPG, PNG o WebP de hasta 10 MB.
- El sistema deberá aceptar también enlaces a documentos de Google.
- El sistema deberá pedir un nombre de 1 a 80 caracteres.
- El sistema deberá mostrar quién guardó el documento y cuándo.

Excepciones:

- **Archivo no admitido:** si el formato o el tamaño no son válidos, el sistema deberá indicar el motivo y no guardarlo.
- **Límite de documentos:** si la casa ya tiene 50 documentos, el sistema deberá pedir que se borre alguno antes de añadir otro.

##### HU-47. Consultar, modificar o eliminar un documento

**Prioridad:** *Should*. **Fuente:** F-03, F-09, F-13. **Estado:** implementada.

Como **miembro**, quiero abrir, modificar o eliminar los documentos de la casa para consultarlos y mantenerlos al día.

Criterios de aceptación:

- El sistema deberá permitir que todos los miembros abran, descarguen y cambien de nombre los documentos.
- El sistema deberá permitir la sustitución del archivo solo a quien guardó el documento y al administrador.
- El sistema deberá permitir la eliminación del documento solo a quien lo guardó y al administrador.
- El sistema deberá pedir confirmación antes de eliminar un documento.

Excepciones:

- **Miembro sin permiso:** si otro miembro intenta sustituirlo o eliminarlo, el sistema deberá mostrar «Solo quien lo subió o el admin puede borrarlo o cambiar el archivo».
- **Persona ajena:** si quien intenta abrirlo no pertenece a la casa, el sistema deberá denegar el acceso.

## 9. Requisitos no funcionales

El equipo no tiene una lista previa de requisitos no funcionales (F-15). Los que citan F-13 describen límites y comprobaciones que ya existen en el código fuente del proyecto. Las cifras que no salen de ninguna fuente llevan la marca [Propuesto, sin fuente] y el equipo de desarrollo las aceptó el 29 de diciembre de 2026. Ningún requisito exige una certificación.

| ID | Tipo | Requisito | Métrica | Comprobación | Fuente |
| :-- | :-- | :-- | :-- | :-- | :-- |
| RNF-01 | Seguridad | El sistema deberá permitir el acceso a los datos de una casa solo a sus miembros. | El 100 % de los intentos de una persona ajena queda rechazado o no devuelve ningún dato de la casa. | Intentar consultar y modificar los datos de una casa con la cuenta de un miembro de otra. | F-13 |
| RNF-02 | Accesibilidad | La interfaz deberá cumplir las pautas WCAG 2.1, nivel AA. | La revisión automática encuentra 0 incumplimientos en las pantallas de la versión web. | Pasar una herramienta de revisión automática por cada pantalla y completar la revisión con un lector de pantalla. | F-13, F-18 |
| RNF-03 | Seguridad | El sistema deberá guardar las contraseñas de forma que nadie pueda leerlas. | 0 contraseñas legibles entre los datos guardados. | Crear una cuenta de prueba y buscar su contraseña en los datos guardados. | F-13 |
| RNF-04 | Privacidad | El sistema deberá borrar los datos identificativos de una cuenta cuando su titular la elimina. | 0 apariciones del nombre, el correo y la foto del titular en los datos de la cuenta eliminada. | Eliminar una cuenta de prueba y revisar los datos que quedan de ella. | F-13, F-16 |
| RNF-05 | Fiabilidad | El sistema deberá repartir cada gasto sin perder ni añadir dinero. | La diferencia entre el importe del gasto y la suma de las partes es de 0 céntimos en el 100 % de los gastos. | Registrar gastos con importes que no se dividen de forma exacta y sumar las partes. | F-13 |
| RNF-06 | Fiabilidad | El sistema deberá mantener las cuentas correctas cuando dos miembros cambian el mismo gasto a la vez. | 0 cambios sobrescritos sin aviso. | Editar el mismo gasto desde dos cuentas y guardar las dos ediciones. | F-13 |
| RNF-07 | Rendimiento | El sistema deberá dejar de esperar una respuesta y mostrar un error cuando se supera el tiempo máximo. | 15 segundos en las operaciones sin archivos y 60 segundos en las que envían un archivo. | Simular un servicio que no responde y medir el tiempo hasta el error. | F-13 |
| RNF-08 | Rendimiento | El sistema deberá limitar el tiempo de lectura de un ticket antes de ofrecer la entrada manual. | 60 segundos como máximo, sin contar el envío de la foto. | Simular que el servicio de lectura no responde y medir el tiempo hasta el aviso. | F-13 |
| RNF-09 | Rendimiento | El sistema deberá mostrar los datos de las pantallas de inicio, tareas y gastos en un tiempo limitado. | 2 segundos o menos en el 95 % de las cargas, con una casa de 6 miembros y conexión 4G. | Medir 20 cargas de cada pantalla. | [Propuesto, sin fuente] |
| RNF-10 | Portabilidad | El sistema deberá funcionar en móviles Android, en iPhone y en navegadores web. | Las 16 historias *Must* se completan en las tres plataformas. | Recorrer las historias *Must* en un dispositivo de cada plataforma. | F-13; la métrica es [Propuesto, sin fuente] |
| RNF-11 | Idiomas | La interfaz deberá estar traducida a los seis idiomas de HU-09. | El 100 % de los textos de la interfaz tiene traducción en cada idioma. | Comparar la lista de textos de cada idioma con la del castellano. | F-03, F-13 |
| RNF-12 | Usabilidad | Una persona que no conoce el sistema deberá poder registrar un gasto sin ayuda. | 4 de cada 5 personas lo consiguen en 2 minutos o menos. | Prueba con 5 personas ajenas al equipo de desarrollo. | [Propuesto, sin fuente] |
| RNF-13 | Disponibilidad | El sistema deberá estar disponible durante el periodo de evaluación del proyecto. | El 95 % de las comprobaciones obtiene respuesta. | Consultar el sistema cada 15 minutos durante una semana. | [Propuesto, sin fuente] |

## 10. Prototipos de interfaz

Se incluyen solo las pantallas clave, con capturas de la aplicación (F-14). Las cajas grises ocultan datos personales. La interfaz llama «JOM» a la casa y «Notificaciones» a los avisos.

**P-01. Registro.** Cubre el registro con la opción de crear una casa o unirse a una (HU-01, HU-11 y HU-12).

![Prototipo: registro](capturas/02-acceso-registro-crear-casa.png)

**P-02. Inicio.** Cubre los avisos más recientes y su marcado como leídos (HU-41 y HU-42). La captura está recortada.

![Prototipo: inicio](prototipos/07-inicio-recortada.png)

**P-03. Tareas del día.** Cubre la consulta de los turnos por día, la entrega de un turno y el acceso a los intercambios (HU-30, HU-32 y HU-34).

![Prototipo: tareas del día](capturas/11-tareas-detalle-tarea.png)

**P-04. Reparto de la semana.** Cubre la propuesta del reparto automático, que se puede editar antes de aplicarla (HU-31).

![Prototipo: reparto de la semana](capturas/15-tareas-reparto-semanal.png)

**P-05. Solicitud de intercambio.** Cubre la elección del turno de otro miembro y el motivo por el que algunos no se pueden elegir (HU-34).

![Prototipo: solicitud de intercambio](capturas/16-tareas-solicitar-cambio.png)

**P-06. Gastos.** Cubre el balance, los últimos movimientos y el acceso a los pagos (HU-23, HU-24 y HU-25).

![Prototipo: gastos](capturas/23-gastos-resumen.png)

**P-07. Nuevo gasto.** Cubre el registro de un gasto y la elección de sus participantes (HU-19).

![Prototipo: nuevo gasto](capturas/24-gastos-nuevo-gasto.png)

**P-08. Productos de un ticket.** Cubre la revisión de los productos leídos (HU-21).

![Prototipo: productos de un ticket](capturas/29-gastos-escaner-productos.png)

**P-09. Reparto por producto.** Cubre la elección de los miembros que comparten cada producto (HU-22).

![Prototipo: reparto por producto](capturas/31-gastos-escaner-reparto-por-producto.png)

**P-10. Documentos.** Cubre la lista de documentos de la casa (HU-46 y HU-47).

![Prototipo: documentos](capturas/36-perfil-documentos.png)

## 11. Supuestos y exclusiones

### 11.1 Supuestos

- Cada miembro dispone de un móvil o un navegador con conexión a Internet (F-13).
- Cada persona tiene una dirección de correo propia y acceso a ella (F-13).
- Los miembros registran gastos reales y hacen los pagos por su cuenta, fuera del sistema (F-13).
- Todos los importes están en euros (F-13).
- Las fechas y las horas corresponden a la hora peninsular española (F-13).
- Quien se registra tiene 14 años o más. La política de privacidad lo exige, pero el sistema no lo comprueba (F-13, F-17).
- Los servicios externos del diagrama de contexto siguen disponibles durante el proyecto [Propuesto, sin fuente].

### 11.2 Restricciones

- El proyecto dispone de 216 horas (F-04).
- El tratamiento de datos personales debe cumplir el RGPD y la LOPDGDD (F-16, F-17).

### 11.3 Exclusiones

Estas funciones corresponden al nivel *Won't* de MoSCoW: quedan fuera de esta versión. Incluir cualquiera de ellas exige revisar antes el límite de horas.

**Funciones del backlog que no se desarrollan**

- Inventario de la casa (F-03, F-15).
- Lista de la compra (F-01, F-15).
- Elección del tema visual (F-03, F-15).
- Aceptación o rechazo de un turno recién asignado (F-01, F-15).

**Límites decididos por el equipo de desarrollo**

- Pertenencia a más de una casa a la vez (F-15).
- Consulta de los gastos de la casa en los que no se participa (F-15).
- Cesión de un turno sin recibir otro a cambio (F-15).
- Tareas quincenales y mensuales (F-15).

**Límites de la versión actual**

- Movimiento de dinero desde el sistema (F-13).
- Pago de una parte de una deuda (F-13).
- Uso sin conexión a Internet (F-13).
- Otras monedas (F-13).

**Ideas descartadas**

- Atajos y widgets del móvil para registrar gastos (F-02, F-15).
- Canje de los puntos por recompensas (F-02, F-15).
- Panel de visitas y reserva de zonas comunes (F-02, F-15).
- Inventario que predice cuándo se acaba un producto (F-02, F-15).
