---
title: Cómo diseñé un bot para buscar empleo (antes de escribir una sola línea de prompt)
slug: como-disene-un-bot-para-buscar-empleo-antes-de-escribir-una-sola-linea-de-prompt
date: 2026-10-29
excerpt: "Cómo diseñé un bot que revisa vacantes, adapta la hoja de vida y hace seguimiento de las postulaciones."
excerpt_en: "How I designed a bot that reviews job posts, adapts a résumé, and follows up on applications."
description: "Buscar trabajo cansa. Y no lo digo por las entrevistas: lo que agota es todo lo que pasa antes. Abrir veinte pestañas, leer la vacante, ver si de verdad encajo…"
home_title: Cómo diseñé un bot para buscar empleo (antes de escribir una sola línea de prompt)
home_excerpt: "Buscar trabajo cansa. Y no lo digo por las entrevistas: lo que agota es todo lo que pasa antes…"
categories:
  - Sin categoría
tags: []
featured: assets/img/blog/Como-disene-un-bot-para-buscar-empleo.jpg
card: assets/img/blog/Como-disene-un-bot-para-buscar-empleo.jpg
---

Buscar trabajo cansa. Y no lo digo por las entrevistas: lo que agota es todo lo que pasa antes. Abrir veinte pestañas, leer la vacante, ver si de verdad encajo, adaptar la hoja de vida, escribir la carta, llenar el formulario número mil y acordarme de hacer seguimiento.

Pues resulta y acontece que hace unos días aprendí a usar Grok Bot, y en vez de pedirle consejos como a cualquier chat, le armé un bot que hace ese trabajo conmigo. Ya conté por encima que existe. Aquí quiero contar lo que no cabe en un post: cómo lo pensé, cómo lo construí y en qué se equivocó (y en qué me equivoqué yo).

## El problema

El problema no era que no supiera buscar trabajo. Era que el proceso es repetitivo y se come la energía que debería ir a las entrevistas y a prepararme bien.

Cada postulación tiene la misma forma: buscar, filtrar, adaptar documentos, postular y registrar. Cinco pasos que hacía a mano, una y otra vez, con el riesgo de mandar un CV que no tocaba o de olvidar una vacante a la que ya le había escrito.

Y como PM, cuando veo un proceso repetitivo, me dan ganas de diseñarlo.

## Cómo lo pensé como PM antes de escribir el prompt

Lo primero que hice no fue abrir la herramienta. Fue escribir cómo lo hago yo. Si no tengo claro mi propio proceso, ningún prompt va a hacer magia.

**1. Mapear el flujo.** Lo dividí en cinco pasos: encontrar la vacante, evaluar si encaja con mi perfil, preparar los documentos, llenar el formulario y dejar todo registrado para hacer seguimiento.

**2. Definir entradas y salidas.** Las entradas eran mi hoja de vida maestra, mi portafolio y mis criterios. Las salidas, por cada vacante: una tabla comparativa, una evaluación de encaje con las brechas, un registro en mi base de Notion, un kit de postulación (CV optimizado para ATS, carta de presentación y correo, en el idioma de la vacante) y una fecha de seguimiento. Le puse nombre a eso: el «acabado». Si no está todo, no está terminado.

**3. Poner criterios medibles.** Le pedí vacantes activas y verificables con mínimo 90 % de compatibilidad demostrable con mi CV, y le di una rúbrica que puntúa por categoría: responsabilidades, habilidades técnicas, experiencia, liderazgo e idiomas. Además puse filtros que no se negocian, sin importar el puntaje: 100 % remoto, que se pueda aplicar desde Colombia, un mínimo salarial y las habilidades indispensables.

**4. Definir estados.** Igual que en cualquier tablero de proyecto: Por revisar, Documentos preparados, Aplicada, En seguimiento, Entrevista, Oferta, Rechazada y Descartada. Si una vacante no tiene la información esencial, por ejemplo el salario, no se aprueba: queda «pendiente de verificación».

**5. Decidir qué NO se automatiza.** Esta fue la parte más importante. Escribí reglas explícitas:

> No inventes competencias, certificaciones ni experiencias para mejorar mi porcentaje de compatibilidad. Nunca envíes una postulación sin mi autorización. No marques una vacante como aplicada sin mi confirmación.

El bot busca, evalúa, prepara y llena. Yo reviso y apruebo. El criterio es mío.

Con eso armé el prompt por secciones (misión, accesos, reglas, criterio de «acabado») en vez de un párrafo largo de deseos. Venía aprendiendo a darles a los asistentes rol, contexto y acción, y esto fue llevar esa idea a un proceso completo.

## Cómo lo construí

**Accesos primero.** Conecté mi Google Drive, donde están mis hojas de vida, y Notion, donde llevo el seguimiento de postulaciones. Le di acceso a portales de empleo, LinkedIn y páginas de empresas, y a mi portafolio.

