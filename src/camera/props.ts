import { drawArt, type Art } from '../print/deco'

/**
 * Things to wear. Drawn in face units: the origin is between the eyes, the eyes are at
 * x = -50 and 50, the top of the head is near y = -165 and the chin near y = 165.
 */
const c = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`
const heartAt = (x: number, y: number, k: number) => {
  const p = (dx: number, dy: number) => `${(x + dx * k).toFixed(1)} ${(y + dy * k).toFixed(1)}`
  return `M${p(0, 42)}C${p(-14, 30)} ${p(-46, 10)} ${p(-46, -14)}C${p(-46, -42)} ${p(-12, -48)} ${p(0, -22)}C${p(12, -48)} ${p(46, -42)} ${p(46, -14)}C${p(46, 10)} ${p(14, 30)} ${p(0, 42)}Z`
}
/** The same shape on both sides of the face. */
const both = (d: string) => d + d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${-x} ${y}`)
const flower = (x: number, y: number, r: number, petal: string, mid = '#ffd426'): Art => [
  [[0, 1, 2, 3, 4].map((i) => c(+(x + Math.sin(i * 1.257) * r).toFixed(1), +(y + Math.cos(i * 1.257) * r).toFixed(1), r * 0.72)).join(''), petal],
  [c(x, y, r * 0.5), mid],
]
const whiskers: Art[number] = [both('M 58 62 L 118 50 M 58 76 L 120 78 M 58 90 L 114 106'), 'none', '#2b0716', 5]
const blush: Art[number] = [c(-72, 58, 24) + c(72, 58, 24), '#ff5f8f66']

