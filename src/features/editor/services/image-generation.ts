import { invoke, isTauri } from '@tauri-apps/api/core'
import { getSessionKey, type ProviderProfile } from './ai-provider-registry'

export type ImageAspectRatio = '16:9' | '9:16' | '1:1'

function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}

/**
 * Generates a real image using Google Imagen 3, Gemini Native Image Generation, or OpenAI Images API.
 */
export async function generateAIImage(input: {
  profile: ProviderProfile
  modelId: string
  prompt: string
  aspectRatio: ImageAspectRatio
  signal?: AbortSignal
}): Promise<{ blob: Blob; mimeType: string; extension: 'png' | 'jpg' }> {
  const { profile, modelId, prompt, aspectRatio, signal } = input

  // Desktop (Tauri): route through Rust so WebView CSP never blocks provider APIs and keys stay in keyring.
  if (isTauri()) {
    const native = await invoke<{ dataBase64: string; mimeType: string; extension: string }>('generate_ai_image', {
      request: {
        profileId: profile.id,
        kind: profile.kind,
        baseUrl: profile.baseUrl,
        modelId,
        prompt,
        aspectRatio,
      },
    })
    return {
      blob: base64ToBlob(native.dataBase64, native.mimeType),
      mimeType: native.mimeType,
      extension: native.extension === 'jpg' ? 'jpg' : 'png',
    }
  }

  const base = profile.baseUrl.replace(/\/+$/, '')
  const apiKey = getSessionKey(profile.id)

  // 1. Google Gemini / Imagen 3
  if (profile.kind === 'gemini') {
    if (!apiKey) {
      throw new Error('Introduce tu clave API de Google Gemini en Preferencias → IA y Proveedores.')
    }

    // 1a. Google Imagen 3 (:predict)
    if (/imagen/i.test(modelId)) {
      const endpoint = `${base}/models/${encodeURIComponent(modelId)}:predict`
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio,
          },
        }),
        signal: signal ?? AbortSignal.timeout(90_000),
      })
      const body = await response.json().catch(() => null) as {
        predictions?: Array<{ bytesBase64Encoded?: string; mimeType?: string }>
        error?: { message?: string }
      } | null
      if (!response.ok) {
        throw new Error(body?.error?.message || `Google Imagen respondió con HTTP ${response.status}.`)
      }
      const pred = body?.predictions?.[0]
      if (!pred?.bytesBase64Encoded) {
        throw new Error('Google Imagen no devolvió ninguna imagen.')
      }
      const mimeType = pred.mimeType || 'image/png'
      return {
        blob: base64ToBlob(pred.bytesBase64Encoded, mimeType),
        mimeType,
        extension: mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png',
      }
    }

    // 1b. Gemini Native Image Generation (:generateContent with responseModalities: ['TEXT', 'IMAGE'])
    const endpoint = `${base}/models/${encodeURIComponent(modelId)}:generateContent`
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: { aspectRatio },
        },
      }),
      signal: signal ?? AbortSignal.timeout(90_000),
    })
    const body = await response.json().catch(() => null) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string }
          }>
        }
      }>
      error?: { message?: string }
    } | null
    if (!response.ok) {
      throw new Error(body?.error?.message || `Gemini Image respondió con HTTP ${response.status}.`)
    }
    const inline = body?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData
    if (!inline?.data) {
      throw new Error('Gemini no devolvió una imagen en la respuesta.')
    }
    const mimeType = inline.mimeType || 'image/png'
    return {
      blob: base64ToBlob(inline.data, mimeType),
      mimeType,
      extension: mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png',
    }
  }

  // 1c. Pollinations (Free FLUX, works in Web & Tauri)
  if (profile.kind === 'pollinations') {
    const [w, h] = aspectRatio === '9:16' ? [768, 1344] : aspectRatio === '16:9' ? [1344, 768] : [1024, 1024]
    const seed = Math.floor(Math.random() * 999_999)
    const url = `${base}/prompt/${encodeURIComponent(prompt)}?model=${encodeURIComponent(modelId)}&width=${w}&height=${h}&nologo=true&seed=${seed}`
    const response = await fetch(url, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      signal: signal ?? AbortSignal.timeout(90_000),
    })
    if (!response.ok) {
      throw new Error(`Pollinations respondió con HTTP ${response.status}.`)
    }
    const blob = await response.blob()
    const mimeType = blob.type || 'image/jpeg'
    return {
      blob,
      mimeType,
      extension: mimeType.includes('png') ? 'png' : 'jpg',
    }
  }

  // 2. OpenAI / OpenAI-compatible Images API
  if (profile.kind === 'openai' || profile.kind === 'compatible') {
    const size = aspectRatio === '9:16' ? '1024x1792' : aspectRatio === '16:9' ? '1792x1024' : '1024x1024'
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    const response = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelId,
        prompt,
        n: 1,
        size,
        response_format: 'b64_json',
      }),
      signal: signal ?? AbortSignal.timeout(90_000),
    })
    const body = await response.json().catch(() => null) as {
      data?: Array<{ b64_json?: string; url?: string }>
      error?: { message?: string }
    } | null
    if (!response.ok) {
      throw new Error(body?.error?.message || `El motor de imágenes respondió con HTTP ${response.status}.`)
    }
    const item = body?.data?.[0]
    if (item?.b64_json) {
      return { blob: base64ToBlob(item.b64_json, 'image/png'), mimeType: 'image/png', extension: 'png' }
    }
    if (item?.url) {
      const imgRes = await fetch(item.url, { signal })
      const blob = await imgRes.blob()
      return { blob, mimeType: blob.type || 'image/png', extension: 'png' }
    }
    throw new Error('El proveedor no devolvió datos de imagen.')
  }

  throw new Error(`El proveedor "${profile.name}" no admite generación directa de imágenes.`)
}
