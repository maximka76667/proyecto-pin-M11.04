# Registro del uso de IA generativa

Base para el apartado de IA y el anexo de prompts del informe. Se actualiza al cerrar cada fase.

## 1. Herramienta y modelo

- Herramienta: Claude Code (Anthropic), con acceso de lectura a los archivos del repositorio.
- Modelo: Claude Opus 5.6 (`claude-opus-5-6`).
- Fecha de inicio: 29 de diciembre de 2026.

## 2. Estrategia

- El equipo decide la estructura y el nivel de detalle (Parte 1) antes de usar la IA.
- La ERS se genera por fases, y la IA se detiene al final de cada una para que el equipo revise.
- Las fuentes tienen un orden: el código dice qué está implementado; el backlog, las pruebas de aceptación y las actas, qué se pidió; los documentos de ideas no son requisitos.
- La IA no resuelve las contradicciones entre fuentes: las anota en `discrepancias.md` y las pregunta.
- Lo que no tiene fuente se marca como «[Propuesto, sin fuente]».

| Fase | Contenido | Estado |
| :-- | :-- | :-- |
| 0 | Inventario de fuentes, discrepancias y preguntas | Hecha; respondida por el equipo el 29 de diciembre de 2026 |
| 1 | Apartados 1 a 4 | Hecha, corregida con la revisión del equipo |
| 2 | Apartados 5 a 7 | Hecha y aprobada por el equipo |
| 3 | Apartado 8 | Hecha y aprobada |
| 4 | Apartados 9 a 11 | Hecha y aprobada |
| 5 | Coherencia y documento final | Hecha: `ERS_v1_IA.docx` |

## 3. Información del proyecto consultada

### Fuentes del proyecto

| ID | Fuente | Qué aporta | Lectura |
| :-- | :-- | :-- | :-- |
| F-01 | `Especificaciones-Backlog.md` | Funciones iniciales y su prioridad | Entera |
| F-02 | `Funcionalidades-extra.md` | Ideas; no son requisitos | Entera |
| F-03 | `Uts-Backlog.md` | Unidades de trabajo con horas (245 h) | Entera |
| F-04 | `UT-Sprint-1.md` | Alcance del Sprint 1, MVP y límite de 216 h | Entera |
| F-05 | `PA-Sprint-2.md` | Pruebas de aceptación del reparto y de las UT 1010, 1011, 1012, 1014 a 1019 | Entera |
| F-06 | `PA-UT1015-1017.md` | Versión detallada de las PA de contraseña, perfil y casas | Entera |
| F-07 | `PA-1011-Vista-de-Gastos.md` | PA del diseño de Gastos y Movimientos | Entera |
| F-08 | `PA-1706-Login-Registro.md` | PA del diseño de acceso y registro | Entera |
| F-09 | `PA-1701-Vista-Perfil.md` | PA del diseño de Perfil y miembros | Entera |
| F-10 | `Retrospectiva-Sprint-1.md` | Seguimiento del proyecto; casi sin requisitos | Entera |
| F-11 | `Retrospectiva-Sprint-2.md` | Ídem | Entera |
| F-12 | `Retrospectiva-Sprint-3.md` | Ídem | Entera |
| F-13 | Código fuente del proyecto (`backend/` y `frontend/`, commit `3569513`) | Qué está implementado | Parcial, ver abajo |
| F-14 | 37 capturas de `docs/aer/capturas/` | Pantallas, con los datos personales tapados | Todas |

El apartado 2 de la ERS conserva estos identificadores y añade F-15 (decisiones del equipo) y F-16 a F-18 (RGPD, LOPDGDD y WCAG 2.1).

### Lectura del código

- Backend: leídos el modelo de datos y la lógica de casas, usuarios, acceso, gastos, tareas, puntos, escáner, documentos, notas, avisos, disponibilidad y correo. No se han leído las plantillas de los correos, el detalle del servicio de lectura de tickets de respaldo ni, de forma sistemática, los archivos de prueba.
- Frontend: leídos todos los textos de la interfaz y el código, sin los estilos, de las pantallas principales. Las pantallas de ranking, tareas de la casa y varios componentes se han leído en parte. De cambiar el correo, cambiar la contraseña, recuperarla y la política de privacidad solo se han leído los textos y la lógica del backend. No se han leído `demo.html`, las tablas de traducción a otros idiomas ni los componentes puramente visuales.
- No se ha ejecutado la aplicación ni sus pruebas: lo que se dice de su comportamiento sale de leer el código y ver las capturas.

