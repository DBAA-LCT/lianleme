// 作者：DBAA-LCT｜分享海报逻辑
// The preview, WeChat share, and saved image use the same landscape card.
const { avatarInitial } = require('../../utils/avatar')
const { projectIconSource } = require('../../utils/project-icons')

const { publicAsset, downloadPublicAsset } = require('../../utils/public-asset')

const palettes = [
  { paper: '#F7FAF4', background: '#E2EFDA', badge: '#F5FAF1', accent: '#35563A', ink: '#1E3121' },
  { paper: '#F6F9FC', background: '#E1EEF8', badge: '#F3F9FD', accent: '#285471', ink: '#193247' },
  { paper: '#FCF8F3', background: '#F6E5D3', badge: '#FFF7EC', accent: '#754529', ink: '#39281F' },
  { paper: '#FCF7F7', background: '#F5E0E5', badge: '#FFF4F6', accent: '#783C50', ink: '#3E2530' },
  { paper: '#FBF8F1', background: '#F3EACD', badge: '#FFF9E8', accent: '#64501F', ink: '#382E1A' },
  { paper: '#FAF9F6', background: '#EEE7FB', badge: '#FAF6FF', accent: '#5B447E', ink: '#292331' }
]

function pickSharePalette() {
  return palettes[Math.floor(Math.random() * palettes.length)]
}

function linesFor(ctx, value, width, maxLines) {
  const chars = Array.from(String(value || ''))
  const lines = []
  let line = ''
  for (let index = 0; index < chars.length; index++) {
    const char = chars[index]
    if (char === '\n' || ctx.measureText(line + char).width > width) {
      if (lines.length === maxLines - 1) {
        while (line && ctx.measureText(line + '…').width > width) line = Array.from(line).slice(0, -1).join('')
        lines.push(line + '…')
        return lines
      }
      lines.push(line)
      line = char === '\n' ? '' : char
    } else line += char
  }
  if (line || !lines.length) lines.push(line)
  return lines
}

function rounded(ctx, x, y, width, height, radius, color) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

async function loadImage(canvas, path) {
  const source = await downloadPublicAsset(path)
  return new Promise((resolve, reject) => {
    const image = canvas.createImage()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('照片暂时加载失败，请重试'))
    image.src = source
  })
}

function drawCroppedImage(ctx, image, x, y, width, height, radius, background) {
  ctx.save()
  rounded(ctx, x, y, width, height, radius, background)
  ctx.clip()
  const scale = Math.max(width / image.width, height / image.height)
  const scaledWidth = image.width * scale
  const scaledHeight = image.height * scale
  ctx.drawImage(image, x + (width - scaledWidth) / 2, y + (height - scaledHeight) / 2, scaledWidth, scaledHeight)
  ctx.restore()
}

function drawNote(ctx, lines, y, width, palette) {
  const lineHeight = 25
  const firstBaseline = 29
  const height = firstBaseline + (lines.length - 1) * lineHeight + 12
  rounded(ctx, 58, y, width, height, 15, palette.badge)
  ctx.fillStyle = palette.ink
  ctx.font = '23px sans-serif'
  lines.forEach((line, index) => ctx.fillText(line, 72, y + firstBaseline + index * lineHeight))
}

