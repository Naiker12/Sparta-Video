import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  type ProjectId,
  type ProjectRecord,
  type PersistedProjectState,
  type ProjectWorkspace,
} from '../domain/project.types'
import type { ProjectRepository } from './project-repository'
import { defaultProjectRepository } from '../infrastructure/idb-project-repository'

export type AutosaveStatus = 'saved' | 'saving' | 'unsaved' | 'error'

export interface AutosaveOptions {
  projectId: ProjectId
  getState: () => PersistedProjectState
  getWorkspace?: () => ProjectWorkspace
  repo?: ProjectRepository
  debounceMs?: number
  onStatusChange?: (status: AutosaveStatus) => void
}

export class ProjectAutosave {
  private projectId: ProjectId
  private getState: () => PersistedProjectState
  private getWorkspace?: () => ProjectWorkspace
  private repo: ProjectRepository
  private debounceMs: number
  private onStatusChange?: (status: AutosaveStatus) => void

  private status: AutosaveStatus = 'saved'
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private pendingPromise: Promise<void> | null = null
  private isDestroyed = false
  private dirtyVersion = 0
  private savedVersion = 0

  constructor(options: AutosaveOptions) {
    this.projectId = options.projectId
    this.getState = options.getState
    this.getWorkspace = options.getWorkspace
    this.repo = options.repo ?? defaultProjectRepository
    this.debounceMs = options.debounceMs ?? 600
    this.onStatusChange = options.onStatusChange
  }

  getStatus(): AutosaveStatus {
    return this.status
  }

  private setStatus(status: AutosaveStatus) {
    if (this.status === status) return
    this.status = status
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<AutosaveStatus>('sparta-project-save-status', { detail: status }),
      )
    }
    this.onStatusChange?.(status)
  }

  scheduleSave(): void {
    if (this.isDestroyed) return
    this.dirtyVersion += 1
    this.setStatus('unsaved')

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
    }

    this.debounceTimer = setTimeout(() => {
      void this.performSave()
    }, this.debounceMs)
  }

  async performSave(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }

    if (this.isDestroyed) return

    if (this.pendingPromise) {
      const pending = this.pendingPromise
      await pending
      if (this.pendingPromise === pending) this.pendingPromise = null
      if (this.isDestroyed) return
    }

    // Skip redundant save if no changes were scheduled since last successful save
    if (this.dirtyVersion === this.savedVersion && this.status === 'saved') {
      return
    }

    const targetVersion = this.dirtyVersion
    const currentState = this.getState()

    this.setStatus('saving')

    const saveExecution = async () => {
      try {
        const existing = await this.repo.getProject(this.projectId)
        const now = new Date().toISOString()

        const record: ProjectRecord = {
          id: this.projectId,
          schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
          origin: existing?.origin ?? { kind: 'blank' },
          state: currentState,
          workspace: this.getWorkspace ? this.getWorkspace() : existing?.workspace,
        }

        await this.repo.saveProject(record)
        this.savedVersion = targetVersion
        this.setStatus(this.dirtyVersion === this.savedVersion ? 'saved' : 'unsaved')
      } catch (err) {
        console.error('Autosave error:', err)
        this.setStatus('error')
        throw err
      } finally {
        this.pendingPromise = null
      }
    }

    this.pendingPromise = saveExecution()
    return this.pendingPromise
  }

  async flush(): Promise<void> {
    while (true) {
      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer)
        this.debounceTimer = null
      }

      if (this.pendingPromise) await this.pendingPromise
      if (this.status === 'saved') return

      await this.performSave()
    }
  }

  async stop(): Promise<void> {
    await this.flush()
    this.isDestroyed = true
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.pendingPromise) {
      await this.pendingPromise
    }
  }
}

