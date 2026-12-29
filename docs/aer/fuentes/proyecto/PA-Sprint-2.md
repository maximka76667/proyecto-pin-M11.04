ASIGNAR TAREAS IA.

PA 1: Reparto automático exitoso (Flujo Ideal)

CONDICIONES

Existe una "Casa" con al menos dos usuarios activos.

Hay múltiples tareas del hogar creadas y pendientes de asignar.

Los usuarios tienen sus calendarios sincronizados (o disponibilidad manual configurada) con horas libres suficientes durante la semana.

PASOS

El usuario navega a la sección de "Tareas" en la aplicación.

Pulsa el botón "Reparto Automático" (o el icono de IA correspondiente).

Confirma la acción en el modal informativo ("¿Deseas que la IA distribuya las tareas de esta semana?").

El sistema (NestJS) recolecta la lista de tareas, los datos de disponibilidad de los usuarios y su historial de carga, y los procesa mediante el algoritmo de IA.

RESULTADO

Las tareas son distribuidas equitativamente basándose en la dificultad y los huecos libres de cada usuario.

El sistema crea los registros de asignación en la base de datos de forma exitosa.

La aplicación muestra un mensaje de éxito en pantalla (ej. "¡Tareas repartidas con éxito!").

La vista se actualiza automáticamente mostrando el calendario o la lista con las caras/nombres de los encargados en cada tarea.

OBSERVACIONES

El algoritmo en el backend debe cruzar la puntuación de dificultad de las tareas con el tiempo libre. Prisma se encarga de realizar la transacción masiva (bulk insert) en la tabla de asignaciones para asegurar la integridad de los datos.

PA 2: Intento de reparto sin tareas pendientes

CONDICIONES

Existen usuarios en la casa, pero no hay ninguna tarea creada en el sistema o todas las tareas existentes ya están asignadas para ese periodo.

PASOS

El usuario navega a la sección de "Tareas".

Pulsa el botón "Reparto Automático".

RESULTADO

El sistema detecta inmediatamente que el array de tareas a repartir está vacío.

La aplicación muestra una alerta o mensaje informativo en pantalla: "No hay tareas pendientes para repartir. Crea nuevas tareas primero."

No se realiza ninguna llamada innecesaria al algoritmo de IA.

OBSERVACIONES

Esta validación debe hacerse en la primera capa del controlador de NestJS (o incluso preventiva en React Native deshabilitando el botón) para ahorrar recursos de procesamiento de IA.

PA 3: Intento de reparto con agendas llenas (Falta de disponibilidad)

CONDICIONES

Hay tareas pendientes, pero al cruzar los datos de Google Calendar / disponibilidad manual, el algoritmo detecta que ningún usuario tiene tiempo libre suficiente para cubrir la duración estimada de las tareas.

PASOS

El usuario solicita el "Reparto Automático".

El sistema analiza los horarios y detecta el conflicto de disponibilidad.

RESULTADO

La aplicación muestra un cuadro de diálogo advirtiendo del conflicto: "No hay suficientes horas libres en los calendarios para todas las tareas."

El sistema ofrece dos opciones al usuario en la interfaz: "Forzar reparto (ignorar calendario)" o "Cancelar".

OBSERVACIONES

La IA de NestJS debe estar preparada para devolver un código de estado específico o un flag (ej. hasAvailabilityConflict: true) si no puede resolver el puzzle de horarios matemáticamente, delegando la decisión final al usuario humano a través de React Native.

---------------------------------------------------------------------

1010 - Confirmar/Swap de Tareas

PA 2: Solicitud de intercambio (swap) a un compañero válido

CONDICIONES

El usuario tiene una tarea asignada.

Existe al menos otro compañero dado de alta en la misma "Casa".

PASOS

El usuario selecciona una de sus tareas asignadas y pulsa la opción "Solicitar cambio" o "Swap".

La aplicación despliega una lista de los miembros de su Casa.

El usuario selecciona a un compañero y confirma la solicitud.

El backend de NestJS valida que el compañero seleccionado pertenece al mismo grupo (Casa).

RESULTADO

Se crea una solicitud de intercambio en la base de datos (o la tarea pasa a estado "swap_pending").

La aplicación de React Native muestra el mensaje "Solicitud de cambio enviada".

La vista de la tarea del usuario emisor se actualiza mostrando que hay un cambio pendiente.

(Opcional) El compañero receptor recibe una notificación push.

OBSERVACIONES

Prisma debe validar en la consulta que el houseId del usuario destino es igual al del usuario origen antes de crear la petición de swap, evitando que se envíen tareas a usuarios de otros pisos.

PA 3: Aceptación de la solicitud de intercambio por el compañero receptor

CONDICIONES

El "Usuario B" (receptor) tiene una petición de intercambio de tarea pendiente creada por el "Usuario A".

PASOS

El "Usuario B" entra a su sección de Tareas (o notificaciones) y visualiza la petición de swap.

Pulsa el botón "Aceptar cambio".

NestJS procesa la orden y ejecuta la actualización en la base de datos.

RESULTADO

El registro de asignación en PostgreSQL cambia su dueño (el userId pasa del Usuario A al Usuario B).

El estado de la solicitud de swap se marca como "completada".

La aplicación del Usuario B muestra "Tarea aceptada" y esta aparece ahora en su lista de quehaceres.

La aplicación del Usuario A se actualiza en tiempo real o en el próximo refresco, desapareciendo la tarea de su lista.

OBSERVACIONES

El servicio de NestJS debe realizar esta acción dentro de una transacción de Prisma (\$transaction) para asegurar que el cambio de propietario y la resolución de la notificación ocurren simultáneamente sin inconsistencias de datos.

