import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fill, goodbye, liveCount, phase, stepIn, arrive, lap, type Person } from './people'

const waiting = (p: Person) => p.page.evaluate(() => (window as any).booth.waitingFor().length as number)
const finished = (people: Person[]) => Promise.all(people.map(async (p) => {
  await expect.poll(() => phase(p.page), { timeout: 32_000 }).toBe('finish')
  await expect.poll(() => waiting(p), { timeout: 15_000 }).toBe(0)
}))
const tab = (p: Person, name: string) => p.page.getByRole('tab', { name }).click()
const stuck = (p: Person) => p.page.evaluate(() => (window as any).booth.items('strip').length as number)
const healthy = (people: Person[]) => people.forEach((p) => { expect(p.problems).toEqual([]); expect(p.outside).toEqual([]) })

async function spread(people: Person[]) {
  const logs = await Promise.all(people.map((p) => p.page.evaluate(() => (window as any).booth.shutterLog as { key: string; actual: number }[])))
  return logs[0].map(({ key }) => {
    const t = logs.map((l) => l.find((e) => e.key === key)!.actual)
    return Math.round(Math.max(...t) - Math.min(...t))
  })
}

async function savedSize(p: Person, button: string) {
  const [download] = await Promise.all([p.page.waitForEvent('download', { timeout: 25_000 }), p.page.getByRole('button', { name: button }).click()])
  const path = `shots/${test.info().title.split(' ')[0]}-${button.replace(' ', '-').toLowerCase()}.png`
  await download.saveAs(path)
  const png = readFileSync(path)
  return [png.readUInt32BE(16), png.readUInt32BE(20), png.includes('pHYs')]
}

test('four friends, own frames: same moment, sharp photos, print-size files', async () => {
  test.setTimeout(90_000)
  const { people, code } = await fill(4)
  lap('four inside')
  // The fifth person shares the host's browser: five separate ones overload a single computer.
  const context = await people[0].browser.newContext({ viewport: { width: 700, height: 600 } })
  const page = await context.newPage()
  await stepIn({ ...people[0], page }, 0, code)
  await expect(page.getByText('already has four people')).toBeVisible()
  await context.close()
  lap('fifth refused')
  await people[0].page.screenshot({ path: 'shots/four-booth.png' })
  await people[3].page.screenshot({ path: 'shots/four-guest.png' })
  await people[1].page.getByRole('button', { name: "I'm ready" }).click()
  await expect(people[0].page.getByText(/Still getting ready: (Priya, Sam|Sam, Priya)$/)).toBeVisible()
  await people[0].page.getByRole('button', { name: 'Take the photos' }).click()
  lap('shooting')
  await finished(people)
  lap('all photos everywhere')
  const gaps = await spread(people)
  console.log('shutter spread ms', gaps)
  expect(gaps).toHaveLength(4)
  expect(Math.max(...gaps)).toBeLessThan(100)
  expect(await savedSize(people[0], 'Save strip')).toEqual([1200, 3600, true])
  lap('strip saved')
  await tab(people[0], 'Layout')
  await people[0].page.getByRole('radio', { name: 'Card' }).click()
  expect(await savedSize(people[0], 'Save card')).toEqual([3600, 2400, true])
  healthy(people)
  await goodbye(people)
})

