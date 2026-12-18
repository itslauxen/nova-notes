// O que o agente está fazendo, em palavras: a mesma frase no chat da Home e na nota.
const host = (u) => {
  try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' }
}

export function stepLabel(t, name, input = {}, result) {
  const done = !!result && !result.error
  if (result?.error === 'max_uses_exceeded') return t('ai.limit')
  switch (name) {
    case 'web_search':
      return t(done ? 'ai.searched' : 'ai.searching', { q: input.query || '' })
    case 'web_fetch':
      return t(done ? 'ai.read' : 'ai.reading', { site: host(input.url || result?.url) || input.url || '' })
    case 'code_execution':
    case 'bash_code_execution':
    case 'text_editor_code_execution':
      return t('ai.filtering')
    case 'search_notes':
      return input.tag && !input.query ? t('chat.tool.searchTag', { tag: input.tag }) : t('chat.tool.search', { q: input.query || '' })
    case 'get_note':
      return result?.title ? t('chat.tool.readNamed', { title: result.title }) : t('chat.tool.read')
    case 'list_notes':
      return t('chat.tool.listNotes')
    case 'list_tags':
      return t('chat.tool.listTags')
    case 'list_habits':
      return t('chat.tool.listHabits')
    case 'create_note':
      return t(result ? 'chat.tool.createdNote' : 'chat.tool.creatingNote', { title: input.title || '' })
    case 'edit_note':
      if (result?.error) return t('chat.tool.editRefused')
      return t(done ? 'chat.tool.editedNote' : 'chat.tool.editingNote', { title: result?.title || '' })
    case 'create_habit':
      return t(result ? 'chat.tool.createdHabit' : 'chat.tool.creatingHabit', { title: input.name || '' })
    default:
      return name
  }
}