PA 4: Rechazo de la solicitud de intercambio por el compañero receptor

CONDICIONES

El "Usuario B" (receptor) tiene una petición de intercambio pendiente del "Usuario A".

PASOS

El "Usuario B" visualiza la petición de swap.

Pulsa el botón "Rechazar cambio".

El sistema procesa la respuesta.

RESULTADO

La tarea se mantiene asignada al "Usuario A" original en la base de datos.

La solicitud de swap se marca como "rechazada" o se elimina.

La interfaz del Usuario B limpia la notificación.

El Usuario A recupera la tarea en estado normal (y opcionalmente recibe un aviso de que su compañero no pudo aceptar el cambio).

OBSERVACIONES

La lógica de negocio dictamina que una tarea siempre debe tener un responsable. Al rechazar el swap, el sistema garantiza que la tarea no quede "huérfana".

PA 5: Validación de seguridad - Intento de manipular tarea ajena (Caso de Error)

CONDICIONES

Un usuario malintencionado o un error de sincronización en la app hace que el "Usuario A" intente confirmar o pedir un swap de una tarea que está asignada al "Usuario C".

PASOS

El "Usuario A" lanza una petición a la API REST (desde la app o externamente) para modificar el estado de la tarea del "Usuario C".

RESULTADO

El backend de NestJS bloquea la acción inmediatamente al validar los permisos.

Se devuelve un error HTTP 403 (Forbidden) o 401 (Unauthorized).

La base de datos no sufre ninguna modificación.

La aplicación móvil muestra un mensaje de error: "No tienes permisos para modificar esta tarea".

OBSERVACIONES

Esto certifica el criterio de validación solicitado: ningún usuario puede confirmar ni ceder tareas que no le correspondan.

---------------------------------------------------------------------

1011 - Vista de Gastos

Esta UT es para permitir a los usuarios visualizar el historial de gastos personales y del conjunto del hogar. Aquí se implementará la vista en dos etapas: una fase inicial rápida para estructurar los datos y comprobar que la lógica funciona, y una segunda fase (donde se invertirá la mayor parte del tiempo de desarrollo) destinada a maquetar e integrar el diseño definitivo (GUI) proporcionado por la colaboración con Bellas Artes.

Criterios de Validación y Aceptación:

Validación: El sistema debe comprobar que los gastos mostrados pertenecen al hogar actual y se filtran correctamente entre personales y grupales. En la segunda fase, se validará que la implementación del nuevo diseño gráfico no rompa la obtención ni la estructura de estos datos.

Aceptación: Al acceder a la sección, el sistema debe cargar los gastos correctamente. La UT se considerará completamente terminada cuando, tras la mayor inversión de tiempo aplicando el diseño de Bellas Artes, la pantalla sea visualmente idéntica al prototipo entregado y los datos interactúen perfectamente con la nueva interfaz.

---------------------------------------------------------------------

PA 1: Carga y filtrado de gastos del hogar (Lógica y Fase 1)

CONDICIONES

El usuario pertenece a una "Casa" en la que existen gastos registrados (tanto creados por él como por otros compañeros).

PASOS

El usuario navega a la sección de "Historial de Gastos".

Selecciona la vista o pestaña de "Gastos del Piso" (Grupales).

El frontend hace la petición al endpoint de gastos del backend (NestJS).

RESULTADO

La aplicación muestra una lista estructurada con todos los gastos asociados a esa Casa.

No se muestra ningún gasto perteneciente a otras casas del sistema.

OBSERVACIONES

Prisma debe ejecutar una consulta filtrando estrictamente por el houseId del usuario que hace la petición. Esta prueba asegura que la base de la Fase 1 funciona correctamente antes de aplicar el diseño complejo.

PA 2: Filtrado de gastos personales vs grupales

CONDICIONES

Existen múltiples gastos en la Casa. En algunos, el usuario actual es el pagador o está involucrado en la deuda; en otros, no tiene ninguna participación económica.

PASOS

El usuario está en la sección de "Historial de Gastos".

Alterna entre la vista de "Gastos del Piso" y la vista de "Mis Gastos".

RESULTADO

Al seleccionar "Mis Gastos", la lista se actualiza inmediatamente mostrando únicamente los tickets o recibos donde el usuario ha pagado o tiene una deuda pendiente.

Al volver a "Gastos del Piso", reaparecen todos los gastos del grupo.

OBSERVACIONES

En NestJS, el servicio debe ser capaz de recibir un parámetro de filtro (ej. ?type=personal) y añadir la condición en Prisma para buscar donde el userId coincida en la relación de pagadores o deudores.

PA 4: Validación de seguridad perimetral de los gastos (Caso de Error)

CONDICIONES

El usuario está autenticado en la aplicación.

PASOS

Mediante una petición manipulada a la API (o por un fallo imprevisto de estado en React Native), se intenta solicitar el historial de gastos enviando el ID de una "Casa" a la que el usuario no pertenece.

El sistema (NestJS) recibe la petición.

RESULTADO

El servidor bloquea la consulta antes de buscar los gastos.

Se devuelve un error HTTP 403 (Forbidden) o similar.

La aplicación no muestra ningún dato y maneja el error mostrando un mensaje genérico ("No se pudieron cargar los gastos" o "Acceso denegado").

OBSERVACIONES

Esto garantiza el criterio de validación de que los gastos mostrados solo pueden pertenecer al hogar actual, protegiendo la privacidad financiera de los distintos pisos gestionados en la base de datos PostgreSQL.

-----------------------------------------------------------------------------------------

1012 - Vista tareas propias

CONDICIONES

