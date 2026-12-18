import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  DndContext, DragOverlay, MeasuringStrategy, MouseSensor, TouchSensor, useSensor, useSensors, closestCenter,
} from '@dnd-kit/core'
import { SortableContext, useSortable, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Home, CalendarCheck, Plus, FileText, Trash2, Bot, Search, ChevronRight, Share2 } from 'lucide-react'
import ConfirmDialog from './ConfirmDialog'
import ShareDialog from './ShareDialog'
import PinwheelIcon from './PinwheelIcon'
import Menu from './Menu'
import DiaryNav from './DiaryNav'
import UserMenu from './UserMenu'
import { useLang } from '../context/LanguageContext'
import { clickFeedback, react } from '../lib/clickFeedback'
import { toast } from '../lib/toast'
import { buildTree, flattenTree, getChildCount, removeChildrenOf, getProjection } from '../lib/tree'

const INDENT = 16 // px de indentação por nível
const DROP = { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
// só rola a lista bem perto da borda (o padrão, 20%, puxava a lista sozinho)
const AUTO_SCROLL = { threshold: { x: 0, y: 0.08 }, acceleration: 6 }
const MEASURING = { droppable: { strategy: MeasuringStrategy.Always } }

function NoteItem({ n, depth = 0, hasChildren = false, collapsed = false, onToggleCollapse, onAddChild, ghostDepth, hidden = false, fresh = false, onContextMenu, onDelete }) {
  const { t } = useLang()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: n.id, disabled: hidden })
  const [dx, setDx] = useState(0)
  const [open, setOpen] = useState(false)
  const live = useRef(false)
  const sx = useRef(0), sy = useRef(0), swiping = useRef(false)

  // enquanto o dnd-kit estiver reordenando, zera o swipe pra não encolher o item
  useEffect(() => {
    if (isDragging) {
      swiping.current = false
      live.current = false
      setDx(0)
      setOpen(false)
    }
  }, [isDragging])

  const onTouchStart = (e) => {
    listeners?.onTouchStart?.(e) // mantém o drag de reordenar (TouchSensor)
    const t = e.touches[0]
    sx.current = t.clientX; sy.current = t.clientY; swiping.current = false
  }
  const onTouchMove = (e) => {
    if (isDragging) return // reordenando -> não interpreta como swipe
    const t = e.touches[0]
    const ddx = t.clientX - sx.current, ddy = t.clientY - sy.current
    if (!swiping.current) {
      // só vira swipe se o gesto for claramente horizontal
      if (Math.abs(ddx) > 12 && Math.abs(ddx) > Math.abs(ddy) * 1.6) swiping.current = true
      else return
    }
    live.current = true
    const base = open ? -72 : 0
    setDx(Math.max(-86, Math.min(0, base + ddx)))
  }
  const onTouchEnd = () => {
    if (!swiping.current) return
    live.current = false
    const willOpen = dx < -36
    setOpen(willOpen)
    setDx(willOpen ? -72 : 0)
    swiping.current = false
  }

  const revealed = !isDragging && (open || dx < -2)
  const reveal = -dx // 0..72 -> quanto o item encolhe (revela o botão)
  // reordenar só na vertical: zera o deslocamento horizontal do dnd-kit
  const vTransform = transform ? { ...transform, x: 0 } : null
  const style = {
    transform: CSS.Transform.toString(vTransform),
    // o item ENCOLHE pela direita; o título fica no lugar (não desliza)
    width: revealed ? `calc(100% - ${reveal}px)` : undefined,
    // transform: usa a transição do dnd-kit (ela é nula na troca de lugar ao soltar);
    // forçar 'transform 0.2s' fazia os vizinhos pularem e voltarem no drop
    transition: live.current ? 'none' : [transition, 'width 0.2s ease', 'padding-left 0.18s var(--ease-out)', 'background 0.12s', 'color 0.15s'].filter(Boolean).join(', '),
    // o recuo fica dentro do item (o fundo ocupa a largura toda); arrastando, a vaga é que recua
    '--indent': `${isDragging ? 0 : depth * INDENT}px`,
    ...(revealed ? { backgroundColor: 'var(--bg-elev)', overflow: 'hidden' } : null),
  }
  const indent = isDragging ? (ghostDepth ?? depth) * INDENT : 0
  return (
    <div
      className={'nav-row' + (hidden ? ' hidden' : '') + (fresh ? ' fresh' : '') + (isDragging ? ' placing' : '')}
      inert={hidden ? '' : undefined}
    >
      <div
        className={'nav-swipe' + (revealed ? ' swiping' : '')}
        style={{ paddingLeft: indent }}
      >
        {revealed && (
          <button
            className="nav-del"
            onClick={() => { setOpen(false); setDx(0); onDelete(n) }}
            aria-label={t('note.deleteNote')}
          >
            <Trash2 size={16} />
          </button>
        )}
        <NavLink
          ref={setNodeRef}
          style={style}
          to={`/note/${n.id}`}
          draggable={false}
          className={({ isActive }) => 'nav-item note-item' + (isActive ? ' active' : '')}
          onContextMenu={(e) => {
            react(e.currentTarget, { detail: 1, clientX: e.clientX, clientY: e.clientY })
            onContextMenu(e, n.id)
          }}
          onClick={(e) => {
            if (open) { e.preventDefault(); setOpen(false); setDx(0); return }
            // clicar de novo na página já aberta abre/fecha as subpáginas
            if (hasChildren && e.currentTarget.getAttribute('aria-current') === 'page' && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
              e.preventDefault()
              onToggleCollapse?.(n.id)
            }
          }}
          {...attributes}
          {...listeners}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          <span className="emoji">{n.emoji || <FileText size={15} />}</span>
          <span className="title">{n.title || t('common.untitled')}</span>
          <span className="nav-actions">
            <button
              type="button"
              className="nav-add"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onAddChild?.(n.id) }}
              tabIndex={-1}
              title={t('sidebar.addSubpage')}
            >
              <Plus size={14} />
            </button>
            {hasChildren && (
              <button
                type="button"
                className={'nav-caret' + (collapsed ? '' : ' open')}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleCollapse?.(n.id) }}
                tabIndex={-1}
                aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
              >
                <ChevronRight size={14} />
              </button>
            )}
          </span>
        </NavLink>
      </div>
    </div>
  )
}

