import { useEffect, useState } from 'react'

/** A picture address for each page, freed when the pages change or the screen closes. */
export function usePageUrls(pages: Blob[]): { url: string }[] {
  const [urls, setUrls] = useState<{ url: string }[]>([])
  useEffect(() => {
    const made = pages.map((page) => ({ url: URL.createObjectURL(page) }))
    // The addresses are made and freed outside React, so they're set from here
    // eslint-disable-next-line react/set-state-in-effect
    setUrls(made)
    return () => made.forEach(({ url }) => URL.revokeObjectURL(url))
  }, [pages])
  return urls
}