async function drawShareCard(canvas, record, options, photoPath, avatarPath, palette = palettes[0]) {
  const width = 660
  const height = 528
  const ctx = canvas.getContext('2d')
  const hasPhoto = !!(options.include_photo && photoPath)
  const iconPath = projectIconSource(record.emoji)
  const projectIcon = iconPath ? await loadImage(canvas, iconPath).catch(() => null) : null
  const textWidth = hasPhoto ? 286 : projectIcon ? 304 : 544
  const content = options.include_note ? record.content : ''
  canvas.width = width * 2
  canvas.height = height * 2
  ctx.scale(2, 2)
  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, width, height)
  rounded(ctx, 28, 28, width - 56, height - 56, 32, palette.background)
  ctx.font = 'bold 23px sans-serif'
  const iconSpace = projectIcon ? 36 : 0
  const [projectLine] = linesFor(ctx, record.title, 350 - iconSpace, 1)
  rounded(ctx, 58, 51, ctx.measureText(projectLine).width + 34 + iconSpace, 47, 17, palette.badge)
  if (projectIcon) ctx.drawImage(projectIcon, 71, 62, 25, 25)
  ctx.fillStyle = palette.accent
  ctx.fillText(projectLine, 75 + iconSpace, 83)
  ctx.font = '22px sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(record.date.replace(/-/g, '.'), 602, 83)
  ctx.textAlign = 'left'
  ctx.fillStyle = palette.accent
  ctx.font = '30px sans-serif'
  ctx.fillText(linesFor(ctx, '今天我' + record.action_label, textWidth, 1)[0], 58, 180)
  const question = '你' + record.title + '？'
  let fontSize = hasPhoto || projectIcon ? 68 : 88
  for (;;) {
    ctx.font = `bold ${fontSize}px sans-serif`
    if (fontSize <= 38 || ctx.measureText(question).width <= textWidth) break
    fontSize -= 2
  }
  ctx.fillStyle = palette.ink
  const headlineBaseline = hasPhoto ? 254 : 264
  ctx.fillText(linesFor(ctx, question, textWidth, 1)[0], 58, headlineBaseline)
  if (hasPhoto) {
    const image = await loadImage(canvas, photoPath)
    drawCroppedImage(ctx, image, 372, 132, 230, 230, 20, palette.badge)
  } else if (projectIcon) {
    rounded(ctx, 379, 203, 206, 110, 51, palette.badge)
    ctx.drawImage(projectIcon, 395, 156, 182, 182)
  }
  if (content) {
    ctx.font = '23px sans-serif'
    const noteLines = linesFor(ctx, content, textWidth - 28, hasPhoto ? 2 : 1)
    drawNote(ctx, noteLines, headlineBaseline + 24, textWidth, palette)
  } else {
    ctx.strokeStyle = palette.accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(58, headlineBaseline + 18)
    ctx.quadraticCurveTo(133, headlineBaseline + 10, 211, headlineBaseline + 16)
    ctx.stroke()
  }
  if (options.include_topic && record.topic) {
    ctx.fillStyle = palette.accent
    ctx.font = '20px sans-serif'
    ctx.fillText(linesFor(ctx, '# ' + record.topic, 544, 1)[0], 58, 382)
  }
  const footer = height - 76
  ctx.save()
  ctx.globalAlpha = 0.2
  ctx.fillStyle = palette.accent
  ctx.fillRect(58, footer - 62, 544, 1)
  ctx.restore()
  const avatar = avatarPath ? await loadImage(canvas, avatarPath).catch(() => null) : null
  if (avatar && avatar.width && avatar.height) {
    drawCroppedImage(ctx, avatar, 58, footer - 42, 58, 58, 29, palette.badge)
  } else {
    rounded(ctx, 58, footer - 42, 58, 58, 29, palette.badge)
    ctx.fillStyle = palette.accent
    ctx.font = 'bold 22px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(avatarInitial(record.nickname), 87, footer - 5)
    ctx.textAlign = 'left'
  }
  rounded(ctx, 96, footer - 3, 22, 22, 11, '#D7ED68')
  ctx.strokeStyle = '#343D19'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(102, footer + 8)
  ctx.lineTo(106, footer + 12)
  ctx.lineTo(112, footer + 4)
  ctx.stroke()
  const statusText = '已打卡'
  const statusGap = 12
  ctx.font = '22px sans-serif'
  const statusWidth = ctx.measureText(statusText).width
  ctx.font = 'bold 23px sans-serif'
  const [nickname] = linesFor(ctx, record.nickname, 225 - statusWidth - statusGap, 1)
  const nicknameWidth = ctx.measureText(nickname).width
  ctx.fillStyle = palette.ink
  ctx.fillText(nickname, 130, footer - 5)
  ctx.font = '22px sans-serif'
  ctx.fillStyle = palette.accent
  ctx.fillText(statusText, 130 + nicknameWidth + statusGap, footer - 5)
  if (options.show_streak && record.streak) {
    ctx.textAlign = 'right'
    ctx.font = '22px sans-serif'
    ctx.fillStyle = palette.accent
    ctx.fillText('已连续 ' + record.streak + ' 天', 602, footer - 5)
    ctx.textAlign = 'left'
  }
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas,
    width: canvas.width, height: canvas.height, destWidth: canvas.width, destHeight: canvas.height,
    fileType: 'png', success: result => resolve({ path: result.tempFilePath, width, height }),
    fail: () => reject(new Error('卡片生成失败，请重试')) }))
}

const projectInviteCover = publicAsset('illustrations/project-invite-cover.png')

async function drawProjectInviteCover(canvas, title) {
  const image = await loadImage(canvas, projectInviteCover)
  canvas.width = 640
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  ctx.font = '600 34px sans-serif'
  ctx.fillStyle = '#455F76'
  linesFor(ctx, title, 260, 2).forEach((line, index) => ctx.fillText(line, 65, 313 + index * 42))
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({ canvas,
    width: 640, height: 512, destWidth: 640, destHeight: 512, fileType: 'png',
    success: result => resolve(result.tempFilePath), fail: reject }))
}

module.exports = { drawShareCard, linesFor, pickSharePalette, projectInviteCover, drawProjectInviteCover }