El usuario pertenece a una "Casa" y el sistema de reparto (o una asignación manual) le ha otorgado una o más tareas pendientes. Existen también tareas asignadas a otros compañeros en el mismo piso.

PASOS

El usuario navega a la sección de "Mis Tareas" en la aplicación.

El frontend de React Native solicita el listado de tareas al endpoint correspondiente de NestJS.

El sistema procesa la petición utilizando el token de sesión del usuario.

RESULTADO

La aplicación muestra una lista estructurada únicamente con las tareas asignadas a ese usuario en concreto.

No aparece ninguna tarea asignada a otros compañeros del piso, ni tareas pertenecientes a otras "Casas".

OBSERVACIONES

A nivel de backend, el servicio de NestJS debe utilizar Prisma para filtrar estrictamente con una consulta que exija coincidencias tanto en el userId (el usuario actual) como en el houseId (el hogar activo), garantizando el aislamiento de los datos.

PA 2: Estado vacío (Sin tareas asignadas)

CONDICIONES

El usuario pertenece a una "Casa", pero actualmente ha completado todas sus tareas o el sistema de IA aún no le ha asignado ninguna para la semana en curso.

PASOS

El usuario accede a la vista de "Mis Tareas".

Se realiza la consulta al backend.

RESULTADO

El servidor devuelve un listado vacío (array sin elementos).

La aplicación no muestra errores técnicos, sino que renderiza un "Empty State" (estado vacío) amigable.

Aparece un mensaje indicando que no hay carga de trabajo, por ejemplo: "¡Estás al día! No tienes tareas pendientes".

OBSERVACIONES

Esta prueba es muy importante para la Fase 2, ya que el equipo de Bellas Artes seguramente haya diseñado una pantalla específica e ilustrada para cuando el usuario no tiene tareas, y la lógica de React Native debe ser capaz de renderizarla correctamente al recibir un array vacío.

PA 4: Validación de seguridad y prevención de fuga de datos (Caso de Error)

CONDICIONES

El usuario está autenticado en la aplicación.

PASOS

Mediante una vulnerabilidad, un fallo en el estado de la app o una petición HTTP manipulada a la API REST, se intenta acceder al listado de tareas enviando el ID de otro usuario o de un hogar al que no se pertenece.

El sistema (NestJS) recibe y evalúa la petición.

RESULTADO

El servidor detecta la discrepancia entre el token de sesión y los datos solicitados.

Se bloquea la operación devolviendo un código de error HTTP 403 (Forbidden).

La aplicación móvil gestiona el error mostrando un mensaje de seguridad o redirigiendo al usuario a la pantalla principal, sin revelar ninguna tarea ajena.

OBSERVACIONES

Esta prueba certifica el criterio de validación de seguridad. Protege la privacidad de la organización de cada piso, asegurando que nadie pueda espiar qué tareas hacen estudiantes de otros pisos o compañeros si el diseño del sistema restringe esa vista.

------------------------------------------------------------

Vista tablón de tareas

PA 1: Carga del tablón general y asignaciones (Lógica y Fase 1)

CONDICIONES

El usuario pertenece a una "Casa" en la que existen múltiples tareas registradas.

Estas tareas están asignadas a diferentes miembros del hogar y se encuentran en distintos estados (ej. pendientes, confirmadas, completadas).

PASOS

El usuario navega a la sección de "Tablón de Tareas" (o vista grupal) en la aplicación.

El frontend de React Native hace una petición GET al endpoint de tareas grupales en NestJS.

El backend procesa la petición y recupera el listado completo de la casa.

RESULTADO

La aplicación muestra una lista o cuadrícula con todas las tareas del piso.

Cada tarea indica claramente a qué estudiante está asignada (nombre, avatar o identificador) y su estado actual.

OBSERVACIONES

Para que esta prueba pase, la consulta de Prisma en el backend debe incluir las relaciones correspondientes (por ejemplo, usando include: { assignedUser: true }) filtrando siempre por el houseId.

PA 2: Aislamiento estricto de los datos del hogar

CONDICIONES

Existen varias "Casas" creadas en la base de datos PostgreSQL con sus respectivas tareas.

El usuario está autenticado en la Casa A.

PASOS

El usuario accede a la vista del Tablón de Tareas.

Se cargan los datos desde la API.

RESULTADO

El tablón muestra únicamente las tareas pertenecientes a la Casa A.

No existe ninguna fuga de información: es imposible visualizar tareas, nombres de estudiantes o estados de limpieza que pertenezcan a la Casa B u otros pisos.

OBSERVACIONES

Esta es una prueba de validación de seguridad fundamental. El controlador en NestJS debe ignorar cualquier parámetro de "casa" que envíe el cliente y extraer el houseId directamente del token de sesión verificado (JWT) para evitar manipulaciones.

PA 3: Tablón vacío (Sin tareas creadas en el hogar)

CONDICIONES

Los estudiantes acaban de crear la "Casa" en la app o han eliminado todas las tareas históricas, por lo que el contador de tareas globales es cero.

PASOS

El usuario entra a la sección del Tablón de Tareas.

El backend devuelve un array vacío.

RESULTADO

La aplicación no sufre ningún cuelgue ni muestra pantallas en blanco.

Se renderiza un diseño de "Estado Vacío" (Empty State) invitando a la acción (ej. "Aún no hay tareas en este piso. ¡Cread la primera para que la IA la reparta!").

OBSERVACIONES

En la Fase 2, esta pantalla deberá estar apoyada por una ilustración o diseño específico de Bellas Artes para evitar la sensación de "error" cuando no hay datos.

-------------------------------------------------------------------

1014 - Register/login

PA 1: Registro de un nuevo usuario exitoso (Flujo Ideal)