export const PROPS: Record<string, { name: string; art: Art; box: [number, number, number, number] }> = {
  cat: { name: 'Cat', box: [-150, -290, 300, 420], art: [[both('M 28 -178 L 96 -278 L 138 -128 C 110 -160 70 -176 28 -178 Z'), '#2b0716'], [both('M 58 -184 L 95 -244 L 118 -154 C 100 -170 80 -180 58 -184 Z'), '#ff8fc4'], ['M-13 48H13L0 62Z', '#ff5fa8'], whiskers, blush] },
  bunny: { name: 'Bunny', box: [-150, -420, 300, 530], art: [[both('M 22 -168 C 0 -300 30 -410 66 -404 C 106 -396 108 -270 88 -156 C 66 -168 44 -170 22 -168 Z'), '#ffffff'], [both('M 42 -178 C 30 -290 48 -368 66 -366 C 86 -362 86 -270 74 -172 C 62 -178 52 -180 42 -178 Z'), '#ffb3d6'], ['M-13 48H13L0 62Z', '#ff5fa8'], blush] },
  bear: { name: 'Bear', box: [-160, -270, 320, 380], art: [[c(-92, -190, 52) + c(92, -190, 52), '#8a4f2a'], [c(-92, -186, 28) + c(92, -186, 28), '#f4bf8f'], ['M-20 46C-20 36 20 36 20 46C20 58 6 66 0 66C-6 66-20 58-20 46Z', '#4a2412'], blush] },
  frog: { name: 'Frog', box: [-150, -290, 300, 330], art: [['M-128-118C-128-186-60-206 0-206C60-206 128-186 128-118C80-156-80-156-128-118Z', '#62c23f'], [c(-72, -214, 44) + c(72, -214, 44), '#62c23f'], [c(-72, -218, 27) + c(72, -218, 27), '#ffffff'], [c(-72, -216, 14) + c(72, -216, 14), '#2b0716'], blush] },
  crown: { name: 'Crown', box: [-140, -320, 280, 330], art: [['M-108-148L-124-268L-62-214L0-306L62-214L124-268L108-148C60-164-60-164-108-148Z', '#ffc928'], ['M-108-148L-112-178C-60-196 60-196 112-178L108-148C60-164-60-164-108-148Z', '#f0134d'], [c(-124, -268, 13) + c(0, -306, 13) + c(124, -268, 13), '#ff8fc4'], [c(0, -226, 14), '#18a5ff']] },
  flowers: { name: 'Flower crown', box: [-160, -250, 320, 280], art: [['M-118-126C-80-196 80-196 118-126', 'none', '#4fa83a', 14], ...flower(-116, -128, 22, '#ff8fc4'), ...flower(-66, -168, 25, '#ffffff'), ...flower(0, -184, 30, '#ff5f8f'), ...flower(66, -168, 25, '#ffffff'), ...flower(116, -128, 22, '#ff8fc4')] },
  hearts: { name: 'Heart glasses', box: [-130, -80, 260, 170], art: [['M-22-8C-10-18 10-18 22-8M-96-14L-122-22M96-14L122-22', 'none', '#b8002a', 9], [heartAt(-54, 2, 1.12) + heartAt(54, 2, 1.12), '#f0134ddd', '#b8002a', 8], ['M-82-18C-80-28-72-32-64-30M26-18C28-28 36-32 44-30', 'none', '#ffc2d3', 7]] },
  shades: { name: 'Shades', box: [-135, -70, 270, 150], art: [['M-118-30H118V-14L108-10C106 24 92 40 56 40C24 40 14 22 11-8H-11C-14 22-24 40-56 40C-92 40-106 24-108-10L-118-14Z', '#17090f'], ['M-88-12L-64 20M-68-12L-52 10M24-12L48 20M44-12L60 10', 'none', '#ffffff80', 7]] },
  stars: { name: 'Star eyes', box: [-125, -80, 250, 160], art: [[[-54, 54].map((x) => `M${x} -56L${x + 15} -18L${x + 56} -15L${x + 25} 11L${x + 35} 50L${x} 29L${x - 35} 50L${x - 25} 11L${x - 56} -15L${x - 15} -18Z`).join(''), '#ffd426', '#e07b00', 6]] },
  halo: { name: 'Halo', box: [-130, -290, 260, 330], art: [['M-92-232a92 28 0 1 0 184 0a92 28 0 1 0 -184 0Z', 'none', '#ffd426', 20], ['M-74-240C-46-252 0-254 34-252', 'none', '#fff6c4', 7], blush] },
  devil: { name: 'Devil horns', box: [-150, -290, 300, 300], art: [[both('M 44 -166 C 66 -196 92 -222 80 -278 C 130 -246 142 -180 112 -128 C 92 -148 70 -160 44 -166 Z'), '#e3062f'], [both('M 88 -260 C 116 -232 122 -190 108 -152'), 'none', '#ff8fa6', 8]] },
  party: { name: 'Party hat', box: [-120, -400, 240, 420], art: [['M-86-148L0-366L86-148C40-168-40-168-86-148Z', '#ff5fa8'], ['M-66-198L48-246M-46-250L30-290M-82-156C-20-176 40-196 72-184', 'none', '#ffd426', 13], [c(0, -368, 24), '#18a5ff'], blush] },
  headphones: { name: 'Headphones', box: [-170, -240, 340, 340], art: [['M-128 0C-150-250 150-250 128 0', 'none', '#ff5fa8', 24], ['M-150-34H-112V54H-150C-164 54-164-34-150-34ZM150-34H112V54H150C164 54 164-34 150-34Z', '#2b0716'], [both('M 136 -10 V 28').replace(/V 28/g, 'v 38'), 'none', '#ff8fc4', 8]] },
  cowboy: { name: 'Cowboy', box: [-210, -330, 420, 340], art: [['M-200-150C-150-90 150-90 200-150C170-140 130-136 104-140C96-230 82-300 46-300C24-300 16-282 0-282C-16-282-24-300-46-300C-82-300-96-230-104-140C-130-136-170-140-200-150Z', '#ff8fc4'], ['M-104-140C-60-118 60-118 104-140L100-176C60-156-60-156-100-176Z', '#d9002f'], [`M0 -166L6 -153L20 -151L10 -141L13 -127L0 -134L-13 -127L-10 -141L-20 -151L-6 -153Z`, '#ffd426']] },
}
export type PropId = keyof typeof PROPS | ''

/** Where a face is in the picture, 0-1. */
export interface Face { x: number; y: number; /** Eye distance as a share of picture width. */ d: number; /** Tilt, radians. */ a: number }

export function wear(ctx: CanvasRenderingContext2D, id: string, faces: Face[], w: number, h: number, silhouette = false) {
  const prop = PROPS[id]
  if (!prop) return
  for (const f of faces) {
    ctx.save()
    ctx.translate(f.x * w, f.y * h)
    ctx.rotate(f.a)
    const k = (f.d * w) / 100
    ctx.scale(k, k)
    // In the mask a prop counts as part of the person, so hats are not cut off.
    drawArt(ctx, silhouette ? prop.art.filter((l) => l !== blush).map(([d, fill, line, width]) => [d, fill === 'none' ? fill : '#fff', line && '#fff', width]) : prop.art)
    ctx.restore()
  }
}
