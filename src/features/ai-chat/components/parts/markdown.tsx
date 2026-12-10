import { Braces, CheckSquare, ChevronDown, Square } from 'lucide-react'
import { t } from '../../../../shared/i18n/locale'

export function getVisibleAssistantText(content: string, hasStructuredPayload: boolean): string {
  if (!hasStructuredPayload) return content
  return content
    .replace(/```(?:json)?\s*[\s\S]*?\s*```/gi, '')
    .replace(
      /^\s*(?:#{1,4}\s*|\*{1,2})?(?:\d+[.)]?\s*|[\u0030-\u0039]\uFE0F?\u20E3\s*)?(?:bloque\s+json|json\s+(?:actualizado|de\s+propuesta|final)|propuesta\s+json)[^\n]*$/gim,
      '',
    )
    .replace(/(?:^\s*---+\s*$\n?){2,}/gm, '---\n')
    .replace(/(?:^\s*---+\s*$\n?)+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function renderInline(text: string) {
  return text
    .split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g)
    .filter(Boolean)
    .map((part, index) => {
      const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
      if (link) {
        return (
          <a key={index} href={link[2]} target="_blank" rel="noreferrer">
            {link[1]}
          </a>
        )
      }
      if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
      if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
      if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
      return part
    })
}

export function renderAssistantMarkdown(content: string, hasStructuredPayload: boolean) {
  const lines = getVisibleAssistantText(content, hasStructuredPayload).split(/\r?\n/)
  const blocks: {
    type: 'paragraph' | 'heading' | 'list' | 'checklist' | 'code' | 'quote' | 'table' | 'hr'
    text: string
    level?: number
    rows?: string[][]
    checks?: { checked: boolean; text: string }[]
  }[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let checks: { checked: boolean; text: string }[] = []
  let code: string[] | null = null

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  const flushList = () => {
    if (list.length) blocks.push({ type: 'list', text: list.join('\n') })
    list = []
  }
  const flushChecks = () => {
    if (checks.length) blocks.push({ type: 'checklist', text: '', checks })
    checks = []
  }

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]
    if (/^\s*```/.test(line)) {
      flushParagraph()
      flushList()
      flushChecks()
      if (code) {
        blocks.push({ type: 'code', text: code.join('\n') })
        code = null
      } else {
        code = []
      }
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      flushParagraph()
      flushList()
      flushChecks()
      blocks.push({ type: 'hr', text: '' })
      continue
    }
    if (
      line.includes('|') &&
      /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[lineIndex + 1] ?? '')
    ) {
      flushParagraph()
      flushList()
      flushChecks()
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim())
      const rows = [cells(line)]
      lineIndex += 2
      while (lineIndex < lines.length && lines[lineIndex].includes('|') && lines[lineIndex].trim()) {
        rows.push(cells(lines[lineIndex]))
        lineIndex += 1
      }
      lineIndex -= 1
      blocks.push({ type: 'table', text: '', rows })
      continue
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      flushList()
      flushChecks()
      blocks.push({ type: 'heading', text: heading[2], level: Math.min(3, heading[1].length) })
      continue
    }
    const quote = line.match(/^\s*>\s?(.*)$/)
    if (quote) {
      flushParagraph()
      flushList()
      flushChecks()
      blocks.push({ type: 'quote', text: quote[1] })
      continue
    }
    const checkItem = line.match(/^\s*(?:[-*•]\s+)?\[([ xX]?)\]\s+(.+)$/)
    if (checkItem) {
      flushParagraph()
      flushList()
      checks.push({ checked: checkItem[1].toLowerCase() === 'x', text: checkItem[2] })
      continue
    }
    const item = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/)
    if (item) {
      flushParagraph()
      flushChecks()
      list.push(item[1])
      continue
    }
    if (!line.trim()) {
      flushParagraph()
      flushList()
      flushChecks()
      continue
    }
    flushList()
    flushChecks()
    paragraph.push(line.trim())
  }

  flushParagraph()
  flushList()
  flushChecks()
  if (code?.length && !hasStructuredPayload) blocks.push({ type: 'code', text: code.join('\n') })

  return blocks.map((block, index) => {
    if (block.type === 'hr') return <hr className="my-2.5 border-0 border-t border-border/60" key={index} />
    if (block.type === 'heading') {
      return (
        <strong className={`assistant-markdown-heading level-${block.level}`} key={index}>
          {renderInline(block.text)}
        </strong>
      )
    }
    if (block.type === 'checklist') {
      return (
        <ul className="my-1.5 list-none space-y-1 pl-0" key={index}>
          {block.checks?.map((item, itemIndex) => (
            <li key={itemIndex} className="flex items-start gap-1.5 text-[11px] leading-snug">
              {item.checked ? (
                <CheckSquare size={13} className="mt-0.5 shrink-0 text-emerald-400" />
              ) : (
                <Square size={13} className="mt-0.5 shrink-0 text-muted-foreground/75" />
              )}
              <span>{renderInline(item.text)}</span>
            </li>
          ))}
        </ul>
      )
    }
    if (block.type === 'list') {
      return (
        <ul key={index}>
          {block.text.split('\n').map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item)}</li>
          ))}
        </ul>
      )
    }
    if (block.type === 'quote') return <blockquote key={index}>{renderInline(block.text)}</blockquote>
    if (block.type === 'table') {
      return (
        <div className="assistant-table-scroller" key={index}>
          <table>
            <thead>
              <tr>
                {block.rows?.[0]?.map((cell, cellIndex) => (
                  <th key={cellIndex}>{renderInline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows?.slice(1).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {block.rows?.[0]?.map((_, cellIndex) => (
                    <td key={cellIndex}>{renderInline(row[cellIndex] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    if (block.type === 'code') {
      return (
        <details className="assistant-code-details" key={index}>
          <summary>
            <span>
              <Braces size={13} /> {t('Ver detalles técnicos', 'View technical details')}{' '}
              <span className="assistant-code-language">{/^\s*(?:\{|\[)/.test(block.text) ? 'JSON' : 'CODE'}</span>
            </span>
            <ChevronDown size={13} />
          </summary>
          <pre>
            <code>{block.text}</code>
          </pre>
        </details>
      )
    }
    return <p key={index}>{renderInline(block.text)}</p>
  })
}