CONDICIONES

El usuario ha descargado la aplicación y no tiene una cuenta previa.

El correo electrónico introducido no existe en la base de datos.

PASOS

El usuario abre la app y navega a la pantalla de "Registro".

Rellena los campos obligatorios (nombre, email, contraseña).

Pulsa el botón "Crear cuenta".

El backend (NestJS) recibe la petición, encripta la contraseña y guarda el registro mediante Prisma.

RESULTADO

El usuario se crea exitosamente en la base de datos PostgreSQL.

La aplicación muestra un mensaje de éxito ("¡Cuenta creada correctamente!").

El usuario es redirigido a la pantalla de Inicio de Sesión (o entra automáticamente a la app si el flujo emite un token directo).

OBSERVACIONES

La contraseña nunca debe guardarse en texto plano. En el servicio de NestJS se debe utilizar una librería como bcrypt para hashear la contraseña antes de mandarla a Prisma.

PA 2: Intento de registro con un email ya existente (Caso de Error)

CONDICIONES

El usuario intenta registrarse utilizando una dirección de correo electrónico que ya pertenece a otro estudiante en el sistema.

PASOS

El usuario introduce sus datos en la pantalla de Registro usando el email duplicado.

Pulsa "Crear cuenta".

NestJS intenta hacer el registro y Prisma detecta la colisión.

RESULTADO

El servidor rechaza la petición (código HTTP 409 Conflict).

No se crea ningún usuario nuevo en la base de datos.

La aplicación de React Native captura el error y muestra un mensaje en pantalla: "Este correo electrónico ya está en uso".

OBSERVACIONES

El esquema de Prisma debe tener el atributo @unique en el campo email del modelo User para que la base de datos actúe como última barrera de defensa.

PA 3: Inicio de sesión exitoso y gestión del Token JWT

CONDICIONES

El usuario está registrado previamente.

Introduce el correo electrónico y la contraseña correctos.

PASOS

El usuario accede a la pantalla de "Login".

Introduce sus credenciales y pulsa "Iniciar Sesión".

NestJS busca el usuario por email, compara la contraseña encriptada y, al ser válida, genera un Token de acceso (JWT - JSON Web Token).

El backend envía el Token a la aplicación móvil.

RESULTADO

La aplicación (React Native/Expo) recibe el Token y lo almacena de forma segura (por ejemplo, usando expo-secure-store o AsyncStorage).

El usuario es autenticado y redirigido a la pantalla principal (Home/Dashboard de su Casa).

OBSERVACIONES

A partir de este momento, todas las peticiones posteriores que haga la app hacia NestJS (ver tareas, gastos, etc.) deberán incluir este JWT en las cabeceras (Headers) bajo el formato Authorization: Bearer \<token\> para pasar por los Guards de seguridad del backend.

PA 4: Intento de inicio de sesión con credenciales inválidas (Caso de Error)

CONDICIONES

El usuario intenta iniciar sesión pero se equivoca en la contraseña, o introduce un correo que no existe en el sistema.

PASOS

El usuario introduce un email válido y una contraseña incorrecta en la pantalla de Login.

Pulsa "Iniciar Sesión".

NestJS detecta que la comparación de hashes (bcrypt.compare) falla.

RESULTADO

El servidor deniega el acceso devolviendo un error HTTP 401 (Unauthorized).

No se genera ni devuelve ningún Token.

La aplicación muestra un mensaje genérico: "Correo o contraseña incorrectos".

OBSERVACIONES

Por motivos de seguridad, el mensaje de error nunca debe especificar si lo que falló fue el email o la contraseña, para evitar ataques de enumeración de usuarios.

PA 5: Validación de campos obligatorios y formato (Frontend y Backend)

CONDICIONES

El usuario intenta registrarse o iniciar sesión dejando campos vacíos o introduciendo un formato de email inválido (ej. "estudiante@.com").

PASOS

El usuario deja el campo de contraseña vacío o escribe un correo sin "@".

Intenta pulsar el botón de acción (Registro o Login).

RESULTADO

En React Native, el formulario muestra un error visual inmediato debajo del campo afectado (ej. "El correo no es válido" o "La contraseña es obligatoria") y bloquea la petición a la API.Incluso si se lograse enviar la petición (bypass del frontend), NestJS rechaza los datos mediante sus validadores (DTOs) devolviendo un error HTTP 400 (Bad Request).

OBSERVACIONES

Se recomienda el uso de librerías como class-validator en NestJS para los Data Transfer Objects (DTOs) y algo como React Hook Form + Yup/Zod en Expo para validar antes de consumir recursos de red.

-------------------------

1015 - Implementar cambio de contraseña/logout

PA 1: Cambio de contraseña exitoso (Flujo Ideal)

CONDICIONES

El usuario tiene una sesión activa en la aplicación.

Conoce su contraseña actual.

PASOS

El usuario navega al apartado de "Perfil" o "Ajustes" y selecciona la opción "Cambiar Contraseña".

Rellena el formulario introduciendo su contraseña actual, la nueva contraseña y repitiendo esta última en el campo de confirmación.

Pulsa el botón "Actualizar contraseña".

El backend (NestJS) verifica mediante el Token (JWT) qué usuario hace la petición, compara la contraseña actual con el hash guardado y, al coincidir, encripta la nueva.

RESULTADO

La nueva contraseña se encripta y se actualiza correctamente en la base de datos PostgreSQL utilizando Prisma.

La aplicación de React Native muestra un mensaje de éxito (ej. "Contraseña actualizada correctamente").

(Opcional pero recomendado) La sesión actual se mantiene activa.

OBSERVACIONES