### Material de la asignatura

- `enunciado.pdf` y `parte1.md`, enteros.
- Temas 2a, 2b, 3, 4 y 5a: solo el texto. De las figuras solo se han visto las del modelo de dominio, el contexto y los casos de uso (nueve diapositivas del tema 2b).
- El checklist de prácticas se leyó en la fase 0, pero el equipo lo descartó porque no corresponde a este trabajo: no se usa.

### Otra información

- Notas privadas del proyecto de quien dirige la IA, fuera del repositorio. Contienen decisiones fechadas y se han usado solo para señalar en `discrepancias.md` qué cambios parecían deliberados. No se citan como fuente de requisitos.

### No consultado, por indicación del equipo

- `docs/entrega/`, `docs/AVD*` y los archivos `.env`.

## 4. Resultado de cada fase

- Fase 0: 36 discrepancias en `discrepancias.md`. Diez cambian el contenido de la ERS (D-01 a D-10), trece son cambios del código posteriores a las pruebas de aceptación (D-11 a D-23) y cinco son fuentes que faltan o se contradicen (D-24 a D-28). El resto son de vocabulario o menores.
- Respuestas del equipo a la fase 0:
  - Una sola casa por persona, y cada miembro ve solo los gastos en los que participa.
  - El reparto es automático, no con IA, y los turnos se intercambian.
  - Rechazar turnos, el inventario, los temas y la lista de la compra quedan fuera.
  - Lo implementado sin documento lleva el estado «implementada» y la fuente «código fuente del proyecto».
  - Prioridades MoSCoW según las fuentes y límite de 216 horas.
  - No se aportan el encargo, las actas, las pruebas de aceptación recientes ni una lista de requisitos no funcionales.
  - En D-11 a D-23 el equipo solo contestó a las dos dudas (D-15 y D-23); en las demás se aplica la propuesta de documentar la aplicación actual.
- Fase 1: apartados 1 a 4 en `ERS_borrador.md`. La IA propuso una meta sin fuente para la lectura de tickets (80 % de productos sin corregir) y dos intereses de stakeholders, marcados como propuestos.
- Cambios tras la revisión de la fase 1:
  - La meta inventada de los tickets se sustituye por una que se puede comprobar: ningún gasto se guarda sin revisar los productos leídos.
  - Se quita al profesorado de PIN, porque no usa el sistema ni se ve afectado por él, y se mantiene al equipo de Bellas Artes, que colaboró en el diseño.
  - Se añade el usuario sin casa, que hacía falta como actor.
  - Las funciones que ningún documento pide citan el código como fuente.
- Fase 2: apartados 5 a 7, con los diagramas en `diagramas/` (archivo `.puml` e imagen de cada uno). Se generaron en local con PlantUML 1.2026.10, sin enviar nada a servidores externos. El primer modelo de dominio, en un solo diagrama, no se leía bien y se dividió en tres vistas.
- Fase 3, primera parte: lista de 47 historias con prioridad, fuente y estado. La IA amplió la regla de prioridades acordada: *Could* se usa para lo que solo está en F-03 o en el código.
- Fase 3, segunda parte: detalle de las 47 historias, con 211 criterios de aceptación y 100 excepciones. La IA los contrastó con el código fuente, sin ejecutar la aplicación. Al revisarlos corrigió un criterio sobre el tutorial que no coincidía con el código y separó 17 que juntaban dos exigencias.
- Fase 4: apartados 9 a 11, con 13 requisitos no funcionales, 10 prototipos, supuestos, restricciones y exclusiones. Tres requisitos no funcionales son propuesta entera de la IA y otro tiene la métrica propuesta; llevan la marca [Propuesto, sin fuente]. La IA descartó la captura 26 porque conservaba el final de un nombre y usó una copia recortada de la 07. También corrigió un error suyo de la fase 2: en el apartado 7 del borrador aparecía el código de los diagramas en lugar de los títulos.
- Fase 5: repaso de coherencia entre glosario, modelo, casos de uso e historias. La IA cambió el nombre de 12 casos de uso para que coincidiera con el de su historia, y una palabra que no era del glosario. El equipo aceptó las cuatro métricas propuestas en la fase 4. Documento final: `ERS_v1_IA.docx`, de 46 páginas. No se modifica: las correcciones van en `ERS_v2.docx`.

