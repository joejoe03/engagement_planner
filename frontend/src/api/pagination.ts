import { MAX_PAGE_SIZE, type Page } from './types'

/**
 * Loads every page of a list (for small lookup lists such as categories).
 * Stops after `maxPages` so a runaway list can never loop forever.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<Page<T>>,
  maxPages = 20,
): Promise<T[]> {
  const items: T[] = []
  for (let page = 1; page <= maxPages; page++) {
    const data = await fetchPage(page, MAX_PAGE_SIZE)
    items.push(...data.results)
    if (!data.next) break
  }
  return items
}
