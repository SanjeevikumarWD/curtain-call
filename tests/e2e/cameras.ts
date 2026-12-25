import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const CHANNEL = process.env.BROWSER_CHANNEL ?? 'msedge'
export const cameraFile = (i: number) => resolve(import.meta.dirname, `../../test-results-cameras/person-${i}.mjpeg`)

/** Draws four stand-in people, each in their own room, as short films for the browser's simulated camera. */
export default async function setup() {
  if ([0, 1, 2, 3].every((i) => existsSync(cameraFile(i)))) return
  mkdirSync(resolve(cameraFile(0), '..'), { recursive: true })
  const browser = await chromium.launch({ channel: CHANNEL })
  const page = await browser.newPage()
  for (let i = 0; i < 4; i++) {
    const frames = await page.evaluate((who) => {
      const P = [
        { skin: '#f0c8a8', dark: '#cf9a78', hair: '#5a3520', top: '#2f5f8a', wall: ['#d9dfe2', '#9fb0b8'] },
        { skin: '#8a5636', dark: '#643a22', hair: '#17100d', top: '#d8b13c', wall: ['#e8c890', '#a97b45'] },
        { skin: '#c98f63', dark: '#a06a42', hair: '#241812', top: '#a83c4a', wall: ['#7c8f78', '#4c5e4b'] },
        { skin: '#4f3022', dark: '#362016', hair: '#0f0b0a', top: '#e6e0d4', wall: ['#6b7fa6', '#39466a'] },
      ][who]
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720
      const x = c.getContext('2d')!
      const out: string[] = []
      for (let f = 0; f < 24; f++) {
        const sway = Math.sin((f / 24) * Math.PI * 2) * 12
        const g = x.createLinearGradient(0, 0, 1280, 720); g.addColorStop(0, P.wall[0]); g.addColorStop(1, P.wall[1])
        x.fillStyle = g; x.fillRect(0, 0, 1280, 720)
        x.fillStyle = '#ffffff50'; x.fillRect(90, 80, 220, 280); x.fillStyle = '#00000030'; x.fillRect(1010, 250, 190, 470)
        x.save(); x.translate(640 + sway, 0)
        const soft = (cx: number, cy: number, r: number, a: string, b: string) => { const q = x.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.25); q.addColorStop(0, a); q.addColorStop(1, b); return q }
        x.fillStyle = P.hair; x.beginPath(); x.ellipse(0, 250, 135, 165, 0, 0, 7); x.fill()
        x.fillStyle = P.dark; x.fillRect(-48, 370, 96, 110)
        x.fillStyle = P.top; x.beginPath(); x.moveTo(-290, 720); x.quadraticCurveTo(-270, 490, -60, 458); x.quadraticCurveTo(0, 500, 60, 458); x.quadraticCurveTo(270, 490, 290, 720); x.fill()
        x.fillStyle = soft(0, 280, 120, P.skin, P.dark); x.beginPath(); x.ellipse(0, 285, 104, 138, 0, 0, 7); x.fill()
        x.fillStyle = P.hair; x.beginPath(); x.ellipse(0, 185, 112, 62, 0, Math.PI, 0); x.fill(); x.fillRect(-52, 243, 34, 7); x.fillRect(20, 243, 34, 7)
        for (const e of [-36, 36]) { x.fillStyle = '#f6f2ec'; x.beginPath(); x.ellipse(e, 270, 17, 9, 0, 0, 7); x.fill(); x.fillStyle = '#20140e'; x.beginPath(); x.arc(e, 270, 8, 0, 7); x.fill() }
        x.strokeStyle = P.dark; x.lineWidth = 6; x.beginPath(); x.moveTo(2, 275); x.lineTo(-9, 318); x.lineTo(8, 321); x.stroke()
        x.fillStyle = '#9c3f3f'; x.beginPath(); x.ellipse(0, 350, 36, 13, 0, 0, Math.PI); x.fill()
        x.restore()
        out.push(c.toDataURL('image/jpeg', 0.92).split(',')[1])
      }
      return out
    }, i)
    writeFileSync(cameraFile(i), Buffer.concat(frames.map((f) => Buffer.from(f, 'base64'))))
  }
  await browser.close()
}