test('two friends, same booth: cutouts, retake, new strip', async () => {
  test.setTimeout(90_000)
  const { people } = await fill(2)
  const [host, friend] = people
  await host.page.getByRole('radio', { name: 'Portrait' }).click()
  await tab(host, 'Props')
  await host.page.getByRole('radio', { name: 'Cat' }).click()
  await tab(friend, 'Props')
  await friend.page.getByRole('radio', { name: 'Crown', exact: true }).click()
  await tab(host, 'Scene')
  await host.page.getByRole('radio', { name: 'Same booth' }).click()
  for (const p of people) await expect.poll(() => p.page.evaluate(() => (window as any).booth.get().cutout), { timeout: 20_000 }).toBe('on')
  await expect.poll(() => friend.page.evaluate(() => Object.keys((window as any).booth.get().room.places).length)).toBe(2)
  await host.page.waitForTimeout(1500)
  console.log('cutout ms per frame', await Promise.all(people.map((p) => p.page.evaluate(() => Math.round((window as any).booth.camera.cost)))))
  await host.page.screenshot({ path: 'shots/scene.png' })
  await friend.page.getByRole('button', { name: 'React 🔥' }).click()
  await expect(host.page.locator('.flying span')).toHaveCount(1)
  await host.page.getByRole('button', { name: 'Take the photos' }).click()
  await finished(people)
  console.log('shutter spread ms', await spread(people))
  const masks = await friend.page.evaluate(() => (window as any).booth.shotScene(0).layers.map((l: any) => [!!l.mask, l.source.width]))
  expect(masks).toEqual([[true, 1280], [true, 1280]])
  // 135 is where the compositor shows a pixel at half strength. A hat is part of the person: the crown in the sharp photo must be inside its cutout, not trimmed off.
  const crown = await friend.page.evaluate(() => {
    const layer = (window as any).booth.shotScene(0).layers.find((l: any) => l.id === (window as any).booth.get().me)
    const read = (x: CanvasImageSource) => {
      const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), g = c.getContext('2d')!
      g.drawImage(x, 0, 0, 640, 480)
      return g.getImageData(0, 0, 640, 200).data
    }
    const photo = read(layer.source), mask = read(layer.mask)
    let all = 0, kept = 0
    for (let i = 0; i < photo.length; i += 4) if (photo[i] > 200 && photo[i + 1] > 150 && photo[i + 2] < 90) { all++; if (mask[i] > 135) kept++ }
    return { all, kept: kept / all }
  })
  expect(crown.all).toBeGreaterThan(400)
  expect(crown.kept).toBeGreaterThan(0.93)
  await host.page.waitForTimeout(5500)
  // The finished strip must show real faces: Mia's blue top, not a blank silhouette.
  const blue = await host.page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.print canvas')!
    const px = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < px.length; i += 4) if (px[i + 2] > px[i] * 1.4 && px[i + 2] > 70) n++
    return n / (px.length / 4)
  })
  expect(blue).toBeGreaterThan(0.05)
  // Decorating is shared: what one friend sticks on appears on the other's print, and so does removing it.
  await friend.page.getByRole('button', { name: 'Bow', exact: true }).click()
  await host.page.getByRole('button', { name: 'Emoji 🔥' }).click()
  await host.page.getByRole('button', { name: 'BFFs' }).click()
  for (const p of people) await expect.poll(() => stuck(p)).toBe(3)
  await tab(friend, 'Draw')
  const box = (await friend.page.locator('.sheet').boundingBox())!
  await friend.page.mouse.move(box.x + 20, box.y + 30)
  await friend.page.mouse.down()
  for (let i = 1; i < 12; i++) await friend.page.mouse.move(box.x + 20 + i * 5, box.y + 30 + (i % 2) * 12)
  await friend.page.mouse.up()
  await expect.poll(() => stuck(host)).toBe(4)
  await host.page.getByRole('button', { name: 'Remove' }).click()
  for (const p of people) await expect.poll(() => stuck(p)).toBe(3)
  await savedSize(host, 'Save strip')
  await host.page.screenshot({ path: 'shots/finish.png' })
  await host.page.getByRole('button', { name: 'Photo 2' }).click()
  await host.page.getByRole('button', { name: 'Retake photo 2' }).click()
  await expect.poll(() => phase(friend.page)).toBe('shooting')
  await finished(people)
  await host.page.getByRole('button', { name: 'New photos' }).click()
  await host.page.getByRole('group').getByRole('button', { name: 'New photos' }).click()
  await expect.poll(() => phase(friend.page)).toBe('lobby')
  healthy(people)
  await goodbye(people)
})

test('someone reloads mid-shoot: they get their seat and photos back', async () => {
  test.setTimeout(90_000)
  const { people } = await fill(3)
  await people[0].page.getByRole('button', { name: 'Take the photos' }).click()
  await expect.poll(() => people[1].page.evaluate(() => (window as any).booth.shutterLog.length), { timeout: 12_000 }).toBe(1)
  lap('one photo taken, now one leaves and one reloads')
  await people[2].browser.close()
  await people[0].page.waitForTimeout(400)
  await people[1].page.reload()
  await people[1].page.getByRole('button', { name: 'Step inside' }).click()
  await people[1].page.getByRole('button', { name: 'Turn on camera' }).click()
  await people[1].page.getByRole('button', { name: 'Step inside' }).click()
  await expect.poll(() => phase(people[0].page), { timeout: 32_000 }).toBe('finish')
  await expect.poll(() => people[1].page.evaluate(() => (window as any).booth.shotScene(0)?.layers.length), { timeout: 15_000 }).toBe(3)
  lap('photos restored')
  expect(await savedSize(people[0], 'Save strip')).toEqual([1200, 3600, true])
  await goodbye(people.slice(0, 2))
})

test('the host leaves: the next person takes the controls', async () => {
  const { people } = await fill(2)
  await people[0].page.getByRole('button', { name: 'Leave' }).click()
  await people[0].page.getByRole('group', { name: 'Leave the booth?' }).getByRole('button', { name: 'Leave' }).click()
  await expect(people[0].page.getByRole('button', { name: 'Start a booth' })).toBeVisible()
  await expect(people[1].page.getByRole('button', { name: 'Take the photos' })).toBeVisible()
  expect(await liveCount(people[1].page)).toBe(0)
  await goodbye(people)
})

test('a blocked camera and a wrong code both explain themselves', async () => {
  const [blocked, lost] = await Promise.all([arrive(0, { blocked: true }), arrive(1)])
  await blocked.page.goto('/')
  await blocked.page.getByRole('button', { name: 'Start a booth' }).click()
  await blocked.page.getByRole('button', { name: 'Turn on camera' }).click()
  await expect(blocked.page.getByText('Your browser is blocking the camera')).toBeVisible()
  await stepIn(lost, 1, 'ZZZZZZ')
  await expect(lost.page.getByText('That booth has closed or the code is wrong')).toBeVisible()
  await goodbye([blocked, lost])
})
