# Sparta Video

> Editor de vídeo no lineal (NLE) profesional para **Windows (Tauri v2 / Rust)** y **Web**, construido con **React 19**, **TypeScript**, **Vite 8**, **Zustand** y **shadcn/ui** + **shadcn AI Elements (`base-rhea`)**. Combina edición multipista en tiempo real con un estudio completo de producción con IA dentro del chat (`guion → imágenes → aprobación / video IA → voz TTS → subtítulos → timeline`), arquitectura ligera de memoria y transcripción local con Whisper.

![Vista general de Sparta Video](docs/images/sparta-editor-overview.png)

---

## Tabla de Contenidos

- [Visión General](#visión-general)
- [Modos de Ejecución: Escritorio vs Web](#modos-de-ejecución-escritorio-vs-web)
- [Funcionalidades Reales](#funcionalidades-reales)
  - [1. Inicio, Proyectos, Versiones y Tema Claro por Defecto](#1-inicio-proyectos-versiones-y-tema-claro-por-defecto)
  - [2. Editor Multipista, Monitor de Programa y Media Offline](#2-editor-multipista-monitor-de-programa-y-media-offline)
  - [3. Galería de Plantillas con Previsualización Real](#3-galería-de-plantillas-con-previsualización-real)
  - [4. Sparta AI: Producción Completa en el Chat y Subagentes en Vivo](#4-sparta-ai-producción-completa-en-el-chat-y-subagentes-en-vivo)
  - [5. Estudio de Vídeo IA, Voz TTS Real y Transcripción Whisper](#5-estudio-de-vídeo-ia-voz-tts-real-y-transcripción-whisper)
  - [6. Proveedores de IA Multimodales (Gratis y Pro) y Preferencias](#6-proveedores-de-ia-multimodales-gratis-y-pro-y-preferencias)
  - [7. Motor de Renderizado y Exportación](#7-motor-de-renderizado-y-exportación)
- [Atajos de Teclado](#atajos-de-teclado)
- [Arquitectura Técnica y Presupuesto de Memoria](#arquitectura-técnica-y-presupuesto-de-memoria)
- [Instalación y Desarrollo](#instalación-y-desarrollo)

---

## Visión General

Sparta Video ofrece un espacio de trabajo limpio en **modo claro por defecto** —con cambio instantáneo a modo oscuro y paletas de acento personalizables— diseñado para crear vídeo vertical (`9:16`), horizontal (`16:9`), cuadrado (`1:1`) o panorámico (`21:9`) sin fricción.

- **Privacidad y almacenamiento local**: proyectos, medios e historiales de chat viven localmente en el equipo (IndexedDB + disco en escritorio y llavero de Windows para las API keys).
- **Aislamiento estricto por proyecto**: cada proyecto mantiene sus propios hilos de chat y memoria persistente vinculados a su `projectId` (un proyecto nuevo nunca hereda el chat de otro).

---

## Modos de Ejecución: Escritorio vs Web

| Modo Escritorio (Tauri v2 / Rust) | Modo Web (Navegador) |
| :--- | :--- |
| Comando: `npm run tauri:dev` | Comando: `npm run dev` |
| Streaming nativo por Tauri `Channel<AgentEvent>` (deltas agrupados cada 45 ms). | Acceso inmediato desde Chrome, Edge o navegador moderno. |
| Miniaturas 256 px, waveforms WAV y caché LRU (2 GB) generadas en Rust en disco. | Almacenamiento local rápido en IndexedDB del navegador. |
| Claves API guardadas en el llavero de Windows (`keyring`). | Claves en sesión sin persistencia insegura en `localStorage`. |
| Detección nativa de archivos eliminados del PC (`Media Offline`). | Protección de salida (`beforeunload`) y Screen Wake Lock al exportar. |

---

## Funcionalidades Reales

### 1. Inicio, Proyectos, Versiones y Tema Claro por Defecto

- **Tema Claro al iniciar**: arranca en tema claro sin destellos oscuros, con selector rápido Sol/Luna y paletas configurables en Preferencias.
- **Gestor de Proyectos Local**: creación rápida por relación de aspecto (`16:9`, `9:16`, `1:1`, `21:9`), búsqueda, duplicado, fijado, papelera con restauración y exportación/importación de paquetes `.sparta` / `.spartapack`.
- **Historial de Versiones**: snapshots de seguridad para restaurar estados anteriores del proyecto en cualquier momento.

---

### 2. Editor Multipista, Monitor de Programa y Media Offline

- **Línea de tiempo multipista**: pistas de vídeo, audio, capas de ajuste y subtítulos IA con herramienta de selección (`V`), cuchilla (`C`), división en cabezal (`S`), fotograma congelado (`F`), marcadores (`M`), imán (snapping), multi-selección (`Ctrl + A` → `Supr` elimina todos los clips seleccionados en una acción deshacible) y zoom.
- **Monitor de Programa WYSIWYG**: ajuste automático (`Fit`), zoom (`50%`, `100%`, `200%`), scrubber con código de tiempo interactivo, navegación entre marcadores y arrastre directo de subtítulos sobre el lienzo.
- **Detección automática de archivos eliminados del PC (*Media Offline*)**: al abrir un proyecto o volver a la ventana en escritorio, Rust verifica los `sourcePath` locales y señala inmediatamente en **Medios** (con botón **Revincular**), **Timeline** y **Visor** cualquier archivo movido o eliminado.
- **Subtítulos Dinámicos Pro**: estilos integrados (*Hormozi Karaoke*, *Pop Pill*, *Cine Subtítulo*, *Impact Hook*, *Lower Thirds*) con sincronización global de pista.
- **Inspector de Propiedades**: control de transformación, opacidad, recorte, velocidad, efectos/LUTs, texto, audio y calibración de subtítulos.

---

### 3. Galería de Plantillas con Previsualización Real

![Galería de Plantillas de Sparta Video](docs/images/templates-gallery.png)

- **Filtros por categoría y formato**: explora plantillas oficiales y personalizadas filtrando por categoría (`Stickman`, `Redes Sociales`, `YouTube`, `Negocios`, `Educación`, `Cinemática`) y formato (`9:16`, `16:9`, `1:1`, `21:9`).
- **Previsualización real con YouTube / Shorts y MP4**: las plantillas admiten enlaces reales (`previewVideoUrl`) reproducibles al pasar el cursor.
- **Guardar proyecto como plantilla**: convierte cualquier secuencia propia en una plantilla reutilizable.

---

### 4. Sparta AI: Producción Completa en el Chat y Subagentes en Vivo

![Chat unificado de Sparta AI](docs/images/sparta-ai-chat.png)

- **shadcn/ui AI Elements (`base-rhea`)**: todos los pasos del agente (`Reasoning`, `Subagent`, `Tool`, `Queue`, `Plan`) se renderizan sobre **`Trace`** sin cajas pesadas, con `ChevronRight` rotatorio, shimmer puro CSS y `Confirmation` como ítem interactivo fuera del trazo.
- **Pensamiento real en vivo**: activa `thinkingConfig: { includeThoughts: true }` en Gemini 2.5 / 3 para mostrar el razonamiento real fluyendo en una burbuja suave con cursor parpadeante (`▍`) que permanece visible al terminar.
- **Flujo de producción por etapas con tu aprobación**:
  1. **Guion editable (`ScriptCard`)**: edición por escena, contador de palabras/duración y **pre-vuelo** con toggles (`Imágenes`, `Voz` + selector `Kore`/`Puck`/`Charon`/`Aoede`/`Fenrir`, `Subtítulos`, `Música`).
  2. **Storyboard de imágenes (`ImageGrid` `2×2`)**: generación escena por escena con animación aurora/burbujas, revelado progresivo `blur → nítido`, consistencia visual automática (`reference_image_paths` desde disco en Rust), reintento individual o en lote con pausa cortés y **compuerta de aprobación** (*«Animar a Video IA»* o *«Aprobar y montar»*).
  3. **Ventana flotante de Subagentes IA**: monitor compacto (`308px`) que se abre automáticamente al producir, mostrando **Director · Visual · Voz · Montador** con logo y modelo real, tira de escenas en vivo, botón **Minimizar** a píldora flotante, **Detener** y **Reproducir**.
  4. **Audio y Timeline (`AudioCard` + `TimelineDiffCard`)**: waveform real calculada en Rust (o decodificada con `AudioContext`), sincronización proporcional de la duración de escenas y subtítulos al audio real generado, y acciones directas **Reproducir**, **Exportar** y **Deshacer**.
- **Acciones limpias y lista virtualizada**: botones solo icono con tooltip en cada mensaje, lista virtualizada (`@tanstack/react-virtual`) y paginación en IndexedDB (mensajes `< 10 KB` incluso con decenas de imágenes).

---

### 5. Estudio de Vídeo IA, Voz TTS Real y Transcripción Whisper

- **Estudio de Vídeo IA Multi-Escena**: generación nativa en Rust (sin exponer llaves en el WebView) con **Google Veo**, **Fal.ai (Kling, Wan, Luma, Hailuo)**, **Runway Gen-4** y **Video Local (ComfyUI / Wan / LTX)**; cada escena aprobada del chat se puede enviar en 1 clic con **Animar a Video IA**.
- **Voz TTS y Música IA**: generación nativa en Rust con **Gemini TTS** (conversión automática de PCM crudo a WAV con cabecera RIFF de 44 bytes), **ElevenLabs** y **Google Lyria 2/3**, con ducking automático de música bajo la narración.
- **Transcripción y limpieza local con Whisper**: Web Worker dedicado (`whisper.worker.ts`) con `@huggingface/transformers`, detección de idioma, segmentación limpia y recorte automático de silencios.

---

### 6. Proveedores de IA Multimodales (Gratis y Pro) y Preferencias

<div align="center">
  <img src="docs/images/preferences-workspace.png" width="48%" alt="Preferencias generales y almacenamiento LRU de Sparta Video" />
  <img src="docs/images/ai-providers-config.png" width="48%" alt="Catálogo multimodal de proveedores de IA en Sparta Video" />
</div>

- **Catálogo multimodal con logos SVGL y selectores con buscador**:
  - **Todo-en-uno**: **Google (Gemini)** — Texto, Nano Banana (`1 / 2 / Pro`), Gemini TTS, Lyria (Música) y Veo (Vídeo) con una sola API key.
  - **Imágenes gratis sin tarjeta**: **Pollinations (Gratis · FLUX)** (sin API key), **Cloudflare Workers AI (Gratis diario)** y **Hugging Face (FLUX.1 Schnell / SDXL)**.
  - **Multimodal y Texto**: **OpenRouter** (texto + generación nativa de imágenes), **OpenAI** (`GPT` + `gpt-image-1`), **Anthropic · Claude**, **Groq**, **Mistral**, **DeepSeek** e **IA Local (LM Studio / Ollama)**.
  - **Vídeo y Voz dedicados**: **Fal.ai**, **Runway Gen-4**, **Video Local** y **ElevenLabs**.
- **Asignación por tarea con respaldo automático**: elige modelo principal y respaldo por tarea (`Guion`, `Imágenes`, `Video`, `Voz`, `Música`), fija asignaciones (`pinned`) y prueba cada modelo directamente desde Preferencias.
- **Caché de medios LRU (2 GB)**: panel en Preferencias con tamaño real en disco y botón para limpiar miniaturas/proxies.

---

### 7. Motor de Renderizado y Exportación

- **Perfiles preconfigurados**: `1080p Full HD` (`1920 × 1080`), `1080p Vertical` (`1080 × 1920`), `4K Ultra HD` (`3840 × 2160`), `720p HD Rápido` (`1280 × 720`) y `Audio Master WAV` (48 kHz estéreo).
- **Exportación no bloqueante**: barra de progreso en vivo, cancelación real, tarjeta `ExportCard` en el chat y telemetría de rendimiento.

---

## Atajos de Teclado

| Atajo | Acción |
| :--- | :--- |
| `Espacio` | Reproducir / Pausar secuencia |
| `V` / `C` | Herramienta de Selección / Cuchilla |
| `S` / `Ctrl + B` | Dividir clip activo en el cabezal |
| `F` | Insertar fotograma congelado |
| `M` | Añadir marcador en el cabezal |
| `←` / `→` | Retroceder / Avanzar un fotograma |
| `Shift + ←` / `Shift + →` | Saltar 1 segundo atrás / adelante |
| `Inicio` / `Fin` | Ir al inicio / final de la secuencia |
| `Ctrl + A` | Seleccionar todos los clips del timeline |
| `Supr` / `Backspace` | Eliminar todos los clips seleccionados (o marcador activo) |
| `Ctrl + Z` / `Ctrl + Shift + Z` | Deshacer / Rehacer |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | Zoom in / Zoom out / Encajar línea de tiempo |
| `Ctrl + K` / `Ctrl + E` | Paleta de comandos / Exportar vídeo |

---

## Arquitectura Técnica y Presupuesto de Memoria

- **Frontend**: React 19, TypeScript 6, Vite 8, Tailwind CSS v4, **shadcn/ui** + **shadcn AI Elements**, `@tanstack/react-virtual`, Zustand 5 y Zod 4.
- **Backend Nativo (Tauri v2 / Rust Workspace)**:
  - `crates/sparta-core`: tipos compartidos, validación y errores tipados.
  - `crates/sparta-ai`: streaming SSE unificado (`AgentEvent`, `thinkingConfig`), generación de imágenes (Gemini, OpenAI, OpenRouter, Pollinations, Cloudflare, Hugging Face), TTS WAV y vídeo (Veo, Fal, Runway, Local).
  - `crates/sparta-media`: `ThumbService` (256 px con semáforo de concurrencia), `waveform_peaks` binario, detección de escenas/silencios y caché LRU con tope de 2 GB.
- **Presupuesto de memoria**: mensajes tipados por referencia (`< 10 KB` por mensaje con 20+ imágenes), cero base64 en el store, ventana activa de 50 mensajes con paginación en IndexedDB.
- **Calidad verificada**: `38/38` suites Vitest (`224` tests), `14/14` tests Rust en `sparta-ai`, `tsc -b` y ESLint con `0` errores.

---

## Instalación y Desarrollo

### Requisitos previos
- **Node.js** v20 o superior y **npm** v10 o superior
- Para modo escritorio: **Rust** + toolchain de **Tauri v2**

### Comandos principales

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar en Modo Web (navegador)
npm run dev

# 3. Ejecutar en Modo Escritorio (Tauri v2 / Rust)
npm run tauri:dev

# 4. Compilar instalador de escritorio para Windows
npm run tauri:build

# 5. Verificar tipos, linter y pruebas (Frontend + Rust)
npm run build
npm run lint
npm test
cargo test --manifest-path src-tauri/Cargo.toml -p sparta-ai
```

---

<div align="center">
  <sub>Sparta Video — Edición no lineal moderna con flujos reales de IA local y en la nube.</sub>
</div>
