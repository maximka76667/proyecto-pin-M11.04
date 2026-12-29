### **1. Fricción Cero: Integración Nativa (Atajos y Widgets)**

El mayor problema de estas apps es que a la gente le da pereza abrirlas para apuntar un gasto de 2€.

- **La diferenciación:** No dependáis solo de la interfaz de la app. Cread una API (por ejemplo, Minimal APIs) preparada para recibir peticiones externas para que los usuarios puedan registrar gastos mediante **Atajos de iOS (Shortcuts)** o comandos de voz.

- **El resultado:** Un usuario paga el pan, toca un widget en la pantalla de inicio de su móvil y automáticamente se registra el gasto en la base de datos sin siquiera abrir la aplicación.

### **2. Procesamiento de Tickets con IA**

Dividir una compra del supermercado a partes iguales es fácil, pero injusto si alguien ha comprado carne y otro compañero es vegetariano, o si alguien ha comprado alcohol y los demás no.

- **La diferenciación:** Implementar un flujo automatizado que procese fotos de los tickets de compra. Podéis usar una API de visión/lenguaje (como la de Gemini) para extraer los productos y sus precios exactos.

- **El resultado:** El usuario sube la foto del ticket del Mercadona y la app genera una lista interactiva. Cada compañero simplemente marca con un *check* qué productos ha consumido, y el algoritmo recalcula la deuda exacta de cada uno.

### **3. Sistema de "Contratos" y Estados Inmutables**

En lugar de ser un simple bloc de notas de quién debe a quién, podéis tratar las tareas y los pagos como flujos de estados (ideal para aplicar patrones de diseño).

- **La diferenciación:** Cuando a alguien le toca limpiar el baño, la tarea nace en estado Pendiente. Cuando la hace, pasa a Pendiente de Validación, y otro compañero tiene que darle el visto bueno para que pase a Completada.

- **El resultado:** Evita el clásico problema de "yo ya lo he limpiado" (pero está mal hecho). A nivel de código, os permite lucir un patrón *State* de manual, algo que los profesores valoran muchísimo.

### **4. El Diferenciador Académico: Arquitectura y Despliegue**

En la asignatura PIN, el código es tan importante como el producto de negocio. Si el grupo del año pasado hizo un monolito desordenado, vosotros podéis destacar por la ingeniería.

- **La diferenciación:** Vender el proyecto no solo por lo que hace, sino por cómo está construido. Implementar una **Arquitectura Limpia (Clean Architecture)** estricta, separando el dominio de la infraestructura. Desplegar todo el entorno (API, base de datos, frontend) utilizando **Docker** y contenedores, demostrando que el sistema es portátil y escalable.

- **El resultado:** En la memoria del proyecto, podréis defender que vuestra aplicación no es un prototipo escolar, sino un producto *Enterprise-ready*.

Cualquiera de estas opciones transforma una "simple app de notas para pisos" en un proyecto técnico complejo y moderno.

### **5. Gamificación: El Sistema de Reputación y "Moneda Interna"**

En lugar de basarse en obligaciones y quejas, la aplicación puede enfocar la convivencia desde la recompensa positiva.

- **La diferenciación:** Implementar un sistema de puntos o "moneda del piso". Si alguien hace tareas extras (como bajar la basura cuando no le tocaba o arreglar un grifo), gana puntos. Estos puntos se pueden canjear por recompensas predefinidas por el grupo (ej. "el que más puntos tiene este mes elige la película" o "se libra de limpiar el horno").

- **Reto técnico para la asignatura:** Permite implementar un sistema de eventos y observadores (patrón *Observer*). Cada acción en el sistema (ej. TareaCompletadaEvent) dispara un actualizador de puntuaciones. Además, requiere diseñar un tablón de clasificación (Leaderboard) con consultas eficientes a la base de datos.

### **6. Gestión de Visitas y Zonas Comunes (El "Semáforo")**

En pisos grandes (4 o 5 personas), el conflicto no siempre es el dinero, sino el uso del espacio: quién tiene invitados a dormir, quién necesita el salón en silencio para estudiar o quién se está duchando a horas intempestivas.

- **La diferenciación:** Un panel en tiempo real (tipo semáforo) y un calendario de reservas. Los usuarios pueden solicitar "modo silencio" para una franja horaria o reservar la televisión del salón para ver un partido.

- **Reto técnico para la asignatura:** Manejo de conflictos de calendario y zonas horarias, validación de reglas de negocio complejas (ej. "no se pueden tener más de 2 invitados a la vez en el piso") y actualizaciones en tiempo real en la interfaz (usando WebSockets o Server-Sent Events).

### **7. Inventario predictivo (El Botón del Pánico)**

Las listas de la compra suelen ser reactivas (apuntas la leche cuando te la has acabado).

- **La diferenciación:** El sistema analiza la frecuencia de consumo de los bienes comunes. Si la app detecta que el piso consume 6 rollos de papel higiénico a la semana, lanza una alerta preventiva al responsable de la semana *antes* de que se agote.

- **Reto técnico para la asignatura:** Requiere almacenar históricos de consumo e implementar un motor de reglas o trabajos en segundo plano (Cron jobs/Background Services) que analice las bases de datos diariamente para predecir cuándo se van a acabar los suministros y genere las notificaciones automáticamente.

### 

### **8. Integración con el Mundo Real: Gestión Documental del Alquiler**

Las apps de estudiantes suelen olvidar la relación con el propietario (casero) o las gestiones puramente administrativas que recaen sobre una sola persona.

- **La diferenciación:** Un módulo seguro donde se almacenan el contrato de alquiler firmado, los teléfonos de emergencias (fontanero, seguro del hogar) y un registro fotográfico de los desperfectos del piso al entrar (para asegurar la fianza al salir).

- **Reto técnico para la asignatura:** Implementación de subida de archivos seguros (almacenamiento en la nube o local con rutas protegidas), gestión de permisos de acceso (Roles y Políticas) para que solo los inquilinos actuales vean esa documentación, y aplicación del patrón *Repository* para manejar diferentes fuentes de datos (base de datos relacional y almacenamiento de ficheros).
