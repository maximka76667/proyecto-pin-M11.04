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
