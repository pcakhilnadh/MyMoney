/** For a list's `ref`: scrolls the page just enough to show all of it when it opens. */
export function showList(list: HTMLElement | null) {
  list?.scrollIntoView?.({ block: 'nearest' })
}