## Anexo. Prompts

Copiados tal cual.

### Prompt 1

- Fecha: 29 de diciembre de 2026.
- Finalidad: poner en marcha la Parte 2 y remitir a la IA al archivo con el encargo completo.

````text
lee y sigue sus instrucciones
````

### Prompt 2 (archivo `prompt-parte2-AER.md`, al que remite el prompt 1)

- Fecha: 29 de diciembre de 2026.
- Finalidad: fijar el contexto, la jerarquía de fuentes, la estructura de la ERS, las reglas de redacción y el trabajo por fases.

````text
# Contexto

Trabajo académico de la asignatura Análisis y Especificación de Requisitos (AER, UPV), coordinado con PIN. Hay que elaborar con IA generativa la ERS (Especificación de Requisitos Software) del proyecto de este repositorio: JOMIS (antes Room8), una app de gestión de piso compartido.

Tu tarea es la Parte 2: generar esa ERS. La revisión con el checklist (Parte 3) la hace el equipo después.

Lee primero, enteros:
- docs/aer/enunciado.pdf
- docs/aer/parte1.md (tabla de selección de contenidos: es la que manda)
- todo lo que haya en docs/aer/fuentes/ (proyecto/ son las fuentes de JOMIS; asignatura/ la teoría y el checklist) y docs/aer/capturas/
- el código de backend/ y frontend/

No abras docs/entrega/ (tiene capturas originales con datos personales; usa solo las tapadas de docs/aer/capturas/) ni las carpetas docs/AVD*, que son de otra asignatura. Las cajas grises de las capturas son datos ocultados a propósito.

# Jerarquía de fuentes

1. El código actual dice qué está implementado.
2. El backlog, las historias de usuario, las pruebas de aceptación y las actas dicen qué se pidió o acordó.
3. Los documentos de ideas son solo ideas, no requisitos.

Varios documentos son antiguos y no coinciden con el código. No elijas por tu cuenta: apunta cada discrepancia en docs/aer/discrepancias.md y pregúntame.

# Estructura de la ERS

Incluye exactamente estos apartados, con este nivel de detalle:

1. Propósito y objetivos del sistema (Medio): metas medibles y exclusiones, dentro del límite de horas del proyecto.
2. Lista de fuentes de requisitos (Básico): encargo, actas y backlog, cada una con un identificador.
3. Perfiles de stakeholders (Básico): quién usa el sistema o se ve afectado.
4. Glosario (Básico): términos del dominio y sus equivalencias, incluido JOMIS/Room8.
5. Modelo de dominio (Medio): entidades, relaciones y multiplicidades. Es un modelo conceptual: sin tipos técnicos, claves, métodos ni tablas de autenticación o caché. No lo copies del esquema de Prisma.
6. Diagrama de contexto (Básico): límites, actores y sistemas externos, sin protocolos.
7. Diagrama de casos de uso (Básico): solo actores, casos de uso y relaciones.
8. Historias de usuario (Alto): identificador, "Como... quiero... para...", prioridad, fuente, estado (implementada, parcial o pendiente), criterios de aceptación verificables y excepciones.
9. Requisitos no funcionales (Medio): con métrica y forma de comprobarlos, sin certificaciones. Si una cifra no sale de las fuentes, márcala como propuesta.
10. Prototipos de interfaz (Parcial, Básico): solo las pantallas clave, con las capturas existentes.
11. Supuestos y exclusiones (Básico): lista directa.

NO incluyas: características del sistema, especificación detallada de casos de uso ni trazabilidad de requisitos (nada de matrices).

# Reglas

- No inventes requisitos. Lo que no tenga fuente va marcado como "[Propuesto, sin fuente]".
- Separa requisito de diseño: en la ERS no aparecen NestJS, Prisma, Supabase, endpoints, códigos HTTP ni nombres de clases, salvo que sea una restricción impuesta.
- Un requisito por frase, sujeto explícito, sin ambigüedades ("rápido", "fácil", "adecuado").
- Los mismos nombres en glosario, modelo, casos de uso e historias.
- Plantillas y notaciones de la asignatura: si en docs/aer/fuentes/ hay material de AER, síguelo.
- Diagramas en PlantUML. Guarda el .puml y la imagen, e inserta la imagen en el documento. El de contexto y el de dominio deben poder rehacerse en Enterprise Architect.
- Sin datos personales ni confidenciales: ni nombres de personas reales, ni correos, ni claves. No abras archivos .env.
- No modifiques el código, no hagas commits y no toques la base de datos.

