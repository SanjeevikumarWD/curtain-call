import { expect, test } from '@playwright/test'
import { fill, phase } from './people'

interface Item { id: string; kind: string; x: number; y: number; s: number; r: number }

test('decorating on a small phone: drag, turn, pinch, keyboard, undo', async () => {
  const { people: [p] } = await fill(1, { mobile: true })
  const { page } = p
  await page.setViewportSize({ width: 360, height: 640 })
  const items = () => page.evaluate(() => (window as any).booth.items('single') as Item[])
  await page.getByRole('tab', { name: 'Layout' }).click()
  await page.getByRole('radio', { name: 'Single' }).click()
  await page.getByRole('button', { name: 'Take the photos' }).click()
  await expect.poll(() => phase(page), { timeout: 15_000 }).toBe('finish')
  await page.waitForTimeout(1500) // the print drops in
  await page.getByRole('button', { name: 'Emoji 🔥' }).click()
  const [start] = await items()
  const box = (await page.locator('.sheet').boundingBox())!
  const at = (i: Item) => [box.x + i.x * box.width, box.y + i.y * box.height] as const

  // Drag
  await page.mouse.move(...at(start)); await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6, { steps: 4 }); await page.mouse.up()
  let [now] = await items()
  expect([now.x, now.y].map((v) => +v.toFixed(1))).toEqual([0.3, 0.6])

  // Turn and grow from the corner handle
  const handle = (await page.locator('[data-do=turn]').boundingBox())!
  const [cx, cy] = at(now), hx = handle.x + handle.width / 2, hy = handle.y + handle.height / 2
  await page.mouse.move(hx, hy); await page.mouse.down()
  await page.mouse.move(cx + (hx - cx) * 1.5, cy + (hy - cy) * 1.5 + 20, { steps: 4 }); await page.mouse.up()
  const [turned] = await items()
  expect(turned.s).toBeGreaterThan(now.s * 1.3); expect(turned.r).toBeGreaterThan(now.r + 0.05)

  // Two fingers
  const touch = await page.context().newCDPSession(page)
  const [tx, ty] = at(turned)
  const fingers = (gap: number) => [{ x: tx - gap, y: ty, id: 1 }, { x: tx + gap, y: ty, id: 2 }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(12).slice(0, 1) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(12) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(9) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(6) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  ;[now] = await items()
  expect(now.s).toBeLessThan(turned.s * 0.7)

  // Keyboard
  await page.locator('.picked-item').focus()
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('+')
  const [keyed] = await items()
  expect(keyed.x).toBeGreaterThan(now.x); expect(keyed.s).toBeGreaterThan(now.s)
  await page.getByLabel('Your own emoji or words').fill('see u soon')
  await page.getByRole('button', { name: 'Stick it' }).click()
  await page.screenshot({ path: 'shots/decorate-phone.png' })
  await page.locator('.picked-item').focus()
  await page.keyboard.press('Delete')
  expect(await items()).toHaveLength(1)

  // Draw, then undo
  await page.getByRole('tab', { name: 'Draw' }).click()
  await page.mouse.move(box.x + 40, box.y + 40); await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y + 70, { steps: 6 }); await page.mouse.up()
  expect((await items()).map((i) => i.kind).sort()).toEqual(['emoji', 'pen'])
  await page.getByRole('button', { name: 'Undo my last line' }).click()
  expect(await items()).toHaveLength(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  // Nothing in the header may overlap or leave the screen, even with the longest labels.
  const boxes = await page.locator('.top button').evaluateAll((all) => all.filter((b) => (b as HTMLElement).offsetParent).map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right] }))
  for (const [i, [left, right]] of boxes.entries()) { expect(left).toBeGreaterThanOrEqual(i ? boxes[i - 1][1] : 0); expect(right).toBeLessThanOrEqual(360) }
  expect(p.problems).toEqual([])
})
