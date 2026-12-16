// 作者：DBAA-LCT｜生成爱心图标资源
// Heart paths and particle layout supplied by the user.
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const directory = new URL('../miniprogram/assets/reactions/', import.meta.url)
await fs.mkdir(directory, { recursive: true })
const outline = 'M17.5,1.917a6.4,6.4,0,0,0-5.5,3.3,6.4,6.4,0,0,0-5.5-3.3A6.8,6.8,0,0,0,0,8.967c0,4.547,4.786,9.513,8.8,12.88a4.974,4.974,0,0,0,6.4,0C19.214,18.48,24,13.514,24,8.967A6.8,6.8,0,0,0,17.5,1.917Zm-3.585,18.4a2.973,2.973,0,0,1-3.83,0C4.947,16.006,2,11.87,2,8.967a4.8,4.8,0,0,1,4.5-5.05A4.8,4.8,0,0,1,11,8.967a1,1,0,0,0,2,0,4.8,4.8,0,0,1,4.5-5.05A4.8,4.8,0,0,1,22,8.967C22,11.87,19.053,16.006,13.915,20.313Z'
const filled = 'M17.5,1.917a6.4,6.4,0,0,0-5.5,3.3,6.4,6.4,0,0,0-5.5-3.3A6.8,6.8,0,0,0,0,8.967c0,4.547,4.786,9.513,8.8,12.88a4.974,4.974,0,0,0,6.4,0C19.214,18.48,24,13.514,24,8.967A6.8,6.8,0,0,0,17.5,1.917Z'
const likeRed = '#FF3232'
for (const [name, path, color] of [['heart-outline', outline, '#242424'], ['heart-filled', filled, likeRed]]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="108" height="108" viewBox="0 0 24 24"><path fill="${color}" d="${path}"/></svg>`
  await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL(`${name}.png`, directory)))
}
const rays = ['10,10 20,20', '10,50 20,50', '20,80 30,70', '90,10 80,20', '90,50 80,50', '80,80 70,70']
const particleSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 100 100">${rays.map(points => `<polygon points="${points}" fill="${likeRed}" stroke="${likeRed}" stroke-width="2"/>`).join('')}</svg>`
await sharp(Buffer.from(particleSvg)).png().toFile(fileURLToPath(new URL('heart-celebrate.png', directory)))
