import { useMemo, useState } from 'react'
import { MessageSquare, MoreHorizontal, Plus, Search, Trash2, X } from 'lucide-react'
import { t } from '../../../shared/i18n/locale'
import { formatRelativeTime } from '../../../shared/lib/format-time'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { ActionMenu } from './ActionMenu'
import type { ChatThread } from '../services/ai-chat-threads'

interface ChatHistoryDrawerProps {
  threads: ChatThread[]
  activeThreadId: string
  canCreateNew: boolean
  onSelectThread: (threadId: string) => void
  onNewThread: () => void
  onDeleteThread: (threadId: string) => void
  onClose: () => void
}

export function ChatHistoryDrawer({
  threads,
  activeThreadId,
  canCreateNew,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  onClose,
}: ChatHistoryDrawerProps) {
  const [query, setQuery] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<ChatThread | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    if (!q) return threads
    return threads.filter(
      (thread) =>
        thread.title.toLocaleLowerCase().includes(q) ||
        thread.messages.some((m) => m.content.toLocaleLowerCase().includes(q)),
    )
  }, [threads, query])

  const confirmDelete = () => {
    if (!deleteTarget) return
    onDeleteThread(deleteTarget.id)
    setDeleteTarget(null)
  }

  return (
    <>
      <section
        className="absolute inset-0 z-20 flex flex-col bg-card text-foreground"
        aria-label={t('Historial de chats', 'Chat history')}
      >
        <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-md border border-primary/25 bg-primary/12 text-primary">
              <MessageSquare size={13} />
            </span>
            <strong className="text-xs font-semibold text-foreground">{t('Chats', 'Chats')}</strong>
            <Badge variant="secondary" className="font-mono text-[9.5px]">
              {threads.length}
            </Badge>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="primary"
              size="xs"
              disabled={!canCreateNew}
              title={
                canCreateNew
                  ? t('Crear un nuevo chat', 'Start a new chat')
                  : t('Ya estás en un chat vacío. Escribe un mensaje primero.', 'Already in an empty chat. Send a message first.')
              }
              onClick={() => {
                onNewThread()
                onClose()
              }}
              className="gap-1 rounded-lg"
            >
              <Plus size={12} />
              {t('Nuevo', 'New')}
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('Cerrar historial', 'Close history')}>
              <X size={14} />
            </Button>
          </div>
        </header>

        <div className="border-b border-border/70 p-2.5">
          <div className="relative">
            <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Buscar conversaciones…', 'Search chats…')}
              className="h-7 rounded-lg pl-7 font-sans text-[11px]"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-[11px] leading-relaxed text-muted-foreground">
              {threads.length === 0
                ? t('Aún no hay conversaciones guardadas. Envía un mensaje para crear la primera.', 'No saved chats yet. Send a message to create your first one.')
                : t('No se encontraron conversaciones.', 'No chats found.')}
            </p>
          ) : (
            filtered.map((thread) => {
              const isActive = thread.id === activeThreadId
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center gap-1.5 rounded-xl border px-2.5 py-2 transition-colors ${
                    isActive
                      ? 'border-primary/35 bg-primary/10'
                      : 'border-transparent hover:border-border/70 hover:bg-secondary/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(thread.id)
                      onClose()
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`truncate text-[11.5px] font-medium ${isActive ? 'text-primary font-semibold' : 'text-foreground'}`}>
                        {thread.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span>{thread.messages.length} {thread.messages.length === 1 ? t('msg', 'msg') : t('msgs', 'msgs')}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(thread.updatedAt)}</span>
                    </div>
                  </button>

                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <ActionMenu
                      label={t('Opciones del chat', 'Chat options')}
                      triggerClass="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                      items={[
                        {
                          label: t('Abrir conversación', 'Open chat'),
                          icon: MessageSquare,
                          onSelect: () => {
                            onSelectThread(thread.id)
                            onClose()
                          },
                        },
                        { separator: true },
                        {
                          label: t('Eliminar chat', 'Delete chat'),
                          icon: Trash2,
                          destructive: true,
                          onSelect: () => setDeleteTarget(thread),
                        },
                      ]}
                    >
                      <MoreHorizontal size={14} />
                    </ActionMenu>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </section>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <DialogContent className="z-[135] max-w-sm border-border bg-card p-0 text-foreground" overlayClassName="z-[134] bg-black/55 backdrop-blur-xs">
          <DialogHeader className="px-5 py-4">
            <DialogTitle className="text-sm font-semibold text-foreground">
              {t('¿Eliminar conversación?', 'Delete conversation?')}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t(
                `Se eliminará "${deleteTarget?.title ?? ''}" y sus mensajes de este equipo. Esta acción no se puede deshacer.`,
                `"${deleteTarget?.title ?? ''}" and its messages will be removed from this device. This action cannot be undone.`,
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="justify-end gap-2 px-5 py-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDeleteTarget(null)} className="rounded-lg">
              {t('Cancelar', 'Cancel')}
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={confirmDelete} className="gap-1.5 rounded-lg">
              <Trash2 size={12} />
              {t('Eliminar', 'Delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
