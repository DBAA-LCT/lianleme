// 作者：DBAA-LCT｜生成提醒界面资源
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const directory = new URL('../miniprogram/assets/icons/', import.meta.url)
await mkdir(directory, { recursive: true })
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="#242424" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>'
await sharp(Buffer.from(svg)).png().toFile(fileURLToPath(new URL('reminder.png', directory)))
