import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GripHorizontal, GripVertical, Plus, Trash2 } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import Menu from './Menu'

const clamp = (v, a, b) => Math.max(a, Math.min(v, b))

// Controles da tabela: "+" na borda direita e na de baixo, e uma alça por coluna
// e por linha com inserir/excluir. Seguem o mouse; no toque, a célula do cursor.
export default function TableControls({ editor }) {
  const { t } = useLang()
  const cell = useRef(null)
  const hover = useRef(false)
  const layer = useRef(null)
  const [box, setBox] = useState(null)
  const [menu, setMenu] = useState(null) // { kind: 'col' | 'row', x, y }
  const menuRef = useRef(null)
  menuRef.current = menu

  const measure = useCallback(() => {
    const td = cell.current
    const wrap = td?.isConnected && td.closest('.tableWrapper')
    if (!wrap || !editor.isEditable || editor.view.dom.classList.contains('reordering')) return setBox(null)
    const w = wrap.getBoundingClientRect(), c = td.getBoundingClientRect(), tb = wrap.querySelector('table').getBoundingClientRect()
    const right = Math.min(w.right, tb.right)
    setBox({
      left: w.left, top: w.top, right, bottom: tb.bottom, width: right - w.left, height: tb.bottom - w.top,
      // coluna rolada para fora da área visível não mostra alça
      col: c.right > w.left + 12 && c.left < w.right - 12 ? (Math.max(c.left, w.left) + Math.min(c.right, w.right)) / 2 : null,
      row: (c.top + c.bottom) / 2,
    })
  }, [editor])

  useEffect(() => {
    const dom = editor.view.dom
    let raf = 0
    let timer = 0
    const soon = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(measure) }
    const fromSelection = () => {
      if (menuRef.current || hover.current) return soon()
      const { node } = editor.view.domAtPos(editor.state.selection.from)
      cell.current = editor.isFocused ? (node.nodeType === 1 ? node : node.parentElement)?.closest('td, th') || null : null
      soon()
    }
    const onMove = (e) => {
      if (menuRef.current || e.pointerType === 'touch' || e.buttons) return
      const td = e.target.closest?.('td, th')
      if (td && dom.contains(td)) {
        clearTimeout(timer)
        timer = 0
        hover.current = true
        if (td !== cell.current) { cell.current = td; soon() }
      } else if (layer.current?.contains(e.target)) {
        clearTimeout(timer)
        timer = 0
      } else if (hover.current && !timer) {
        // folga para o mouse atravessar da célula até um botão
        timer = setTimeout(() => { timer = 0; hover.current = false; fromSelection() }, 260)
      }
    }
    document.addEventListener('pointermove', onMove)
    window.addEventListener('scroll', soon, true)
    window.addEventListener('resize', soon)
    editor.on('transaction', fromSelection)
    editor.on('focus', fromSelection)
    editor.on('blur', fromSelection)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(timer)
      document.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', soon, true)
      window.removeEventListener('resize', soon)
      editor.off('transaction', fromSelection)
      editor.off('focus', fromSelection)
      editor.off('blur', fromSelection)
    }
  }, [editor, measure])

  const td = cell.current
  const table = td?.closest('table')
  if (!box || !table) return null // a célula pode ter acabado de ser excluída

  const rows = table.rows
  const r = td.parentElement.rowIndex
  const header = r === 0 && [...rows[0].cells].every((c) => c.tagName === 'TH')
  const on = (target) => editor.chain().focus(null, { scrollIntoView: false }).setTextSelection(editor.view.posAtDOM(target, 0) + 1)

  // aplica e faz as células novas aparecerem
  const run = (target, fn) => {
    const old = new Set(table.querySelectorAll('td, th'))
    const i = [...editor.view.dom.querySelectorAll('table')].indexOf(table)
    fn(on(target)).run()
    setMenu(null)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const now = editor.view.dom.querySelectorAll('table')[i]
    const fresh = [...(now?.querySelectorAll('td, th') || [])].filter((c) => !old.has(c))
    if (fresh.length < old.size) fresh.forEach((c) => c.animate([{ opacity: 0, backgroundColor: 'var(--accent-soft)' }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }))
  }
  const delRow = (c) => {
    if (rows.length === 1) return c.deleteTable()
    // sem cabeçalho a tabela deixaria de ser uma tabela em Markdown: a próxima linha assume
    return header ? c.deleteRow().toggleHeaderRow() : c.deleteRow()
  }
  const delCol = (c) => (rows[0].cells.length === 1 ? c.deleteTable() : c.deleteColumn())

  const hold = (e) => e.preventDefault() // não tira o cursor do texto
  const openMenu = (kind) => (e) => {
    const b = e.currentTarget.getBoundingClientRect()
    setMenu(menu?.kind === kind ? null : { kind, x: b.left, y: b.bottom + 6 })
  }
  const items = menu?.kind === 'col'
    ? [
        [ArrowLeft, 'table.colBefore', (c) => c.addColumnBefore()],
        [ArrowRight, 'table.colAfter', (c) => c.addColumnAfter()],
        [Trash2, 'table.colDelete', delCol, true],
      ]
    : [
        !header && [ArrowUp, 'table.rowBefore', (c) => c.addRowBefore()],
        [ArrowDown, 'table.rowAfter', (c) => c.addRowAfter()],
        [Trash2, 'table.rowDelete', delRow, true],
      ].filter(Boolean)

  return createPortal(
    <>
      <div ref={layer} className="table-ctl" onMouseDown={hold}>
        <button type="button" className="table-add col" title={t('table.addCol')} aria-label={t('table.addCol')}
          style={{ left: box.right + 5, top: box.top, height: box.height }}
          onClick={() => run(rows[0].cells[rows[0].cells.length - 1], (c) => c.addColumnAfter())}>
          <Plus size={13} />
        </button>
        <button type="button" className="table-add row" title={t('table.addRow')} aria-label={t('table.addRow')}
          style={{ left: box.left, top: box.bottom + 5, width: box.width }}
          onClick={() => run(rows[rows.length - 1].cells[0], (c) => c.addRowAfter())}>
          <Plus size={13} />
        </button>
        {box.col != null && (
          <button type="button" className={'table-grip col' + (menu?.kind === 'col' ? ' on' : '')} title={t('table.col')} aria-label={t('table.col')}
            style={{ left: clamp(box.col, box.left + 14, box.right - 14), top: box.top }} onClick={openMenu('col')}>
            <GripHorizontal size={13} />
          </button>
        )}
        <button type="button" className={'table-grip row' + (menu?.kind === 'row' ? ' on' : '')} title={t('table.row')} aria-label={t('table.row')}
          style={{ left: box.left, top: box.row }} onClick={openMenu('row')}>
          <GripVertical size={13} />
        </button>
      </div>
      {menu && (
        <Menu key={menu.kind} x={menu.x} y={menu.y} className="block-menu" onClose={() => setMenu(null)}>
          {items.map(([Icon, k, fn, danger]) => (
            <button key={k} className={danger ? 'danger' : ''} onMouseDown={hold} onClick={() => run(td, fn)}>
              <Icon size={14} /> {t(k)}
            </button>
          ))}
          <div className="block-menu-sep" />
          <button className="danger" onMouseDown={hold} onClick={() => run(td, (c) => c.deleteTable())}>
            <Trash2 size={14} /> {t('table.delete')}
          </button>
        </Menu>
      )}
    </>,
    document.body,
  )
}
