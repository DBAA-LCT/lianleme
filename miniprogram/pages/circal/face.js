// 作者：DBAA-LCT｜时钟表盘外观逻辑
// Dial coordinates adapted from Circal (VSHT3), AGPL-3.0-only.
// See THIRD_PARTY_NOTICES.md and the accompanying LICENSE.
const { readDate } = require('../../utils/planner-calendar')
const { PlanItemKind } = require('../../models/plan-item')

const side = 940
const center = side / 2
// Canvas 无法直接读取页面上的 WXSS 变量，分别对应默认主题和十二月主题。
const paper = {
  face: '#fff', shade: '#f8f7f4', rim: '#e3dfd7', track: '#eeeae4', ink: '#302e29',
  muted: '#716d66', tick: '#aaa59d', accent: '#625e56'
}
const festive = {
  face: '#fffdf8', shade: '#fbf0eb', rim: '#ead7cf', track: '#f1e3dd', ink: '#532b32',
  muted: '#805f60', tick: '#c29e97', accent: '#8b3646'
}
const track = 400
const rim = 421
const arcWidth = 28
const outerLane = 293
// 截止时间是一个时刻而不是一段时长：不占弧线车道，直接把表盘刻度环上对应位置的刻度换成该项颜色。
// 彩色刻度下垫一层底色，盖住原来的小时刻度。
const tickInner = 375
const tickOuter = 394
const tickWidth = 12
const tickHalo = 17
// 同一时刻（或相隔不到 tickCrowd 分钟）的多个截止紧挨着并排错开，间距 tickGap。
const tickGap = 12
const tickCrowd = 14
const day = 1440
const turn = Math.PI * 2
const dateKey = date => date.toISOString().slice(0, 10)
const shiftDays = (date, offset) => dateKey(new Date(+readDate(date) + offset * 86400000))
const angle = (value, period = day) => value / period * turn - Math.PI / 2
const point = (radius, radian) => [center + radius * Math.cos(radian), center + radius * Math.sin(radian)]
const textTime = minute => [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':')
const timeMinute = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

function dialPoint(x, y) {
  const radian = Math.atan2(x - center, center - y)
  return { radius: Math.hypot(x - center, y - center), minute: (radian / turn * day + day) % day }
}

const isDeadline = item => item.end == null || item.end === item.start

function eventLanes(items) {
  const ends = []
  return items.filter(item => item.start != null && !isDeadline(item)).sort((a, b) => a.start - b.start || b.end - a.end).map(item => {
    const start = Math.max(0, Math.min(day - 1, item.start))
    const end = Math.min(day, Math.max(start + 1, item.end))
    const available = ends.findIndex(value => value <= start)
    const lane = available < 0 ? ends.length : available
    ends[lane] = end
    return { item, lane, start, end }
  })
}

function deadlineTicks(items) {
  const ticks = items.filter(item => item.start != null && isDeadline(item)).sort((a, b) => a.start - b.start)
  return ticks.map((item, index) => {
    const taken = new Set()
    for (let prior = index - 1; prior >= 0 && item.start - ticks[prior].start < tickCrowd; prior--) taken.add(ticks[prior].rank)
    let rank = 0
    while (taken.has(rank)) rank++
    item.rank = rank
    return { item, rank, offset: (rank % 2 ? -1 : 1) * Math.ceil(rank / 2) * tickGap }
  })
}

function drawTicks(ctx, items, palette) {
  return deadlineTicks(items).map(({ item, offset }) => {
    ctx.save()
    ctx.translate(center, center)
    ctx.rotate(angle(item.start))
    const stroke = (width, color) => {
      ctx.beginPath()
      ctx.moveTo(tickInner, offset)
      ctx.lineTo(tickOuter, offset)
      ctx.lineWidth = width
      ctx.lineCap = 'round'
      ctx.strokeStyle = color
      ctx.stroke()
    }
    ctx.globalAlpha = item.resolved ? .45 : 1
    stroke(tickHalo, palette.face)
    stroke(tickWidth, item.color)
    ctx.restore()
    ctx.globalAlpha = 1
    return { id: item.id, tick: true, minute: item.start, offset }
  })
}

// 刻线到触点的最短距离：先看触点沿半径方向是否落在刻线上，再看偏离刻线多远。
function tickDistance({ minute, offset }, radius, touchMinute) {
  const gap = ((touchMinute - minute + 2160) % day - 720) / day * turn
  const along = radius * Math.cos(gap)
  return Math.hypot(Math.max(tickInner - along, along - tickOuter, 0), radius * Math.sin(gap) - offset)
}

