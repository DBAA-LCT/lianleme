// 作者：DBAA-LCT｜表情选择器折叠逻辑
const ROW_HEIGHT = 40

// Project the source row onto the cylindrical lip, extending straight
// outside its visible arc so neighboring rows still meet under clipping.
function edgeProjection(y, edge) {
  const limit = edge * (1 - Math.PI / 2)
  if (y < limit) return y - limit
  return edge * (1 - Math.sin((edge - y) / edge))
}

function foldRows(scrollTop, height, count, foldSize) {
  const styles = {}
  if (!height || !foldSize) return styles
  const remaining = Math.max(0, count * ROW_HEIGHT - height - scrollTop)
  const top = Math.min(foldSize, height / 2, scrollTop / 2)
  const bottom = Math.min(foldSize, height / 2, remaining / 2)
  const project = y => {
    if (top && y < top) return edgeProjection(y, top)
    if (bottom && y > height - bottom) return height - edgeProjection(height - y, bottom)
    return y
  }
  const first = Math.max(0, Math.floor((scrollTop - top) / ROW_HEIGHT))
  const end = Math.min(count, Math.ceil((scrollTop + height + bottom) / ROW_HEIGHT))
  for (let index = first; index < end; index++) {
    const y = index * ROW_HEIGHT - scrollTop
    if (y >= top && y + ROW_HEIGHT <= height - bottom) continue
    const start = project(y)
    const finish = project(y + ROW_HEIGHT)
    const center = (start + finish) / 2
    const edgeWeight = center < top && top ? 1 - Math.max(0, center) / top
      : center > height - bottom && bottom ? 1 - Math.max(0, height - center) / bottom : 0
    const shift = center - y - ROW_HEIGHT / 2
    const scaleX = 1 - .065 * edgeWeight ** 2
    const scaleY = (finish - start) / ROW_HEIGHT
    const brightness = 1 - .3 * edgeWeight ** 1.5
    styles[index] = `transform:translateY(${shift.toFixed(2)}px) scale(${scaleX.toFixed(3)},${scaleY.toFixed(3)});filter:brightness(${brightness.toFixed(3)})`
  }
  return styles
}

module.exports = { ROW_HEIGHT, foldRows }