En NestJS, la verificación de la contraseña actual debe hacerse utilizando bcrypt.compare. La nueva contraseña jamás debe sobrescribirse en texto plano, debe ser procesada previamente con un nuevo hash (ej. bcrypt.hash).

PA 2: Intento de cambio con la contraseña actual incorrecta (Caso de Error)

CONDICIONES

El usuario tiene la sesión iniciada pero introduce mal su contraseña actual al intentar cambiarla (por olvido o porque es una tercera persona con el móvil desbloqueado).

PASOS

El usuario introduce una contraseña actual errónea.

Rellena los campos de la nueva contraseña y pulsa "Actualizar".

NestJS recibe la petición y ejecuta la comprobación de hashes.

RESULTADO

El servidor detecta que la contraseña actual proporcionada no coincide con la base de datos y bloquea la operación.

Devuelve un error HTTP 401 (Unauthorized) o 400 (Bad Request).

La base de datos no sufre ninguna modificación.

La aplicación muestra un mensaje de error: "La contraseña actual es incorrecta".

OBSERVACIONES

Esta es una medida de seguridad vital para evitar que alguien que haya cogido el teléfono desbloqueado del usuario pueda secuestrar la cuenta cambiando la clave.

PA 3: Desajuste en la confirmación de la nueva contraseña (Validación)

CONDICIONES

El usuario intenta cambiar su contraseña, pero se equivoca al teclear y la nueva contraseña no coincide con el campo de repetición.

PASOS

El usuario rellena la contraseña actual (correctamente).

Escribe una nueva contraseña (ej. "NuevaClave123").

En el campo de confirmación escribe algo distinto (ej. "NuevaClave124").

Intenta pulsar "Actualizar".

RESULTADO

La aplicación móvil (React Native) detecta la discrepancia inmediatamente y muestra un texto de advertencia debajo de los campos: "Las contraseñas nuevas no coinciden".

No se realiza ninguna petición al backend de NestJS.

OBSERVACIONES

Esta validación debe hacerse estrictamente en el Frontend (React Native) para mejorar la experiencia de usuario y ahorrar peticiones innecesarias a la API. También debe estar respaldada por un DTO (Data Transfer Object) en NestJS por si se vulnera la validación del cliente.

PA 4: Cierre de sesión (Logout) exitoso

CONDICIONES

El usuario tiene una sesión activa en el dispositivo (existe un Token JWT guardado localmente).

PASOS

El usuario navega al menú de Perfil/Ajustes y pulsa el botón "Cerrar Sesión" (Logout).

Se muestra un cuadro de diálogo de confirmación ("¿Estás seguro de que quieres cerrar sesión?").

El usuario confirma.

La aplicación ejecuta la lógica de borrado local y (opcionalmente) notifica al backend.

RESULTADO

El Token JWT (y cualquier dato sensible del usuario) se elimina definitivamente del almacenamiento seguro del dispositivo (ej. SecureStore de Expo o AsyncStorage).

El usuario es redirigido automáticamente a la pantalla de Inicio de Sesión (Login).

Si intenta navegar hacia atrás, el sistema no le permite volver a ver las pantallas protegidas (Tareas, Gastos, etc.).

OBSERVACIONES

En una arquitectura puramente "Stateless" con JWT, el logout es principalmente una acción del Frontend (destruir el token). Si en el backend de NestJS habéis implementado un sistema de "Refresh Tokens" o una lista negra (Blacklist) de tokens revocados, la app deberá llamar primero a un endpoint /logout para invalidarlo en la base de datos antes de limpiar el móvil.

PA 5: Intento de cierre de sesión con sesión expirada o inexistente

CONDICIONES

El usuario lleva mucho tiempo sin usar la app y su Token JWT ha caducado, o bien el token se borró accidentalmente.

PASOS

El usuario, desde la app que quedó abierta en segundo plano, pulsa "Cerrar Sesión" o intenta realizar cualquier acción protegida (que desencadena un error 401).

La app gestiona la orden de cerrar sesión.

RESULTADO

La aplicación limpia cualquier rastro residual de la memoria y redirige al usuario a la pantalla de Login sin mostrar errores técnicos ni colgarse.

OBSERVACIONES

Cubre el criterio de validar que haya una sesión activa. Si la sesión ya expiró, el sistema debe comportarse de forma elegante ("Graceful degradation"), asumiendo que el objetivo del usuario (estar desconectado) ya se ha cumplido y llevándolo al Login.

---------------------------------------------------------------

1016 - Perfil

Aquí tienes las Pruebas de Aceptación (PA) para la Unidad de Trabajo (UT) del Perfil de Usuario. He abarcado tanto la correcta visualización de los datos como los distintos escenarios al editarlos, incluyendo la validación de campos y posibles conflictos en la base de datos.

PA 1: Visualización del perfil de usuario (Carga inicial)

CONDICIONES

El usuario está autenticado y tiene datos guardados en su cuenta (nombre, correo electrónico y, opcionalmente, foto de perfil).

PASOS

El usuario navega a la sección de "Perfil" en la aplicación móvil.

React Native realiza una petición GET al backend (NestJS).

El servidor extrae la identidad del usuario a través del token JWT y consulta Prisma.

RESULTADO

La pantalla se carga mostrando correctamente la información actual del estudiante (su nombre, email y su avatar/foto si tiene una configurada).

No se muestra información sensible (como el hash de la contraseña).

OBSERVACIONES

El endpoint de NestJS (GET /users/me o similar) debe depender exclusivamente del token de sesión para saber qué datos devolver, nunca de un ID pasado por la URL (para evitar que un usuario pueda ver el perfil de otro estudiante modificando dicho ID).

