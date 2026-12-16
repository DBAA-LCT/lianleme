// 作者：DBAA-LCT｜面板键盘适配回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const sheetKeyboard = require('../miniprogram/utils/sheet-keyboard')

function form() {
  return {
    ...sheetKeyboard,
    data: { sheetKeyboardHeight: 0, sheetScrollTarget: '' },
    updates: [],
    setData(patch, complete) {
      Object.assign(this.data, patch)
      if (complete) this.updates.push(complete)
    }
  }
}

test('resizing the sheet scrolls to the field that currently has focus', () => {
  const page = form()
  page.focusSheetField({ currentTarget: { dataset: { anchor: 'work-days' } }, detail: {} })
  page.resizeSheetForKeyboard({ detail: { height: 260 } })
  page.focusSheetField({ currentTarget: { dataset: { anchor: 'rest-days' } }, detail: {} })

  assert.equal(page.data.sheetKeyboardHeight, 260)
  page.updates.shift()()
  assert.equal(page.data.sheetScrollTarget, '')
  page.updates.shift()()
  assert.equal(page.data.sheetScrollTarget, 'rest-days')

  page.resizeSheetForKeyboard({ detail: { height: 0 } })
  assert.deepEqual(page.data, { sheetKeyboardHeight: 0, sheetScrollTarget: '' })
})

test('closing a sheet clears the keyboard inset and ignores delayed updates', () => {
  const page = form()
  let dismissed = false
  const oldWx = global.wx
  global.wx = { hideKeyboard() { dismissed = true } }
  try {
    page.focusSheetField({ currentTarget: { dataset: { anchor: 'name' } }, detail: { height: 300 } })
    page.resetSheetKeyboard()
    page.updates.shift()()
    page.resizeSheetForKeyboard({ detail: { height: 340 } })
    assert.equal(dismissed, true)
    assert.deepEqual(page.data, { sheetKeyboardHeight: 0, sheetScrollTarget: '' })
  } finally {
    global.wx = oldWx
  }
})

test('keyboard dismissal clears the inset even if the input never emits a height change', t => {
  const page = form()
  let listener
  const oldWx = global.wx
  global.wx = {
    onKeyboardHeightChange(callback) { listener = callback },
    offKeyboardHeightChange(callback) { assert.equal(callback, listener); listener = undefined }
  }
  t.after(() => { global.wx = oldWx })
  const name = { currentTarget: { dataset: { anchor: 'name' } }, detail: { height: 300 } }
  page.watchSheetKeyboard()
  page.focusSheetField(name)
  page.updates.shift()()
  assert.equal(page.data.sheetScrollTarget, 'name')
  listener({ height: 0 })
  assert.deepEqual(page.data, { sheetKeyboardHeight: 0, sheetScrollTarget: '' })

  page.focusSheetField(name)
  page.blurSheetField(name)
  page.resizeSheetForKeyboard(name)
  page.updates.shift()()
  assert.deepEqual(page.data, { sheetKeyboardHeight: 0, sheetScrollTarget: '' })
  page.unwatchSheetKeyboard()
  assert.equal(listener, undefined)
})
