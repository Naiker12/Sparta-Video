import { Plus, Upload, Zap } from 'lucide-react'
import { t } from '../../../shared/i18n/locale'
import { Button } from '../../../shared/ui/button'
import { Card, CardContent } from '../../../shared/ui/card'

interface EmptyHomeProps {
  onNewProject: () => void
  onOpenProjectFile: () => void
}

export function EmptyHome({ onNewProject, onOpenProjectFile }: EmptyHomeProps) {
  return (
    <Card className="border-dashed border-border/80 bg-card/50 shadow-none">
      <CardContent className="flex flex-col items-center justify-center p-12 text-center">
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/12 text-primary shadow-inner">
          <Zap size={28} />
        </div>

        <h3 className="mb-1 text-base font-semibold text-foreground">
          {t('Crea tu primer video con Sparta', 'Create your first video with Sparta')}
        </h3>
        <p className="mb-6 max-w-sm text-xs leading-relaxed text-muted-foreground">
          {t(
            'Empieza un proyecto en blanco, importa un archivo .sparta o utiliza nuestras plantillas prediseñadas para automatizar tu contenido.',
            'Start a blank project, import a .sparta file, or use our predesigned templates to automate your content.',
          )}
        </p>

        <div className="flex items-center gap-3">
          <Button type="button" variant="primary" size="lg" onClick={onNewProject} className="gap-2 rounded-xl">
            <Plus size={15} />
            <span>{t('Nuevo proyecto', 'New project')}</span>
          </Button>
          <Button type="button" variant="outline" size="lg" onClick={onOpenProjectFile} className="gap-2 rounded-xl">
            <Upload size={14} />
            <span>{t('Abrir .sparta', 'Open .sparta')}</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