PA 2: Actualización de datos del perfil exitosa (Flujo Ideal)

CONDICIONES

El usuario se encuentra en la pantalla de su Perfil.

PASOS

El usuario pulsa el botón "Editar Perfil".

Modifica su nombre o selecciona una nueva foto de perfil de la galería de su dispositivo.

Pulsa el botón "Guardar cambios".

React Native envía una petición PATCH o PUT con los nuevos datos a NestJS.

El servidor procesa la actualización y Prisma guarda los cambios en PostgreSQL.

RESULTADO

La base de datos actualiza el registro del usuario.

La aplicación muestra un mensaje de éxito: "Perfil actualizado correctamente".

La pantalla de perfil se recarga reflejando instantáneamente el nuevo nombre o la nueva fotografía.

OBSERVACIONES

Para la foto de perfil, si se implementa, lo ideal es que la app la suba primero al Storage de Supabase y luego envíe la URL generada a NestJS, o bien que NestJS reciba el archivo (multipart/form-data) y se encargue de subirlo.

PA 3: Validación de campos obligatorios y formato (Caso de Error)

CONDICIONES

El usuario está en el modo de edición de su perfil.

PASOS

El usuario borra por completo su nombre (dejando el campo vacío) o introduce un formato de correo inválido (ej. "estudiante@piso").

Pulsa "Guardar cambios".

RESULTADO

La aplicación móvil (React Native) intercepta el error visualmente, remarcando los campos en rojo y mostrando mensajes como "El nombre no puede estar vacío" o "Introduce un correo válido".

La petición al backend se bloquea para ahorrar recursos.

(Backup) Si la petición llega a salir, los validadores DTO de NestJS rechazan el payload y devuelven un error HTTP 400 (Bad Request).

OBSERVACIONES

Cubre directamente el criterio de validación exigido en la UT. El uso de validaciones de cliente (Frontend) mejora enormemente la experiencia de usuario, haciendo que el feedback sea inmediato.

PA 4: Intento de cambiar el correo a uno ya en uso (Conflicto en Base de Datos)

CONDICIONES

El usuario intenta actualizar su dirección de correo electrónico.

El nuevo correo que introduce pertenece a otro estudiante que ya está registrado en la aplicación.

PASOS

El usuario edita su perfil e introduce el correo duplicado.

Pulsa "Guardar cambios".

La petición llega a NestJS y Prisma intenta realizar el UPDATE en PostgreSQL.

RESULTADO

La base de datos rechaza la operación por violar la restricción de unicidad (@unique en el campo email).

NestJS captura la excepción de Prisma y devuelve un error HTTP 409 (Conflict).

La aplicación móvil muestra un mensaje de error claro: "Ese correo electrónico ya está asociado a otra cuenta".

Los datos originales del usuario se mantienen intactos.

OBSERVACIONES

Este es un escenario extremo crucial. Evita que dos usuarios colisionen en el sistema, lo cual provocaría errores fatales en futuros inicios de sesión o envío de notificaciones.

-------------------------------------------------------------------------------------------------------------------

1017 - Cambio Apartamento

-------------------------------------------------------------------------------------

PA 1: Visualización de la lista de pisos disponibles

CONDICIONES

El usuario está autenticado y pertenece a dos o más "Casas" (ej. "Piso Estudiantes Valencia" y "Casa Verano").

PASOS

El usuario accede a la sección de su Perfil en la aplicación.

Navega al apartado de "Mis Pisos" o "Cambiar de Casa".

El frontend de React Native solicita al backend la lista de casas asociadas al usuario.

RESULTADO

La aplicación muestra una lista clara con todas las casas a las que pertenece el estudiante.

La casa que el usuario está visualizando en ese momento aparece marcada visualmente como "Activa" o "Seleccionada".

OBSERVACIONES

En NestJS, la consulta mediante Prisma debe buscar en la tabla intermedia (ej. UserHouse) todas las relaciones donde participe el ID del usuario, devolviendo únicamente los nombres e identificadores de esos hogares.

PA 2: Cambio de apartamento activo exitoso (Flujo Ideal)

CONDICIONES

El usuario está visualizando actualmente los datos del "Piso A".

Desea cambiar al "Piso B", al cual también pertenece.

PASOS

En la lista de casas de su perfil, el usuario selecciona el "Piso B".

React Native envía una petición al backend para actualizar la casa activa en la sesión del usuario.

El sistema (NestJS) verifica la membresía y actualiza el estado.

La aplicación móvil actualiza su estado global (ej. usando Redux, Context API o Zustand) y navega de vuelta a la pantalla principal (Dashboard).

RESULTADO

La sesión se actualiza correctamente.

La interfaz principal se recarga instantáneamente mostrando únicamente las tareas, gastos, deudas y el inventario del "Piso B".

No queda ningún rastro visual ni en caché de los datos del "Piso A".

OBSERVACIONES

Para manejar esto de forma segura y sin estado continuo (stateless), al cambiar de piso, NestJS puede generar y devolver un nuevo Token JWT que contenga el nuevo houseId activo en su payload, o bien la app móvil pasa a enviar el nuevo houseId en las cabeceras de las siguientes peticiones.

PA 3: Validación de seguridad por pertenencia (Caso de Error)

CONDICIONES

El usuario está autenticado en la aplicación.

PASOS

Mediante la manipulación de la API REST o un error en la caché de la aplicación, el usuario envía una petición al backend intentando establecer como "Activa" una casa a la que no pertenece (ej. enviando el ID de un piso aleatorio).

NestJS recibe la orden de cambio de piso.

RESULTADO

El servidor consulta la base de datos y verifica que no existe relación entre el usuario y esa casa.

