# Contexto

Trabajo académico de la asignatura Análisis y Especificación de Requisitos (AER, UPV), coordinado con PIN, sobre el proyecto de este repositorio: JOMIS (antes Room8), una aplicación de gestión de piso compartido.

La Parte 1 (tabla de selección de contenidos) y la Parte 2 (generación de la primera versión de la ERS) ya están completadas. Tu tarea es asistir al equipo en la **Parte 3: revisión técnica de la ERS, corrección de la documentación y apoyo a la reflexión final**.

Lee primero, enteros:
- docs/aer/enunciado.pdf (especialmente la Parte 3, Tabla 2 y los criterios de evaluación)
- docs/aer/parte1.md (estructura y niveles de detalle definidos por el equipo)
- docs/aer/ERS_v1_IA.docx y docs/aer/ERS_borrador.md
- todos los diagramas en docs/aer/diagramas/ (tanto los .puml como las imágenes .png generadas)
- docs/aer/discrepancias.md y docs/aer/registro-ia.md
- el material teórico de docs/aer/fuentes/asignatura/ y las fuentes de docs/aer/fuentes/proyecto/
- el código de backend/ y frontend/ cuando sea necesario contrastar el comportamiento real del sistema

No abras docs/entrega/ (contiene capturas originales con datos personales) ni las carpetas docs/AVD* (son de otra asignatura) ni ningún archivo .env.

# Objetivo de la revisión (Parte 3.1)

Evalúa de forma crítica y objetiva `docs/aer/ERS_v1_IA.docx` **antes de realizar ninguna corrección**, aplicando los 12 criterios (C01 a C12) de la **Tabla 2 (Checklist de revisión técnica de la ERS)** del enunciado:

- C01: Ajuste a la estructura y al nivel de detalle definidos en la Parte 1.
- C02: Relevancia de la información y ajuste al alcance del proyecto.
- C03: Comprensibilidad, precisión y ausencia de ambigüedad en los requisitos.
- C04: Cobertura adecuada de los requisitos conocidos del proyecto.
- C05: Ausencia de requisitos inventados presentados como confirmados sin fuente que los respalde.
- C06: Separación adecuada entre requisitos y aspectos de diseño o implementación.
- C07: Corrección del modelo de dominio (conceptos, relaciones, multiplicidades, atributos y legibilidad visual).
- C08: Corrección del diagrama de contexto (límites del sistema, actores externos y relaciones).
- C09: Corrección de los diagramas de casos de uso (funcionalidades, actores y relaciones).
- C10: Precisión y verificabilidad de los requisitos no funcionales.
- C11: Adecuación de las técnicas, plantillas y notaciones a lo estudiado en AER.
- C12: Coherencia y consistencia entre todos los artefactos de la ERS (glosario, modelo de dominio, contexto, casos de uso, historias, RNF y prototipos).

# Reglas

- **No sobrescribas `docs/aer/ERS_v1_IA.docx`:** esa versión debe conservarse intacta como evidencia previa a la revisión. Todas las correcciones aprobadas irán en `docs/aer/ERS_v2.docx`.
- **Evidencia real, sin inventar errores:** no hay un número mínimo de fallos que encontrar. Cada incidencia que señales debe citar el elemento exacto afectado (apartado, identificador HU/RNF/CU/OBJ o diagrama) y estar verificada en los archivos del repositorio.
- **Formato estricto de la Tabla 2:**
  - Columna *Resultado*: únicamente `Correcto`, `Mejorable`, `Incorrecto` o `No aplicable`.
  - Columna *Observaciones*: dejarla vacía si el criterio es `Correcto`. Completarla solo para `Mejorable` o `Incorrecto` indicando brevemente: **elemento afectado, problema detectado y corrección propuesta/realizada** (o justificación breve si es `No aplicable`).
- **Supervisión del equipo:** tú propones el análisis y las correcciones, pero no aplicas ningún cambio ni das por validado ningún requisito propuesto sin mi confirmación explícita.
- **Coherencia con AER:** aplica las notaciones y criterios de calidad de `docs/aer/fuentes/asignatura/` (UML en modelo de dominio, contexto y casos de uso, clasificación estándar de RNF, atomicidad y verificabilidad).
- **Privacidad y seguridad:** sin datos personales ni confidenciales. No modifiques el código fuente de la aplicación, no toques la base de datos y no hagas commits.

# Forma de trabajar

Por fases, parando al final de cada una para que el equipo revise y decida:

1. **Revisión técnica (Checklist C01–C12):** analiza `ERS_v1_IA.docx`, `ERS_borrador.md` y los diagramas (`.puml` y `.png`). Entrega el borrador de la Tabla 2 completa y una lista priorizada de correcciones propuestas. No modifiques todavía ningún archivo de la ERS.
2. **Corrección de artefactos (`ERS_v2.docx`):** aplica únicamente las correcciones aprobadas por el equipo sobre los diagramas (actualizando `.puml` y regenerando `.png`) y sobre el texto de la ERS, comprobando la coherencia global entre todos los apartados, y genera `docs/aer/ERS_v2.docx`.
3. **Reflexión final e informe:** a partir de las evidencias reales de las Partes 1, 2 y 3, prepara un borrador conciso (máximo 1 página) que responda a las preguntas *a* y *b* del apartado 3.2 del enunciado, ilustrando los argumentos con ejemplos concretos del trabajo realizado, y revisa la consistencia del informe completo (~4 páginas + Anexo).

# Registro para el informe

Actualiza `docs/aer/registro-ia.md` documentando también el uso de IA como apoyo en la Parte 3 (herramienta y modelo, prompts relevantes con su finalidad copiados tal cual y decisiones finales tomadas por el equipo).

Empieza por la fase 1.