# Sparta Video

> Editor de vídeo no lineal (NLE) profesional para **Windows (Tauri v2 / Rust)** y **Web**, construido con **React 19**, **TypeScript**, **Vite**, **Zustand** y **shadcn/ui** + **shadcn AI Elements**. Combina edición multipista en tiempo real con un asistente de IA unificado, generación de vídeo multi-escena (videos largos), síntesis de voz y transcripción local con Whisper.

![Vista general de Sparta Video](docs/images/sparta-editor-overview.jpg)

---

## Tabla de Contenidos

- [Visión General](#visión-general)
- [Modos de Ejecución: Escritorio vs Web](#modos-de-ejecución-escritorio-vs-web)
- [Funcionalidades Reales](#funcionalidades-reales)
  - [1. Inicio, Proyectos, Versiones y Tema Claro por Defecto](#1-inicio-proyectos-versiones-y-tema-claro-por-defecto)
  - [2. Editor Multipista, Monitor de Programa y Subtítulos Dinámicos](#2-editor-multipista-monitor-de-programa-y-subtítulos-dinámicos)
  - [3. Galería de Plantillas con Previsualización Real](#3-galería-de-plantillas-con-previsualización-real)
  - [4. Sparta AI Unificado, Historial de Chats y Propuestas en 1 Clic](#4-sparta-ai-unificado-historial-de-chats-y-propuestas-en-1-clic)
  - [5. Estudio de Vídeo IA Multi-Escena, Voz IA y Transcripción Whisper](#5-estudio-de-vídeo-ia-multi-escena-voz-ia-y-transcripción-whisper)
  - [6. Proveedores de IA Multimodales y Preferencias](#6-proveedores-de-ia-multimodales-y-preferencias)
  - [7. Motor de Renderizado y Exportación](#7-motor-de-renderizado-y-exportación)
- [Atajos de Teclado](#atajos-de-teclado)
- [Arquitectura Técnica](#arquitectura-técnica)
- [Instalación y Desarrollo](#instalación-y-desarrollo)

---

## Visión General

Sparta Video ofrece un espacio de trabajo limpio en **modo claro (blanco) por defecto** —con cambio instantáneo a modo oscuro y paletas de acento personalizables— diseñado para editar vídeo vertical (9:16), horizontal (16:9), cuadrado (1:1) o panorámico (21:9) sin fricción. Todo el proyecto y los medios se almacenan localmente en el equipo (IndexedDB y llavero del sistema en escritorio para claves API).

---

## Modos de Ejecución: Escritorio vs Web

| Modo Escritorio (Tauri v2 / Rust) | Modo Web (Navegador) |
| :--- | :--- |
| Comando: `npm run tauri:dev` | Comando: `npm run dev` |
| Renderizado en segundo plano sin pausa de pestañas. | Acceso inmediato desde Chrome, Edge o navegador moderno. |
| Almacenamiento seguro de claves API en el llavero de Windows. | Almacenamiento local rápido en IndexedDB del navegador. |
| Empaquetado nativo `.msi` / `.exe` con `npm run tauri:build`. | Incluye protección de salida (`beforeunload`) y Screen Wake Lock al exportar. |

---

## Funcionalidades Reales

### 1. Inicio, Proyectos, Versiones y Tema Claro por Defecto

- **Tema Claro (blanco) al iniciar**: La aplicación arranca en tema claro sin destellos oscuros, con selector rápido Sol/Luna en el inicio y paletas configurables en Preferencias.
- **Gestor de Proyectos Local**: Creación rápida por relación de aspecto (`16:9`, `9:16`, `1:1`, `21:9`), búsqueda, duplicado, fijado, papelera con restauración y exportación/importación de paquetes `.sparta` / `.spartapack`.
- **Historial de Versiones**: Snapshots de seguridad para restaurar estados anteriores del proyecto en cualquier momento.

---

### 2. Editor Multipista, Monitor de Programa y Subtítulos Dinámicos

- **Línea de tiempo multipista**: Pistas de vídeo, audio y subtítulos IA con herramienta de selección (`V`), cuchilla (`C`), división en cabezal (`S`), marcadores (`M`), imán (snapping), zoom y ajuste automático.
- **Monitor de Programa WYSIWYG**: Ajuste automático (`Fit`), zoom (`50%`, `100%`, `200%`), scrubber con código de tiempo interactivo, navegación entre marcadores y arrastre directo de subtítulos sobre el lienzo.
- **Subtítulos Dinámicos Pro**: Estilos integrados como *Hormozi Karaoke*, *Pop Pill*, *Cine Subtítulo*, *Impact Hook* y *Lower Thirds*, con sincronización global de pista y copia de posición/tamaño a todos los subtítulos en un clic.
- **Inspector de Propiedades**: Control de transformación, opacidad, recorte, texto, audio, movimiento, efectos y calibración de subtítulos.

---

### 3. Galería de Plantillas con Previsualización Real

![Galería de Plantillas de Sparta Video](docs/images/templates-gallery.jpg)

- **Filtros por categoría y formato**: Explora plantillas oficiales y personalizadas filtrando por categoría (`Stickman`, `Redes Sociales`, `YouTube`, `Negocios`, `Educación`, `Cinemática`) y formato (`9:16`, `16:9`, `1:1`, `21:9`).
- **Previsualización real con YouTube / Shorts y MP4**: Las plantillas admiten enlaces reales de vídeo (`previewVideoUrl`, incluyendo YouTube Shorts / `youtube-nocookie.com` y vídeos directos MP4) que se reproducen automáticamente al pasar el cursor sobre la tarjeta.
- **Guardar proyecto como plantilla**: Convierte cualquier secuencia propia en una plantilla reutilizable con su propia URL de vista previa.

---

### 4. Sparta AI Unificado, Historial de Chats y Propuestas en 1 Clic

![Chat unificado de Sparta AI con propuestas aplicables](docs/images/sparta-ai-chat.png)

- **Un solo chat unificado y abierto por defecto en escritorio**: Interfaz editorial limpia construida con **shadcn AI Elements** (`Message`, `PromptInput`, `ModelSelector`, `ChainOfThought`, `Plan`, `Tool`, `Checkpoint`, `Queue` y `shimmer` al procesar).
- **Historial de múltiples chats**: Botón de historial en el encabezado que despliega un cajón lateral con búsqueda de conversaciones, cambio rápido entre hilos, menú de 3 puntos y diálogo de confirmación para eliminar chats.
- **Guía previa antes de crear**: Al pedir un vídeo o edición, el asistente analiza el proyecto real (resolución, fps, pistas, clips y transcripción) y genera un plan estructurado estrictamente con las herramientas de Sparta Video.
- **Propuestas aplicables en 1 clic**: Tarjetas compactas de propuesta que aplican secuencias de subtítulos Pro, cortes, marcadores, compactado de huecos o ajustes directamente en la línea de tiempo con soporte de Deshacer (`Ctrl + Z`).
- **Acciones rápidas integradas**: Acceso directo desde la barra de entrada a **Video IA**, **Audio / Voz IA** y **Transcripción y limpieza**.

---

### 5. Estudio de Vídeo IA Multi-Escena, Voz IA y Transcripción Whisper

- **Estudio de Vídeo IA (videos largos por escenas)**: Planifica y genera múltiples escenas encadenadas manteniendo continuidad visual (prompt de continuidad global, relación de aspecto, duración por escena y generación en lote) e inserta el resultado automáticamente en la línea de tiempo con marcadores por escena.
- **Estudio de Voz y Audio IA**: Generación de locuciones y pistas de audio mediante proveedores compatibles (como ElevenLabs) listas para añadir a la pista de audio.
- **Transcripción y limpieza local con Whisper**: Ejecución en Web Worker dedicado (`whisper.worker.ts`) con `@huggingface/transformers`, detección de idioma, segmentación gramatical sin palabras huérfanas y detección/recorte automático de silencios.

---

### 6. Proveedores de IA Multimodales y Preferencias

<div align="center">
  <img src="docs/images/preferences-workspace.jpg" width="48%" alt="Preferencias generales de Sparta Video en modo claro" />
  <img src="docs/images/ai-providers-config.png" width="48%" alt="Configuración de proveedores de IA multimodales con Google Veo y logos SVGL" />
</div>

- **Catálogo multimodal con identidades SVGL**: Conecta proveedores de texto, imagen, vídeo y voz en un solo lugar:
  - **Vídeo IA**: Google Veo / Flow API, Fal.ai (Kling, Wan, Luma, Hailuo), Runway Gen-4 y Video Local (ComfyUI / Wan / LTX-Video).
  - **Texto y Razonamiento**: Google Gemini, OpenAI, Anthropic, Groq, Mistral, DeepSeek, OpenRouter y modelos locales (LM Studio / Ollama).
  - **Voz y Audio**: ElevenLabs y motores compatibles.
- **Asignación por tarea**: Elige el modelo específico para Chat, Edición, Vídeo IA, Voz/Audio e Imagen, con prueba de conexión y almacenamiento seguro en el llavero del sistema operativo en escritorio.
- **Preferencias de Apariencia y Almacenamiento**: Tema claro/oscuro, paletas de acento, idioma, autosave y control del espacio usado en almacenamiento local.

---

### 7. Motor de Renderizado y Exportación

- **Perfiles preconfigurados**:
  - `1080p Full HD` (`1920 × 1080`, 30 fps)
  - `1080p Vertical` (`1080 × 1920`, TikTok / Reels / Shorts)
  - `4K Ultra HD` (`3840 × 2160`)
  - `720p HD Rápido` (`1280 × 720`)
  - `Audio Master WAV` (48 kHz estéreo)
- **Ajustes avanzados**: Resolución manual, cadencia (`24`, `30`, `60` fps), tasa de bits y telemetría de progreso en tiempo real.

---

## Atajos de Teclado

| Atajo | Acción |
| :--- | :--- |
| `Espacio` | Reproducir / Pausar secuencia |
| `V` | Herramienta de Selección |
| `C` | Herramienta de Cuchilla (corte en el punto clicado) |
| `S` | Dividir clip activo en la posición del cabezal |
| `M` | Añadir marcador en el cabezal |
| `←` / `→` | Retroceder / Avanzar un fotograma |
| `Shift + ←` / `Shift + →` | Saltar 1 segundo atrás / adelante |
| `Inicio` / `Fin` | Ir al inicio / final de la secuencia |
| `Ctrl + Z` | Deshacer última acción |
| `Ctrl + Shift + Z` / `Ctrl + Y` | Rehacer acción |
| `Ctrl + +` / `Ctrl + -` | Zoom in / Zoom out en la línea de tiempo |
| `Ctrl + 0` | Encajar línea de tiempo al espacio disponible |
| `Supr` / `Backspace` | Eliminar clip o marcador seleccionado |

---

## Arquitectura Técnica

- **Interfaz y Diseño**: React 19, TypeScript, Tailwind CSS v4, **shadcn/ui** y **shadcn AI Elements** con tokens semánticos para modo claro y oscuro.
- **Estado y Persistencia**: Zustand para el motor NLE (pistas, clips, keyframes, marcadores e historial deshacer/rehacer) + IndexedDB para proyectos, versiones, plantillas y medios.
- **Escritorio Nativo**: Tauri v2 (Rust) con almacenamiento seguro de credenciales API y soporte de ejecución sin throttling.
- **Audio y Transcripción Local**: Web Audio API y `@huggingface/transformers` en Web Worker dedicado.
- **Renderizado**: Canvas 2D cuadro a cuadro + MediaRecorder API (WebM/MP4) y exportación WAV PCM.
- **Validación**: TypeScript estricto, Zod para esquemas de operaciones IA/plantillas, ESLint y Vitest.

---

## Instalación y Desarrollo

### Requisitos previos
- **Node.js** v20 o superior
- **npm** v10 o superior
- Para compilar escritorio: **Rust** + toolchain de **Tauri v2**

### Comandos principales

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar en Modo Web (navegador)
npm run dev

# 3. Ejecutar en Modo Escritorio (Tauri v2)
npm run tauri:dev

# 4. Compilar instalador de escritorio para Windows
npm run tauri:build

# 5. Verificar tipos, linter y pruebas
npx tsc --noEmit
npm run lint
npm test

# 6. Compilar versión web de producción
npm run build
```

---

<div align="center">
  <sub>Sparta Video — Edición no lineal moderna con flujos reales de IA local y en la nube.</sub>
</div>
