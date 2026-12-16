// 作者：DBAA-LCT｜编辑器布局逻辑
// Fit the drawer's content inside the window; photos occupy a single swipe row.
function editorBodyHeight(windowInfo = {}, photoCount = 0, measuredHeight, keyboardHeight = 0) {
  const width = windowInfo.windowWidth || 375
  const height = windowInfo.windowHeight || 667
  const unit = width / 750
  const safeBottom = windowInfo.safeArea && Number.isFinite(windowInfo.safeArea.bottom) && Number.isFinite(windowInfo.screenHeight)
    ? Math.max(0, windowInfo.screenHeight - windowInfo.safeArea.bottom) : 0
  const editor = Number.isFinite(measuredHeight) && measuredHeight > 0
    ? measuredHeight : 88 + (238 + (photoCount ? 236 : 0)) * unit
  const content = editor + 32 + 24 * unit
  const available = keyboardHeight > 0
    ? Math.max(0, Math.floor(height - keyboardHeight - Math.max(44, 104 * unit) - 8))
    : Math.max(80, height * .88 - Math.max(54, 124 * unit) - safeBottom)
  return Math.ceil(keyboardHeight ? available : Math.min(content, available))
}
module.exports = { editorBodyHeight }