**Ordenar la casa.** Lo primero que hizo fue revisar mis CVs en Drive y escoger uno como maestro. Ahí encontró 11 inconsistencias entre versiones: años de experiencia que no coincidían, un «framework PMP» que se podía leer como certificación, un nivel de inglés más alto que el real, herramientas que no podía demostrar y hasta mi apellido con y sin tilde. Me dio pena y me sirvió muchísimo.

**La primera búsqueda.** Revisó en detalle unas 46 vacantes y aprobó cero. Dejó dos «pendientes de verificación» porque no publicaban salario. ¿Funcionó mal? No: hizo exactamente lo que le pedí. Lo que estaba muy estricto era mi criterio, así que ampliamos la búsqueda.

**Preguntas en vez de suposiciones.** Cuando una vacante pedía algo que no estaba claro en mi CV, el bot me preguntaba: «¿has usado Confluence?», «¿has trabajado con equipos offshore?». Con mis respuestas reales recalculaba el encaje (una pasó de 90 % a 94 %) y guardaba la respuesta en memoria para no volver a preguntar.

**Documentos por vacante.** Para cada vacante aprobada crea una carpeta en mi Drive con el CV y la carta en Word y PDF, y el correo en un Google Doc. En Notion la deja en «Pendiente Aprobación» con los enlaces. El CV se mantiene en dos páginas.

**El formulario, con freno de mano.** Esta es la parte que más me emociona: el bot abre el formulario de la empresa en un navegador y lo llena, pero se detiene antes de enviar. Me muestra cada campo con su respuesta, yo apruebo y entonces envía. Una vez dejó en blanco a propósito el campo de salario para preguntarme. Después guarda el mensaje de confirmación, marca la vacante como postulada en Notion y programa el seguimiento a los 7 días.

**Recordatorios.** Cuando algo queda para otro día, deja un recordatorio programado (por ejemplo, un lunes a las 9 a. m.) que revisa si la vacante sigue abierta y me deja todo listo. No envía nada solo.

## Lo que no funcionó (y lo que aprendí)

**Se inventó un logro.** En un documento escribió que yo había rescatado un proyecto que nunca rescaté. Justo lo que la regla prohibía. La solución no fue regañarlo más fuerte en el prompt sino darle una fuente de verdad: un archivo con mis logros oficiales en formato STAR y la regla de usar solo esos. Lección: las reglas se cumplen mejor cuando el bot tiene de dónde sacar la verdad.

**Me preguntaba lo que ya sabía.** Me preguntó fechas que estaban en mis CVs. Le aclaré que los datos salen de ahí. Igual con algunas métricas que no eran reales: las quité y quedó la regla de no usarlas nunca.

**El 90 % era muy estricto.** Cero resultados en la primera búsqueda me obligó a revisar mi propio filtro. Ampliamos a vacantes en LATAM que publican salario y a roles nuevos, como AI PM. Aun así, una vacante con 85 % se quedó por fuera porque pedía habilidades que no tengo. Prefiero eso a mentir en un CV.

**No todo se puede delegar.** Algunos formularios piden crear una cuenta o iniciar sesión con mi Google, y eso lo hago yo. A veces el envío falla: en una postulación la plataforma devolvió un error genérico, el bot me avisó en vez de marcarla como enviada, y al segundo intento sí pasó. Y los mensajes a reclutadores por LinkedIn (de máximo 200 caracteres) los redacta él, pero los envío yo.

**Se le creció el alcance.** Empezó buscando vacantes y terminó ayudándome con mi perfil de LinkedIn, mi perfil freelance y hasta imágenes para mi portafolio. Pasó de buscador de vacantes a asistente de carrera. Muy útil, pero como PM sé que el *scope creep* también hay que mirarlo con cariño y con límites.

## Ser PM y entender la tecnología

Fui programadora y hoy soy Project Manager, y este proyecto me confirmó algo: no dejé de pensar como dev, solo cambié el tipo de problemas que resuelvo.

Lo que hizo funcionar el bot no fue saber escribir el prompt perfecto. Fue hacer lo que haría con cualquier producto: entender el proceso, definir entradas y salidas, poner criterios de aceptación, decidir qué hace la máquina y qué decide la persona, y probar, corregir, volver a probar.

La IA amplifica tu proceso, no lo reemplaza. Si tu proceso es un desorden, vas a tener un desorden más rápido. Si lo tienes claro, te devuelve tiempo para lo que sí importa.

Así que si estás pensando en armar tu propio asistente, mi consejo es empezar por una hoja en blanco y escribir cómo lo haces tú. El prompt viene después.

¿Y tú qué parte de tu búsqueda de empleo le delegarías a un bot?