Se bloquea la operación y se devuelve un error HTTP 403 (Forbidden).

La aplicación móvil mantiene activa la casa anterior y muestra un mensaje: "No tienes permisos para acceder a este piso".

OBSERVACIONES

Este escenario certifica el criterio de validación de la UT. Es la barrera fundamental que impide que un estudiante pueda cotillear las finanzas o tareas de un grupo de estudiantes ajeno.

PA 4: Intento de cambio a un piso eliminado o inactivo

CONDICIONES

El usuario pertenecía a un "Piso C", pero el administrador de ese piso lo eliminó recientemente o lo archivó en la base de datos, y el móvil del usuario aún no ha refrescado la lista de casas.

PASOS

El usuario pulsa sobre el "Piso C" en su lista de casas.

Se envía la petición a NestJS para cambiar el contexto a ese piso.

RESULTADO

El servidor detecta que el estado de la casa es "eliminado" o "inactivo".

Se deniega el cambio de contexto devolviendo un error HTTP 404 (Not Found) o 400 (Bad Request).

La aplicación móvil notifica al usuario: "Este piso ya no existe o ha sido desactivado", y automáticamente borra el "Piso C" de la lista local del usuario.

OBSERVACIONES

Manejar este caso extremo (Edge Case) evita que la aplicación entre en un bucle de errores al intentar cargar gastos y tareas de una entidad que ya no es válida en PostgreSQL.

-------------------------------------------------------------------------

1018 - Notificaciones Gastos

PA 1: Carga y visualización del historial de notificaciones financieras (Flujo Ideal)

CONDICIONES

El usuario está autenticado y tiene notificaciones financieras generadas en su "Casa" activa (ej. un compañero ha añadido un gasto grupal, o alguien le ha marcado una deuda como pagada).

PASOS

El usuario navega al apartado de su Perfil en la aplicación y accede al "Panel de Notificaciones".

React Native realiza una petición GET al endpoint de notificaciones del backend (NestJS).

NestJS procesa la petición utilizando el token de sesión y el identificador de la casa activa.

RESULTADO

La pantalla renderiza una lista cronológica con los avisos financieros.

La interfaz distingue visualmente entre las notificaciones "No leídas" (por ejemplo, con un punto azul, texto en negrita o un fondo destacado) y las "Leídas" (texto normal o atenuado).

Se muestra correctamente el tipo de aviso (ej. "Aviso de cobro: Juan solicita 15€ por la compra").

OBSERVACIONES

En el backend, Prisma debe filtrar las notificaciones utilizando un operador AND que exija tanto el userId (propietario de la notificación) como el houseId (contexto del hogar activo) para cumplir con los criterios de validación.

PA 2: Marcar una notificación financiera como leída

CONDICIONES

El usuario tiene al menos una notificación en estado "No leído" en su panel.

PASOS

El usuario visualiza la lista de notificaciones.

Interactúa con la notificación (ya sea pulsando sobre ella para ver los detalles del gasto/deuda o tocando un botón específico de "Marcar como leída").

La aplicación móvil envía una petición PATCH o PUT a NestJS indicando el ID de la notificación.

El servidor ejecuta la actualización en la base de datos PostgreSQL.

RESULTADO

El estado de la notificación cambia a isRead: true en la base de datos.

La aplicación de React Native actualiza la interfaz inmediatamente (eliminando el indicador de "No leído").

Si hay un contador global de notificaciones (un badge rojo sobre el icono del perfil), este número decrece en uno.

OBSERVACIONES

Para lograr una experiencia de usuario (UX) óptima, es recomendable que React Native implemente una "actualización optimista" (optimistic update), cambiando el estado visualmente al instante mientras la petición al backend se resuelve en segundo plano.

PA 3: Filtrado estricto por apartamento activo (Validación Multi-Casa)

CONDICIONES

El usuario pertenece a dos pisos distintos: "Piso A" y "Piso B".

Tiene deudas pendientes y notificaciones sin leer en ambos pisos.

El usuario tiene el "Piso A" configurado como su apartamento activo actual en la aplicación.

PASOS

El usuario accede al Panel de Notificaciones.

Revisa la lista mostrada por el sistema.

Posteriormente, cambia su apartamento activo al "Piso B" y vuelve a abrir las notificaciones.

RESULTADO

Mientras el "Piso A" está activo, la pantalla muestra únicamente los avisos de gastos y deudas del "Piso A".

Al cambiar al "Piso B", el listado se vacía y se recarga mostrando exclusivamente las notificaciones correspondientes a las finanzas del "Piso B".

OBSERVACIONES

Esto asegura el criterio de validación de que los avisos dependan del "hogar activo en ese momento". Previene el caos de que el usuario pague o reclame una deuda en el piso equivocado al mezclar notificaciones financieras de diferentes grupos.

PA 4: Estado vacío del panel de notificaciones

CONDICIONES

El usuario no tiene ningún movimiento financiero reciente, o acaba de unirse a una "Casa" nueva donde aún no se han registrado gastos ni deudas.

PASOS

El usuario entra a la sección de Notificaciones.

NestJS realiza la consulta a la base de datos, obteniendo un array vacío.

RESULTADO

La aplicación móvil no muestra errores ni pantallas en blanco.

Se renderiza un diseño amigable de estado vacío (Empty State), mostrando un mensaje como: "No tienes notificaciones nuevas" o "Todo al día con tus finanzas".

OBSERVACIONES

El correcto manejo de arrays vacíos en React Native evita bloqueos en la renderización de listas (FlatList).

PA 5: Validación de seguridad y pertenencia de la notificación (Caso de Error)

CONDICIONES

