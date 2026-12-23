/**
 * PDF portfolios (Acrobat's "Create PDF Portfolio").
 *
 * A portfolio is a container: the real documents are attached files, and its
 * own page is only an "open this in Adobe Reader" cover. Ordinary PDFs can
 * carry attachments too, so only files that declare a /Collection count.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist'

export interface PortfolioContents {
  /** The PDFs inside, in the portfolio's own order. */
  pdfs: { name: string; bytes: ArrayBuffer }[]
  /** Names of the files inside that aren't PDFs (Word, Excel, pictures…). */
  others: string[]
}

/** PDF readers accept the header anywhere in the first 1024 bytes. */
function looksLikePdf(b: Uint8Array): boolean {
  const end = Math.min(b.length - 4, 1024)
  for (let i = 0; i < end; i++) {
    if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46) return true
  }
  return false
}

/** What's inside a portfolio, or null when the document isn't one. */
export async function readPortfolio(doc: PDFDocumentProxy): Promise<PortfolioContents | null> {
  const info = (await doc.getMetadata())?.info as { IsCollectionPresent?: boolean } | undefined
  if (!info?.IsCollectionPresent) return null
  const attached = (await doc.getAttachments()) as Record<
    string,
    { filename?: string; content?: Uint8Array }
  > | null
  if (!attached) return null
  const out: PortfolioContents = { pdfs: [], others: [] }
  for (const [key, file] of Object.entries(attached)) {
    const name = file.filename || key
    if (file.content && looksLikePdf(file.content)) {
      out.pdfs.push({
        name: /\.pdf$/i.test(name) ? name : `${name}.pdf`,
        bytes: file.content.slice().buffer as ArrayBuffer
      })
    } else out.others.push(name)
  }
  return out.pdfs.length || out.others.length ? out : null
}

/**
 * Where Save should start for a file that came out of a portfolio: the
 * portfolio's folder, under the file's own name. Acrobat names a portfolio
 * after its first file, so that name is often the portfolio itself; step
 * aside rather than suggest overwriting it.
 */
export function suggestedSavePath(name: string, portfolioPath: string): string {
  const cut = Math.max(portfolioPath.lastIndexOf('\\'), portfolioPath.lastIndexOf('/')) + 1
  const same = portfolioPath.slice(cut).toLowerCase() === name.toLowerCase()
  return portfolioPath.slice(0, cut) + (same ? name.replace(/\.pdf$/i, '') + ' (copy).pdf' : name)
}
