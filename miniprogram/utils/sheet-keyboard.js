// 作者：DBAA-LCT｜面板键盘适配逻辑
module.exports = {
  focusSheetField(event) {
    this.sheetField = event.currentTarget.dataset.anchor
    const height = event.detail.height || this.data.sheetKeyboardHeight
    if (height) this.resizeSheetForKeyboard({ detail: { height } })
  },
  blurSheetField(event) {
    if (this.sheetField !== event.currentTarget.dataset.anchor) return
    this.sheetField = ''
    this.clearSheetKeyboardInset()
  },
  watchSheetKeyboard() {
    if (typeof wx === 'undefined' || !wx.onKeyboardHeightChange || !wx.offKeyboardHeightChange || this.sheetKeyboardListener) return
    this.sheetKeyboardListener = ({ height }) => {
      if (height === 0) this.clearSheetKeyboardInset()
    }
    wx.onKeyboardHeightChange(this.sheetKeyboardListener)
  },
  unwatchSheetKeyboard() {
    if (!this.sheetKeyboardListener) return
    wx.offKeyboardHeightChange(this.sheetKeyboardListener)
    this.sheetKeyboardListener = null
  },
  resizeSheetForKeyboard(event) {
    const height = event.detail.height
    if (!Number.isFinite(height) || height < 0 || !this.sheetField) return
    const eventField = event.currentTarget?.dataset?.anchor
    if (eventField && eventField !== this.sheetField) return
    if (!height) return this.clearSheetKeyboardInset()
    const anchor = this.sheetField
    this.setData({ sheetKeyboardHeight: height, sheetScrollTarget: '' }, () => {
      if (this.sheetField === anchor && this.data.sheetKeyboardHeight === height) {
        this.setData({ sheetScrollTarget: anchor })
      }
    })
  },
  clearSheetKeyboardInset() {
    if (this.data.sheetKeyboardHeight || this.data.sheetScrollTarget) {
      this.setData({ sheetKeyboardHeight: 0, sheetScrollTarget: '' })
    }
  },
  resetSheetKeyboard() {
    this.sheetField = ''
    if (!this.data.sheetKeyboardHeight && !this.data.sheetScrollTarget) return
    this.clearSheetKeyboardInset()
    wx.hideKeyboard?.()
  }
}