El usuario autenticado ("Usuario A") intenta manipular el estado de una notificación.

PASOS

Mediante un fallo de sincronización o un intento malicioso (manipulando la llamada a la API), el "Usuario A" envía una petición para marcar como leída una notificación financiera que pertenece al "Usuario B" (otro compañero del piso).

NestJS recibe la petición con el ID de la notificación ajena.

RESULTADO

El servicio de NestJS comprueba la propiedad del registro en Prisma y detecta que el userId de la notificación no coincide con el token del "Usuario A".

Se bloquea la operación y se devuelve un error HTTP 403 (Forbidden) o 404 (Not Found).

El estado de la notificación del "Usuario B" permanece inalterado en PostgreSQL.

OBSERVACIONES

Esta prueba garantiza que el sistema cumple estrictamente con el criterio de que "las notificaciones mostradas pertenecen exclusivamente al usuario", impidiendo modificaciones no autorizadas cruzadas entre miembros del hogar.

----------------------------------------------

1019 - Notificaciones Tareas

PA 1: Carga y visualización de notificaciones de tareas

CONDICIONES

El usuario está autenticado y la IA o sus compañeros han generado eventos recientes en el área de tareas del hogar activo (ej. reparto automático finalizado, recordatorios de vencimiento).

PASOS

El usuario accede al perfil y entra en la sección o pestaña de "Notificaciones de Tareas".

React Native ejecuta una petición GET al endpoint correspondiente en NestJS.

El servidor valida el token y consulta los registros asociados al usuario y al piso actual.

RESULTADO

Se muestra una lista con todos los avisos referentes a tareas.

La interfaz distingue claramente entre avisos nuevos ("No leídos") y antiguos ("Leídos") mediante indicadores visuales (ej. punto destacado, cambio de opacidad).

Se muestran los diferentes tipos de eventos (asignación de IA, vencimiento próximo, respuesta a swap).

OBSERVACIONES

Para cumplir la validación, la consulta en Prisma debe incluir obligatoriamente el userId y el houseId activo en la cláusula WHERE. Esto evita cruces de datos entre distintas áreas de la app (finanzas vs tareas).

PA 2: Marcar un aviso de tarea como leído

CONDICIONES

Existe al menos una notificación de tarea en estado "No leído" (isRead: false).

PASOS

El usuario pulsa sobre la notificación para ver los detalles, o presiona un botón de "Marcar como leída".

La aplicación envía una petición PATCH o PUT a la API de NestJS con el ID de la notificación.

El servidor procesa el cambio.

RESULTADO

El registro en la base de datos PostgreSQL se actualiza a isRead: true.

La interfaz de React Native elimina instantáneamente el indicador visual de "No leído".

El contador global de notificaciones pendientes del perfil se reduce de forma acorde.

OBSERVACIONES

Es recomendable aplicar optimistic UI en React Native: cambiar el estado visual a "leído" de inmediato sin esperar la respuesta HTTP, mejorando la percepción de rendimiento.

PA 3: Interacción y navegación desde una solicitud de intercambio (Swap)

CONDICIONES

El usuario ha recibido una notificación de tipo "Solicitud de Swap" porque un compañero quiere intercambiar una tarea.

PASOS

El usuario pulsa sobre la notificación en el listado.

El sistema envía la orden de marcarla como leída.

RESULTADO

Además de actualizarse como leída en la base de datos, la aplicación redirige al usuario directamente al detalle de la tarea en cuestión o abre el modal correspondiente para "Aceptar/Rechazar" el intercambio.

OBSERVACIONES

Las notificaciones deben estar diseñadas para ser accionables. En la base de datos, el registro de la notificación debe contener un campo tipo payload o referenceId que indique a React Native a qué pantalla o tarea específica debe navegar.

PA 4: Aislamiento de notificaciones por cambio de apartamento (Multi-Casa)

CONDICIONES

El usuario pertenece a dos hogares ("Piso A" y "Piso B"). Tiene notificaciones de tareas pendientes de leer en ambos.

El "Piso A" está configurado como el apartamento activo.

PASOS

El usuario abre las notificaciones de tareas y comprueba los avisos (pertenecientes al Piso A).

Cambia su apartamento activo al "Piso B" desde el perfil.

Vuelve a acceder al panel de notificaciones de tareas.

RESULTADO

El listado anterior desaparece y se renderizan únicamente los avisos de tareas correspondientes al "Piso B" (ej. "Te toca fregar los platos en Piso B").

Las notificaciones del "Piso A" quedan totalmente ocultas hasta que vuelva a cambiar el contexto activo.

OBSERVACIONES

Verifica el criterio estricto de validación del "hogar activo en ese momento". Protege la integridad de la información y evita que un usuario complete o haga swaps de tareas en el piso equivocado.

PA 5: Prevención de manipulación de estado ajeno (Seguridad)

CONDICIONES

El "Usuario A" intenta interactuar con los avisos.

PASOS

Mediante una vulnerabilidad del cliente o manipulación directa a la API, el "Usuario A" lanza una petición para marcar como leída una notificación de tarea que pertenece al "Usuario C".

NestJS recibe la orden.

RESULTADO

El controlador verifica en la base de datos el propietario de esa notificación.

Al no coincidir con el token del "Usuario A", el servidor bloquea la acción y retorna HTTP 403 (Forbidden).

El estado de la notificación del "Usuario C" no sufre ninguna alteración.

OBSERVACIONES

El backend nunca debe confiar ciegamente en el ID de la notificación enviado por el frontend sin cruzarlo con la identidad extraída del JWT, cerrando cualquier posible brecha de seguridad perimetral.

---------------------------------------------
