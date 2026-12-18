// Devolve o foco a quem abriu um popup, sem rolar a página. Na nota vai pelo editor: o
// focus() do navegador põe o cursor no início, e o ProseMirror rola até o lugar certo ao corrigir.
export function refocus(el) {
  if (el?.editor?.view) el.editor.view.focus()
  else el?.focus?.({ preventScroll: true })
}
