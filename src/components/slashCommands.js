import { Extension } from '@tiptap/core'
import Suggestion from '@tiptap/suggestion'
import { ReactRenderer } from '@tiptap/react'
import SlashMenu from './SlashMenu'
import { insertImageFiles } from './NovaImage'
import { translate } from '../lib/i18n'
import { flyFrom } from '../lib/aiMotion'
import {
  Bell, ChevronRight, Code, FilePlus2, Grid3x3, Heading1, Heading2, Heading3, Image, Link2, List,
  ListChecks, ListOrdered, AppWindow, Minus, Quote, Sparkles, Table, Type, Youtube,
} from 'lucide-react'

// idioma salvo (lido fora de um componente React, p/ o window.prompt do marcador)
const curLang = () => {
  try { return localStorage.getItem('nova-lang') || 'pt' } catch { return 'pt' }
}

// Itens do menu "/". Cada um sabe como se transformar no bloco desejado.
// title/subtitle são resolvidos por titleKey/subtitleKey no SlashMenu (i18n);
// group = seção do menu; hint = atalho de digitação que faz o mesmo;
// o `keywords` (não visível) alimenta a busca em PT e EN.
const ITEMS = [
  { title: 'Pedir à IA', titleKey: 'slash.ai', subtitle: 'Escreva ou fale o que você quer', subtitleKey: 'slash.aiSub', Icon: Sparkles, group: 'ai',
    keywords: 'ia ai gerar escrever voz falar ditar microfone refatorar reescrever melhorar resumir agente assistente prompt generate write voice speak dictate refactor rewrite summarize agent assistant',
    run: (c) => {
      c.run()
      window.dispatchEvent(new CustomEvent('nova:ai-ask'))
    } },
  { title: 'Texto', titleKey: 'slash.text', subtitle: 'Parágrafo simples', subtitleKey: 'slash.textSub', Icon: Type, group: 'basic', keywords: 'texto paragrafo p text paragraph',
    run: (c) => c.setParagraph().run() },
  { title: 'Título 1', titleKey: 'slash.h1', subtitle: 'Cabeçalho grande', subtitleKey: 'slash.h1Sub', Icon: Heading1, group: 'basic', hint: '#', keywords: 'titulo heading h1 title',
    run: (c) => c.toggleHeading({ level: 1 }).run() },
  { title: 'Título 2', titleKey: 'slash.h2', subtitle: 'Cabeçalho médio', subtitleKey: 'slash.h2Sub', Icon: Heading2, group: 'basic', hint: '##', keywords: 'titulo heading h2 title',
    run: (c) => c.toggleHeading({ level: 2 }).run() },
  { title: 'Título 3', titleKey: 'slash.h3', subtitle: 'Cabeçalho pequeno', subtitleKey: 'slash.h3Sub', Icon: Heading3, group: 'basic', hint: '###', keywords: 'titulo heading h3 title',
    run: (c) => c.toggleHeading({ level: 3 }).run() },
  { title: 'Lista', titleKey: 'slash.list', subtitle: 'Lista com marcadores', subtitleKey: 'slash.listSub', Icon: List, group: 'lists', hint: '-', keywords: 'lista bullet ul list',
    run: (c) => c.toggleBulletList().run() },
  { title: 'Lista numerada', titleKey: 'slash.numberedList', subtitle: '1. 2. 3.', subtitleKey: 'slash.numberedListSub', Icon: ListOrdered, group: 'lists', hint: '1.', keywords: 'lista numerada ordered ol numbered list',
    run: (c) => c.toggleOrderedList().run() },
  { title: 'To-do', titleKey: 'slash.todo', subtitle: 'Lista de tarefas', subtitleKey: 'slash.todoSub', Icon: ListChecks, group: 'lists', hint: '[]', keywords: 'todo tarefa checkbox task',
    run: (c) => c.toggleTaskList().run() },
  { title: 'Lembrete', titleKey: 'slash.reminder', subtitle: 'To-do que te notifica na hora certa', subtitleKey: 'slash.reminderSub', Icon: Bell, group: 'lists',
    keywords: 'lembrete reminder notificacao notificação alarme aviso push alerta notification alert',
    run: (c) => {
      c.run() // apaga o "/lembrete"
      window.dispatchEvent(new CustomEvent('nova:add-reminder'))
    } },
  { title: 'Página', titleKey: 'slash.page', subtitle: 'Cria uma subpágina aninhada aqui', subtitleKey: 'slash.pageSub', Icon: FilePlus2, group: 'insert',
    keywords: 'pagina page subpagina subpage nota filho aninhar notion hierarquia child nested',
    run: (c) => {
      c.run() // apaga o "/page"
      window.dispatchEvent(new CustomEvent('nova:add-subpage'))
    } },
  { title: 'Citação', titleKey: 'slash.quote', subtitle: 'Bloco de citação', subtitleKey: 'slash.quoteSub', Icon: Quote, group: 'basic', hint: '>', keywords: 'citacao quote blockquote',
    run: (c) => c.toggleBlockquote().run() },
  { title: 'Código', titleKey: 'slash.code', subtitle: 'Bloco de código', subtitleKey: 'slash.codeSub', Icon: Code, group: 'basic', hint: '```', keywords: 'codigo code pre',
    run: (c) => c.toggleCodeBlock().run() },
  { title: 'Divisor', titleKey: 'slash.divider', subtitle: 'Linha separadora', subtitleKey: 'slash.dividerSub', Icon: Minus, group: 'insert', hint: '---', keywords: 'divisor linha hr separador divider separator',
    run: (c) => c.setHorizontalRule().run() },
  { title: 'Tabela', titleKey: 'slash.table', subtitle: 'Tabela 3×3 com cabeçalho', subtitleKey: 'slash.tableSub', Icon: Table, group: 'insert', keywords: 'tabela table grade grid',
    run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { title: 'Imagem', titleKey: 'slash.image', subtitle: 'Enviar uma imagem', subtitleKey: 'slash.imageSub', Icon: Image, group: 'insert',
    keywords: 'imagem foto picture image upload anexar arquivo photo file',
    run: (c, editor) => {
      c.run() // apaga o "/imagem"
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.multiple = true
      input.onchange = () => { if (input.files?.length) insertImageFiles(editor, input.files) }
      input.click()
    } },
  { title: 'Vídeo do YouTube', titleKey: 'slash.video', subtitle: 'Cartão com capa, título e canal', subtitleKey: 'slash.videoSub', Icon: Youtube, group: 'insert',
    keywords: 'video vídeo youtube yt filme clipe tutorial aula link video clip',
    run: (c) => {
      c.run() // apaga o "/video"
      window.dispatchEvent(new CustomEvent('nova:add-video'))
    } },
  { title: 'Prévia de link', titleKey: 'slash.preview', subtitle: 'Cartão com título, descrição e imagem do site', subtitleKey: 'slash.previewSub', Icon: AppWindow, group: 'insert',
    keywords: 'link site url previa prévia preview cartao cartão bookmark favorito pagina página web',
    run: (c) => {
      c.run() // apaga o "/link"
      window.dispatchEvent(new CustomEvent('nova:add-preview'))
    } },
  { title: 'Toggle', titleKey: 'slash.toggle', subtitle: 'Bloco colapsável (título + conteúdo)', subtitleKey: 'slash.toggleSub', Icon: ChevronRight, group: 'lists',
    keywords: 'toggle colapsavel colapsável recolher expandir detalhes accordion dropdown collapsible',
    run: (c) =>
      c.insertContent({
        type: 'toggle',
        attrs: { open: true, title: '' },
        content: [{ type: 'paragraph' }],
      }).run() },
  { title: 'Marcador de progresso', titleKey: 'slash.tracker', subtitle: 'Grade de dias p/ hábito diário', subtitleKey: 'slash.trackerSub', Icon: Grid3x3, group: 'lists',
    keywords: 'progresso habito dias tracker streak meta diaria checkbox progress habit days',
    run: (c) => {
      const n = parseInt(window.prompt(translate(curLang(), 'slash.trackerPrompt'), '7'), 10)
      if (!n || n < 1) return c.run()
      return c.insertContent({ type: 'progressTracker', attrs: { count: Math.min(n, 366), done: '', label: '' } }).run()
    } },
  { title: 'Link', titleKey: 'slash.link', subtitle: 'URL ou outra nota', subtitleKey: 'slash.linkSub', Icon: Link2, group: 'insert', keywords: 'link url hyperlink nota note',
    run: (c) => {
      c.run() // remove o "/link"
      window.dispatchEvent(new CustomEvent('nova:add-link'))
    } },
]

const GROUPS = ['ai', 'basic', 'lists', 'insert']
const BY_GROUP = GROUPS.flatMap((g) => ITEMS.filter((i) => i.group === g))

// itens cujo resultado aparece no texto: o item voa do menu até lá
// (os demais abrem um diálogo, outra página ou o seletor de arquivos)
const FLY = new Set([
  'slash.text', 'slash.h1', 'slash.h2', 'slash.h3', 'slash.quote', 'slash.code',
  'slash.list', 'slash.numberedList', 'slash.todo', 'slash.toggle', 'slash.divider', 'slash.table',
])

// pontua cada item pela relevância à busca (título e palavras-chave),
// pra que "ia"/"ai" tragam "Pedir à IA" antes de itens que apenas contêm
// o trecho (ex.: "diaria" no marcador de progresso).
function scoreItem(item, q) {
  const title = item.title.toLowerCase()
  const tokens = item.keywords.toLowerCase().split(/\s+/)
  if (title === q) return 100
  if (title.startsWith(q)) return 80
  if (tokens.some((k) => k === q)) return 70 // palavra-chave exata
  if (tokens.some((k) => k.startsWith(q))) return 50
  if (title.includes(q)) return 30
  if (tokens.some((k) => k.includes(q))) return 10
  return -1
}

function filterItems(query) {
  const q = (query || '').toLowerCase().trim()
  if (!q) return BY_GROUP
  return ITEMS.map((i, idx) => ({ i, idx, s: scoreItem(i, q) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || a.idx - b.idx) // empate: mantém ordem original
    .map((x) => x.i)
}

export const SlashCommands = Extension.create({
  name: 'slashCommands',
  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        char: '/',
        startOfLine: false,
        // ao escolher um item: apaga o "/..." e executa a transformação
        command: ({ editor, range, props }) => {
          const chain = editor.chain().focus().deleteRange(range)
          const land = FLY.has(props.titleKey)
            ? flyFrom(document.querySelector('.slash-popup:not(.leaving) .slash-item.active'))
            : null
          props.run(chain, editor)
          land?.(editor.view)
        },
        items: ({ query }) => filterItems(query),
        render: () => {
          let component
          let popup

          let current // últimas props: reposiciona se a página rolar
          const follow = () => { if (!closed) place(current) }
          let above = false
          let closed = false

          // o lado (acima/abaixo do cursor) é escolhido ao abrir e não muda enquanto filtra;
          // acima, o popup é ancorado por baixo, então encolher não o descola do texto
          const place = (props, first) => {
            const rect = props.clientRect?.()
            if (!rect || !popup) return
            // usa o viewport VISÍVEL (desconta o teclado no mobile)
            const vv = window.visualViewport
            const vTop = vv ? vv.offsetTop : 0
            const vh = vv ? vv.height : window.innerHeight
            const below = vTop + vh - rect.bottom - 14
            const over = rect.top - vTop - 14
            if (first) above = below < Math.min(popup.offsetHeight || 340, 340) && over > below
            popup.style.setProperty('--max', Math.max(160, Math.min(340, above ? over : below)) + 'px')
            const left = Math.max(8, Math.min(rect.left - 10, window.innerWidth - (popup.offsetWidth || 280) - 8))
            popup.classList.toggle('above', above)
            popup.style.left = `${left}px`
            popup.style.top = `${above ? rect.top - 6 : rect.bottom + 6}px`
            popup.style.setProperty('--caret', rect.left - left + 'px') // cresce a partir do cursor
          }

          const close = () => {
            if (closed) return
            closed = true
            window.removeEventListener('scroll', follow, true)
            // uma cópia faz a saída: o React já pode desmontar o original
            const ghost = popup.cloneNode(true)
            const top = popup.querySelector('.slash-list')?.scrollTop || 0
            popup.remove()
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
            ghost.classList.add('leaving')
            ghost.inert = true
            document.body.appendChild(ghost)
            const list = ghost.querySelector('.slash-list')
            if (list) list.scrollTop = top
            setTimeout(() => ghost.remove(), 150)
          }

          return {
            onStart: (props) => {
              closed = false
              current = props
              window.addEventListener('scroll', follow, true)
              component = new ReactRenderer(SlashMenu, { props, editor: props.editor })
              popup = document.createElement('div')
              popup.className = 'slash-popup opening'
              const el = popup
              setTimeout(() => el.classList.remove('opening'), 600)
              document.body.appendChild(popup)
              popup.appendChild(component.element)
              place(props, true)
            },
            onUpdate: (props) => {
              current = props
              component.updateProps(props)
              place(props)
            },
            onKeyDown: (props) => {
              if (closed) return false // fechado com Esc: Enter e setas voltam a ser do texto
              if (props.event.key === 'Escape') {
                close()
                return true
              }
              return component.ref?.onKeyDown(props)
            },
            onExit: () => {
              close()
              component?.destroy()
            },
          }
        },
      }),
    ]
  },
})