# Forma de trabajar

Por fases, parando al final de cada una para que yo revise:

0. Inventario de fuentes, discrepancias y preguntas. No escribas la ERS todavía.
1. Apartados 1 a 4.
2. Apartados 5 a 7.
3. Apartado 8, primero la lista de historias y después el detalle.
4. Apartados 9 a 11.
5. Repaso de coherencia entre artefactos y documento final.

Entrega: docs/aer/ERS_v1_IA.docx. Esa versión es la que evaluaremos con el checklist, así que después no la sobrescribas: las correcciones van en ERS_v2.docx.

# Registro para el informe

Mantén docs/aer/registro-ia.md con: herramienta y modelo usados, estrategia seguida, información del proyecto consultada y, para el anexo, cada prompt mío con su finalidad, copiado tal cual.

Empieza por la fase 0.

````

### Prompt 3

- Fecha: 29 de diciembre de 2026.
- Finalidad: comunicar que las respuestas a las discrepancias están en `discrepancias.md` y dar paso a la fase 1.

````text
ya lo he rellenado
````

### Prompt 4

- Fecha: 29 de diciembre de 2026.
- Finalidad: revisar la fase 1 (metas, stakeholders y glosario) y decidir la herramienta de los diagramas.

````text
Vale, lo de los tickets. La meta sí que se ha pasado, o sea, no sé a qué te refieres. Stakeholders. Seguro que tienes que añadir al equipo de Bellas Artes. Son gente como nosotros, o sea, compañeros nuestros que han participado en el proyecto. Y al profesorado de PIN también. No sé si hay que añadirlos, o sea, revísalo. Y lo del glosario, bien. Y luego, lo de plan to ML, no puedes usar otra cosa en vez de una aplicación, sino yo no sé, Mermaid a lo mejor, si lo ves mal, se instala, pero yo creo que hay otras que no hacen falta instalación.
````

### Prompt 5

- Fecha: 29 de diciembre de 2026.
- Finalidad: fijar cómo se citan las funciones implementadas que ningún documento pide.

````text
Y lo de las funcionalidades implementadas sin documento que las pida, pon que está implementado y la fuente es el código, ¿sabes?
````

### Prompt 6

- Fecha: 29 de diciembre de 2026.
- Finalidad: concretar el estado y la fuente de las funciones que ningún documento pide.

````text
lo de las funciones implementadas sin ningún documento que las pida, quiero que pongas que está implementado y como fuente el código fuente del proyecto.
````

### Prompt 7

- Fecha: 29 de diciembre de 2026.
- Finalidad: comprobar la herencia entre actores del diagrama de contexto.

````text
En el contexto no debería ser el usuario el padre y que extiendan miembro y administrador de ahí. O así está bien, porque un administrador es un miembro también, pero con privilegios.
````

### Prompt 8

- Fecha: 29 de diciembre de 2026.
- Finalidad: aclarar para qué sirve el borrador.

````text
Una cosa antes, el RS borrador, ¿para qué es? O sea, ¿es lo que vas haciendo del RS para luego hacer el documento? O sea, para luego meterlo al documento de Google Drive?
````

### Prompt 9

- Fecha: 29 de diciembre de 2026.
- Finalidad: aprobar la fase 2 e iniciar la lista de historias de usuario.

````text
sí, empieza con la lista de historias de usuario
````

### Prompt 10

- Fecha: 29 de diciembre de 2026.
- Finalidad: aprobar la lista de 47 historias y pedir el detalle de cada una.

````text
Si
````

### Prompt 11

- Fecha: 29 de diciembre de 2026.
- Finalidad: aprobar el detalle de las historias e iniciar la fase 4.

````text
si, esta todo correcto
````

### Prompt 12

- Fecha: 29 de diciembre de 2026.
- Finalidad: aprobar la fase 4 e iniciar el repaso final y el documento.

````text
si esta bien sigu con la siguiente fase
````
