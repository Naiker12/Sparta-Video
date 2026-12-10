import type { ChatPhase } from '../editor/services/ai-chat'

export type { ChatPhase }

export interface SceneSummary {
  scene_id: string
  index: number
  title: string
  duration_ms: number
  visual_prompt: string
  narration: string
}

export interface AgentUsage {
  input_tokens: number
  output_tokens: number
  ms_to_first_token: number
}

export interface ProductionStage {
  id: 'script' | 'images' | 'voice' | 'music' | 'timeline'
  status: 'pending' | 'running' | 'complete' | 'partial' | 'error' | 'skipped' | 'cancelled'
  model?: string
  detail?: string
  elapsedMs?: number
}

export type AgentEvent =
  | { type: 'production_progress'; run_id: string; stages: ProductionStage[]; finished: boolean }
  | { type: 'run_started'; run_id: string }
  | { type: 'phase'; run_id: string; phase: ChatPhase; detail?: string | null }
  | { type: 'reasoning_delta'; run_id: string; text: string }
  | { type: 'text_delta'; run_id: string; text: string }
  | { type: 'script_ready'; run_id: string; script_id: string; scenes: SceneSummary[] }
  | { type: 'image_started'; run_id: string; scene_id: string; w?: number; h?: number; label?: string }
  | {
      type: 'image_ready'
      run_id: string
      scene_id: string
      asset_id: string
      thumb_path: string
      w: number
      h: number
    }
  | { type: 'image_failed'; run_id: string; scene_id: string; error: string; skipped?: boolean }
  | {
      type: 'audio_ready'
      run_id: string
      asset_id: string
      duration_ms: number
      waveform_path: string
      peaks?: number[]
      label?: string
    }
  | {
      type: 'timeline_diff'
      run_id: string
      checkpoint_id: string
      added: number
      removed: number
      changed: number
    }
  | { type: 'tool_started'; run_id: string; call_id: string; name: string }
  | { type: 'tool_progress'; run_id: string; call_id: string; pct: number }
  | {
      type: 'tool_finished'
      run_id: string
      call_id: string
      name: string
      ok: boolean
      arguments?: unknown
    }
  | { type: 'needs_approval'; run_id: string; call_id: string; summary: string }
  | { type: 'run_finished'; run_id: string; finish_reason: string; usage: AgentUsage }
  | { type: 'run_failed'; run_id: string; code: string; error: string }
