import { chromium, expect, test, type Browser, type Page } from '@playwright/test'
import { CHANNEL, cameraFile } from './cameras'

/** BOOTH_URL points the tests at a booth that is already online. */
export const BASE = process.env.BOOTH_URL ?? 'http://localhost:8799'
export interface Person { page: Page; browser: Browser; outside: string[]; problems: string[] }

const open = new Set<Browser>()
// A failed test must not leave browsers running.
test.afterEach(async () => { await Promise.all([...open].map((b) => b.close().catch(() => {}))); open.clear() })

const began = Date.now()
export const lap = (what: string) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s ${what}`)

/** Each person gets their own browser, because the simulated camera is chosen when a browser starts. */
export async function arrive(i: number, o: { blocked?: boolean; mobile?: boolean } = {}): Promise<Person> {
  const browser = await chromium.launch({
    channel: CHANNEL,
    args: [
      '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${cameraFile(i)}`,
      o.blocked ? '--deny-permission-prompts' : '--use-fake-ui-for-media-stream',
      '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  })
  open.add(browser)
  const context = await browser.newContext({ baseURL: BASE, acceptDownloads: true, viewport: o.mobile ? { width: 390, height: 844 } : i === 0 ? { width: 1360, height: 860 } : { width: 900, height: 560 }, hasTouch: !!o.mobile })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  const outside: string[] = [], problems: string[] = []
  page.on('response', (r) => { if (/^https?:/.test(r.url()) && !r.url().startsWith(BASE)) outside.push(r.url()) })
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('INFO:')) problems.push(m.text()) })
  return { page, browser, outside, problems }
}

export const NAMES = ['Mia', 'Tunde', 'Priya', 'Sam']

export async function stepIn(p: Person, i: number, code?: string) {
  await p.page.goto(code ? `/${code}` : '/')
  await p.page.getByRole('button', { name: code ? 'Step inside' : 'Start a booth' }).click()
  await p.page.getByRole('button', { name: 'Turn on camera' }).click()
  await p.page.getByLabel('Your name').fill(NAMES[i])
  await p.page.getByRole('button', { name: 'Step inside' }).click()
}

export async function fill(count: number, o: { mobile?: boolean } = {}) {
  const people = await Promise.all(Array.from({ length: count }, (_, i) => arrive(i, o)))
  await stepIn(people[0], 0)
  await expect(people[0].page.locator('.code')).toBeVisible()
  const code = (await people[0].page.locator('.code').textContent())!
  await Promise.all(people.slice(1).map((p, i) => stepIn(p, i + 1, code)))
  await Promise.all(people.map((p) => expect.poll(() => liveCount(p.page), { timeout: 30_000 }).toBe(count - 1)))
  return { people, code }
}

export const liveCount = (page: Page) => page.evaluate(() => Object.values((window as any).booth.get().live).filter(Boolean).length)
export const phase = (page: Page) => page.evaluate(() => (window as any).booth.get().room?.phase as string)
export const goodbye = (people: Person[]) => Promise.all(people.map((p) => p.browser.close()))