function arc(ctx, radius, start, end, width, color, round = true) {
  ctx.beginPath()
  ctx.arc(center, center, radius, start, end)
  ctx.lineWidth = width
  ctx.lineCap = round ? 'round' : 'butt'
  ctx.strokeStyle = color
  ctx.stroke()
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, turn)
  ctx.fill()
}

function label(ctx, value, x, y, color, size, weight = '') {
  ctx.fillStyle = color
  ctx.font = `${weight ? weight + ' ' : ''}${size}px Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(value, x, y)
}

function radialLine(ctx, direction, inner, outer, width, color) {
  ctx.beginPath()
  ctx.moveTo(...point(inner, direction))
  ctx.lineTo(...point(outer, direction))
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.stroke()
}

function drawDay(ctx, items, nowMinute, christmas = false) {
  const palette = christmas ? festive : paper
  const surface = ctx.createLinearGradient(center, center - rim, center, center + rim)
  surface.addColorStop(0, palette.face)
  surface.addColorStop(.64, palette.face)
  surface.addColorStop(1, palette.shade)
  dot(ctx, center, center, rim, surface)
  arc(ctx, rim, angle(0), angle(day), 2, palette.rim, false)
  arc(ctx, track, angle(0), angle(day), 2.5, palette.track, false)
  if (nowMinute > 0) {
    ctx.save()
    for (let step = 0; step < 64; step++) {
      ctx.globalAlpha = .18 + .52 * (step / 64) ** 1.4
      const end = Math.min(nowMinute, nowMinute * (step + 1.04) / 64)
      arc(ctx, track, angle(nowMinute * step / 64), angle(end), 3, palette.accent, false)
    }
    ctx.restore()
  }
  for (let half = 0; half < 48; half++) {
    const direction = angle(half * 30)
    const major = half % 12 === 0
    const hour = half % 2 === 0
    radialLine(ctx, direction, major ? 363 : hour ? 375 : 386, 396,
      major ? 4.5 : hour ? 2.8 : 2.5, major ? palette.ink : hour ? palette.muted : palette.tick)
    if (hour) label(ctx, major ? String(half / 2).padStart(2, '0') : String(half / 2),
      ...point(337, direction), major ? palette.ink : palette.muted, major ? 51 : 34, major ? '600' : '400')
  }
  const arcs = eventLanes(items)
  const step = Math.min(39, 120 / Math.max(arcs.reduce((max, item) => Math.max(max, item.lane), 0), 1))
  const width = Math.min(arcWidth, step * .84)
  const targets = arcs.map(({ item, lane, start, end }) => {
    const radius = outerLane - lane * step
    ctx.globalAlpha = item.resolved || item.itemKind === PlanItemKind.EVENT && nowMinute != null && end < nowMinute ? .45 : 1
    arc(ctx, radius, angle(start), angle(end), width, item.color)
    ctx.globalAlpha = 1
    return { id: item.id, radius, start, end }
  })
  // 刻度环上的截止刻度画在小时刻度之上；时间指针最后画。
  const ticks = drawTicks(ctx, items, palette)
  if (nowMinute != null) {
    const direction = angle(nowMinute)
    const hand = ctx.createLinearGradient(...point(205, direction), ...point(track, direction))
    hand.addColorStop(0, palette.rim)
    hand.addColorStop(1, palette.accent)
    radialLine(ctx, direction, 205, track, 3, hand)
    dot(ctx, ...point(track, direction), 5, palette.accent)
  }
  return [...targets, ...ticks]
}

function drawReadout(ctx, heading, detail, christmas = false) {
  const palette = christmas ? festive : paper
  label(ctx, heading, center, detail ? center - 69 : center, palette.ink, detail ? 68 : 82, '400')
  if (!detail) return
  const meta = [detail.timeLabel, detail.status].filter(Boolean).join(' · ')
  ctx.font = '600 48px Arial, sans-serif'
  const width = Math.min(ctx.measureText(detail.title).width, 282)
  dot(ctx, center - width / 2 - 14, center + 10, 9, detail.color)
  ctx.fillStyle = palette.ink
  ctx.textAlign = 'left'
  ctx.fillText(detail.title, center - width / 2 + 4, center + 10, 282)
  ctx.fillStyle = palette.muted
  ctx.font = '36px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(meta, center, center + 72, 280)
}

module.exports = { side, textTime, timeMinute, shiftDays, dialPoint, drawDay, drawReadout, tickDistance,
  tickInner, tickOuter }