export default function Sidebar({ notes, diary, sharedNotes = [], onNewNote, onDeleteNote, onMoveNotes, onAddSubpage, onSearch, open, onClose }) {
  const { t } = useLang()
  const navigate = useNavigate()
  const [menu, setMenu] = useState(null) // { id, x, y }
  const [confirm, setConfirm] = useState(null) // { id, title }
  const [shareFor, setShareFor] = useState(null) // { id, title }

  // collapse por nota (persistido no localStorage)
  const [collapsed, setCollapsed] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('nova-collapsed') || '[]')) } catch { return new Set() }
  })
  const toggleCollapse = (id) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      try { localStorage.setItem('nova-collapsed', JSON.stringify([...next])) } catch {}
      return next
    })
  // botão + do item: cria subpágina e garante que o pai fique expandido
  const addChild = (id) => {
    setCollapsed((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      try { localStorage.setItem('nova-collapsed', JSON.stringify([...next])) } catch {}
      return next
    })
    onAddSubpage?.(id)
  }

  // estado do drag em árvore
  const [activeId, setActiveId] = useState(null)
  const [overId, setOverId] = useState(null)
  const [offsetLeft, setOffsetLeft] = useState(0)

  // rows = todas as linhas; flattened = só as visíveis (é com elas que o drag trabalha).
  // As escondidas continuam no DOM com altura zero: é o que deixa abrir/fechar animar.
  const rows = useMemo(() => flattenTree(buildTree(notes, collapsed)), [notes, collapsed])
  const flattened = useMemo(() => {
    const collapsedIds = rows.reduce((acc, i) => (i.collapsed && i.children.length ? [...acc, i.id] : acc), [])
    return removeChildrenOf(rows, activeId != null ? [activeId, ...collapsedIds] : collapsedIds)
  }, [rows, activeId])
  const sortedIds = useMemo(() => flattened.map((i) => i.id), [flattened])
  const visible = useMemo(() => new Set(sortedIds), [sortedIds])
  const active = activeId != null ? rows.find((i) => i.id === activeId) : null

  // nota criada com a lista já na tela entra animada; a carga inicial, não
  const known = useRef(null)
  const fresh = useRef(new Set())
  for (const n of notes) if (known.current && !known.current.has(n.id)) fresh.current.add(n.id)
  useEffect(() => { if (notes.length || known.current) known.current = new Set(notes.map((n) => n.id)) }, [notes])

  // excluída: a linha recolhe na hora, sem esperar o servidor (volta se falhar)
  const [gone, setGone] = useState(() => new Set())
  const deleteNote = async (id) => {
    setGone((s) => new Set(s).add(id))
    try { await onDeleteNote?.(id) } catch (e) {
      setGone((s) => { const next = new Set(s); next.delete(id); return next })
      toast(e?.message || t('note.deleteNote'))
    }
  }
  const projected =
    activeId != null && overId != null ? getProjection(flattened, activeId, overId, offsetLeft, INDENT) : null

  // mouse: arrasta após 6px (clique simples navega).
  // toque (iPhone): segura ~220ms pra arrastar; toque rápido navega; rolar cancela.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  )

  const openMenu = (e, id) => {
    e.preventDefault()
    setMenu({ id, x: e.clientX, y: e.clientY })
  }

  // todo clique responde; na página que já está aberta, também volta ao topo
  // (com subpáginas não: ali o clique abre/fecha a lista)
  const onFeedback = (e) => {
    clickFeedback(e)
    if (e.target.closest('button')) return
    const here = e.target.closest('a.active')
    if (here && !here.querySelector('.nav-caret')) document.querySelector('.main .panel, .main .editor-page')?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // trocou de página: o fundo do item ativo desliza a partir do anterior
  const list = useRef(null)
  const fixed = useRef(null)
  // fade só na borda que ainda tem item escondido
  const edges = () => {
    const el = list.current
    if (!el) return
    el.toggleAttribute('data-top', el.scrollTop > 2)
    el.toggleAttribute('data-bottom', el.scrollTop + el.clientHeight < el.scrollHeight - 2)
  }
  useEffect(() => {
    edges()
    const ro = new ResizeObserver(edges)
    ro.observe(list.current)
    for (const c of list.current.children) ro.observe(c)
    return () => ro.disconnect()
  })
  const lastActive = useRef(null)
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    const el = list.current.querySelector('.nav-item.active') || fixed.current.querySelector('.nav-item.active')
    const from = lastActive.current
    lastActive.current = el
    if (!el || !from?.isConnected || from === el || from.closest('.nav-row.hidden') || el.closest('.nav-row.hidden')) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dy = from.getBoundingClientRect().top - el.getBoundingClientRect().top
    list.current.classList.add('gliding') // as linhas param de recortar enquanto ele passa
    const glide = el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::before' })
    const box = list.current
    const end = () => box.classList.remove('gliding')
    glide.onfinish = end
    return () => { glide.cancel(); end() }
  }, [pathname])

  const resetDnd = () => { setActiveId(null); setOverId(null); setOffsetLeft(0) }
  const onDragStart = ({ active }) => { setActiveId(active.id); setOverId(active.id) }
  const onDragMove = ({ delta }) => setOffsetLeft(delta.x)
  const onDragOver = ({ over }) => setOverId(over?.id ?? null)
  const onDragCancel = () => resetDnd()

  const onDragEnd = ({ active, over }) => {
    // engole o clique pós-drop (senão soltar em cima de um link navega/carrega)
    const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation() }
    document.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => document.removeEventListener('click', swallow, true), 320)

    const proj = projected
    resetDnd()
    if (!over || !proj) return
    const clone = [...flattened]
    const activeIndex = clone.findIndex((i) => i.id === active.id)
    const overIndex = clone.findIndex((i) => i.id === over.id)
    if (activeIndex < 0 || overIndex < 0) return
    clone[activeIndex] = { ...clone[activeIndex], parentId: proj.parentId, depth: proj.depth }
    const ordered = arrayMove(clone, activeIndex, overIndex)
    // posição = índice global (buildTree ordena filhos por position, e a ordem
    // global já respeita a ordem visual dentro de cada pai)
    onMoveNotes?.(ordered.map((i, idx) => ({ id: i.id, parent_id: i.parentId ?? null, position: idx })))
  }

  return (
    <>
      <div className={'nav-backdrop' + (open ? ' open' : '')} onClick={onClose} />
      {/* captura: o + e a setinha param a propagação do clique */}
      <aside className={'sidebar' + (open ? ' open' : '')} onClickCapture={onFeedback}>
        <div className="brand">
          <PinwheelIcon className="logo" size={28} />
          <span className="brand-name">Nova notes</span>
        </div>

        <nav className="sidebar-fixed" ref={fixed}>
          <button type="button" className="nav-item nav-search" onClick={onSearch}>
            <Search size={15} /> <span className="title">{t('nav.search')}</span>
            <span className="nav-kbd">⌘K</span>
          </button>

          <NavLink to="/" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')} end>
            <Home size={15} /> <span className="title">{t('nav.home')}</span>
          </NavLink>
          <NavLink to="/habits" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
            <CalendarCheck size={15} /> <span className="title">{t('nav.habits')}</span>
          </NavLink>
          <NavLink to="/agents" className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
            <Bot size={15} /> <span className="title">{t('nav.agents')}</span>
          </NavLink>
        </nav>

        <div className="sidebar-scroll" ref={list} onScroll={edges}>

          <DiaryNav diary={diary} onContextMenu={openMenu} />

          <div className="nav-section nav-section-row">
            <span>{t('nav.notes')}</span>
            <button
              type="button"
              className="icon-btn nav-section-add"
              data-kick="turn"
              onClick={onNewNote}
              aria-label={t('nav.newNote')}
              title={t('nav.newNote')}
            >
              <Plus size={16} />
            </button>
          </div>
          <DndContext
            sensors={sensors}
            measuring={MEASURING}
            autoScroll={AUTO_SCROLL}
            collisionDetection={closestCenter}
            onDragStart={onDragStart}
            onDragMove={onDragMove}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
          >
            <SortableContext items={sortedIds} strategy={verticalListSortingStrategy}>
              <div className={'nav-tree' + (active ? ' sorting' : '')}>
                {rows.map((item) => (
                  <NoteItem
                    key={item.id}
                    hidden={!visible.has(item.id) || gone.has(item.id)}
                    fresh={fresh.current.has(item.id)}
                    n={item}
                    depth={item.depth}
                    ghostDepth={activeId === item.id && projected ? projected.depth : null}
                    hasChildren={(item.children?.length || 0) > 0}
                    collapsed={collapsed.has(item.id)}
                    onToggleCollapse={toggleCollapse}
                    onAddChild={addChild}
                    onContextMenu={openMenu}
                    onDelete={(note) => setConfirm({ id: note.id, title: note.title || t('common.untitled') })}
                  />
                ))}
              </div>
            </SortableContext>
            {createPortal(
              // no body: dentro do drawer (que tem transform) o cartão sairia do lugar
              <DragOverlay dropAnimation={DROP} zIndex={240}>
                {active && (
                  <div className="nav-item note-item nav-ghost">
                    <span className="emoji">{active.emoji || <FileText size={15} />}</span>
                    <span className="title">{active.title || t('common.untitled')}</span>
                    {active.children.length > 0 && <span className="nav-ghost-count">{getChildCount(active)}</span>}
                  </div>
                )}
              </DragOverlay>,
              document.body,
            )}
          </DndContext>

          {sharedNotes.length > 0 && (
            <>
              <div className="nav-section">{t('nav.shared')}</div>
              {sharedNotes.map((n) => (
                <NavLink
                  key={n.id}
                  to={`/note/${n.id}`}
                  className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
                >
                  <span className="emoji">{n.emoji || <FileText size={15} />}</span>
                  <span className="title">{n.title || t('common.untitled')}</span>
                </NavLink>
              ))}
            </>
          )}
        </div>

        <UserMenu onNavigate={onClose} />
      </aside>

      {menu && (
        <Menu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button onClick={() => {
            const n = [...notes, ...diary.values()].find((x) => x.id === menu.id)
            setShareFor({ id: menu.id, title: n?.title || t('common.untitled') })
            setMenu(null)
          }}>
            <Share2 size={14} /> {t('common.share')}
          </button>
          <button className="danger" onClick={() => {
            const n = [...notes, ...diary.values()].find((x) => x.id === menu.id)
            setConfirm({ id: menu.id, title: n?.title || t('common.untitled') })
            setMenu(null)
          }}>
            <Trash2 size={14} /> {t('note.deleteNote')}
          </button>
        </Menu>
      )}

      {shareFor && (
        <ShareDialog noteId={shareFor.id} title={shareFor.title} onClose={() => setShareFor(null)} />
      )}

      {confirm && (
        <ConfirmDialog
          title={t('note.deleteNote')}
          message={t('note.deleteConfirm', { title: confirm.title })}
          onConfirm={() => { deleteNote(confirm.id); setConfirm(null) }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  )
}
