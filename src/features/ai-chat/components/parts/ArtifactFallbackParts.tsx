import { memo } from 'react'
import { Badge } from '../../../../shared/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '../../../../shared/ui/card'
import type { ScenePlanPartData } from '../../types'

export const ScenePlanCard = memo(function ScenePlanCard({ part }: { part: ScenePlanPartData }) {
  return (
    <Card className="mt-2 border-border/70 bg-secondary/20">
      <CardHeader className="pb-1 pt-2.5">
        <CardTitle className="flex items-center justify-between text-[11.5px]">
          <span>{part.title}</span>
          <Badge variant="secondary" className="text-[9px]">
            {part.scenes.length}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="pb-2.5 pt-0 text-[10.5px] text-muted-foreground">
        {part.scenes.map((scene) => (
          <div key={scene.scene_id} className="truncate">
            {scene.index + 1}. {scene.title}
          </div>
        ))}
      </CardContent>
    </Card>
  )
})
