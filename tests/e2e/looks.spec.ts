import { expect, test } from '@playwright/test'
import { arrive, fill, phase } from './people'

test('looks: outside, on a laptop and a phone', async () => {
  const [a, b] = await Promise.all([arrive(0), arrive(1, { mobile: true })])
  await a.page.goto('/'); await b.page.goto('/ABC234')
  await a.page.waitForTimeout(1200)
  await a.page.screenshot({ path: 'shots/outside.png' })
  await b.page.screenshot({ path: 'shots/outside-phone.png' })
  for (const p of [a, b]) expect(await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await a.page.getByRole('button', { name: 'Start a booth' }).click()
  await a.page.getByRole('button', { name: 'Turn on camera' }).click()
  await a.page.waitForTimeout(800)
  await a.page.screenshot({ path: 'shots/mirror.png' })
})

test('looks: phone booth, single print, all films', async () => {
  const { people: [p] } = await fill(1, { mobile: true })
  await p.page.setViewportSize({ width: 390, height: 844 })
  await p.page.getByRole('tab', { name: 'Layout' }).click()
  await p.page.getByRole('radio', { name: 'Single' }).click()
  await p.page.getByRole('tab', { name: 'Props' }).click()
  await p.page.getByRole('radio', { name: 'Heart glasses' }).click()
  await p.page.waitForTimeout(2500)
  await p.page.screenshot({ path: 'shots/booth-phone.png' })
  await p.page.getByRole('button', { name: 'Take the photos' }).click()
  await expect.poll(() => p.page.evaluate(() => (window as any).booth.get().bulbs)).toBe(2)
  await p.page.screenshot({ path: 'shots/countdown-phone.png' })
  await expect.poll(() => phase(p.page), { timeout: 12_000 }).toBe('finish')
  await p.page.getByRole('button', { name: 'Cherries' }).click()
  await p.page.getByRole('tab', { name: 'Caption' }).click()
  await p.page.getByLabel('Write on it').fill('Miss you already')
  await p.page.waitForTimeout(5200)
  expect(await p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await p.page.screenshot({ path: 'shots/finish-phone.png' })
})

test('looks: every filter, prop, backdrop, layout and paper', async () => {
  test.setTimeout(90_000)
  const { people: [p] } = await fill(1)
  const { page } = p
  for (const group of ['Fresh', 'Film', 'Mono', 'Wild']) {
    await page.getByRole('button', { name: group, exact: true }).click()
    await page.waitForTimeout(1900)
    await page.locator('.pane').screenshot({ path: `shots/filters-${group}.png` })
  }
  await page.getByRole('tab', { name: 'Props' }).click()
  await page.getByRole('radio', { name: 'Flower crown' }).click()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: 'shots/props.png' })
  await page.getByRole('tab', { name: 'Scene' }).click()
  await page.getByRole('radio', { name: 'Same booth' }).click()
  await page.getByRole('radio', { name: 'Disco' }).click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'shots/backdrops.png' })
  await page.getByRole('button', { name: 'Take the photos' }).click()
  await expect.poll(() => phase(page), { timeout: 32_000 }).toBe('finish')
  await page.getByRole('tab', { name: 'Layout' }).click()
  const papers = ['Pink', 'Cherry', 'Butter', 'Picnic', 'Checks', 'Hearts', 'Daisies', 'Starry', 'Black', 'Lime']
  for (const [i, name] of ['Strip', 'Four-cut', 'Card', 'Six-pack', 'Story', 'Film roll', 'Scrapbook', 'Single', 'Snap', 'Love heart'].entries()) {
    await page.getByRole('radio', { name: papers[i], exact: true }).click()
    await page.getByRole('radio', { name, exact: true }).click()
    await page.waitForTimeout(i ? 700 : 3000)
    await page.locator('.print').screenshot({ path: `shots/layout-${i}.png` })
  }
  expect(p.problems).toEqual([]); expect(p.outside).toEqual([])
})
