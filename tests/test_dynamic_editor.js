// 作者：DBAA-LCT｜动态编辑器回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { editorDelta, editorImage, editorText, selectableEmoji, splitEmoji } = require('../miniprogram/utils/fluent-emoji')
const { foldRows } = require('../miniprogram/components/emoji-picker/fold')
let definition
global.Component = value => { definition = value }
require('../miniprogram/components/dynamic-editor/index')
let pickerDefinition
global.Component = value => { pickerDefinition = value }
require('../miniprogram/components/emoji-picker/index')
delete global.Component
function editor(data = {}) {
  return { ...definition.methods, data: { ...definition.data, content: '', photos: [], busy: false, canSubmit: true, ...data },
    events: [], setData(patch) { Object.assign(this.data, patch) }, triggerEvent(name, detail) { this.events.push({ name, detail }) } }
}
const emojiEvent = value => ({ detail: { value } })
test('the folded gallery displays and searches only the smileys and people group', () => {
  const picker = {
    ...pickerDefinition.methods, data: { ...pickerDefinition.data },
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent(name, detail) { this.selection = { name, detail } }
  }
  pickerDefinition.lifetimes.attached.call(picker)
  assert.equal(picker.data.rows[0].title, '表情与人物')
  assert.equal(picker.data.rows[1].items.length, 9)
  const { group } = require('../miniprogram/components/emoji-picker/gallery')
  assert.deepEqual(picker.data.rows.filter(row => row.title).map(row => row.title), ['表情与人物'])
  assert.deepEqual(picker.data.rows.flatMap(row => row.items || []).map(item => item.value), group.emoji.split(' '))
  picker.searchInput({ detail: { value: 'CAT' } })
  const results = picker.data.rows.flatMap(row => row.items || [])
  assert.ok(results.some(item => item.value === '😺'))
  assert.ok(!results.some(item => item.value === '🐈'))
  picker.pick({ currentTarget: { dataset: { value: '😺' } } })
  assert.deepEqual(picker.selection, { name: 'pick', detail: { value: '😺' } })
  for (const value of ['🐈', '🍎', 'unmatched-emoji']) {
    picker.searchInput({ detail: { value } })
    assert.deepEqual(picker.data.rows, [])
  }
})
test('folds transform edge rows, preserve the middle and respect scroll boundaries', () => {
  assert.equal(foldRows(0, 240, 20, 42)[0], undefined)
  const middle = foldRows(80, 240, 20, 42)
  assert.match(middle[2], /scale\(0\.\d+,0\.\d+\)/)
  assert.equal(middle[5], undefined)
  assert.ok(Object.keys(middle).some(index => Number(index) >= 7))
  assert.equal(foldRows(560, 240, 20, 42)[19], undefined)
  assert.deepEqual(foldRows(80, 240, 20, 0), {})
})
test('omitted emoji stay as native text while kept skin tones can still render artwork', () => {
  assert.ok(selectableEmoji.every(({ value, group }) =>
    !['旗帜', '符号'].includes(group) && !/\uD83C[\uDFFC-\uDFFF]/.test(value)))
  assert.ok(selectableEmoji.some(item => item.value === '💪🏻'))
  assert.ok(!selectableEmoji.some(item => item.value === '💪'))
  assert.deepEqual(splitEmoji('🏳️‍🌈✅🍎🐈'), [{ offset: 0, text: '🏳️‍🌈✅🍎🐈' }])
  assert.equal(editorImage('🐈'), undefined)
  assert.match(splitEmoji('💪🏽')[0].src, /flexed_biceps_3d_medium\.png$/)
})
test('the static picker excludes entries that only have an animated source', () => {
  const [handshake] = splitEmoji('🤝🏻')
  assert.match(handshake.motion, /_animated_light\.png$/)
  assert.equal(handshake.src, '')
  assert.ok(!selectableEmoji.some(item => item.value === '🤝🏻'))
})
test('a non-bundled emoji inserts at the remembered cursor', () => {
  const choice = selectableEmoji.find(item => item.value === '😺')
  assert.match(choice.src, /^https:\/\/raw\.githubusercontent\.com\//)
  const value = editor({ content: 'A B' })
  value.caret = 1
  value.toggleEmojiPicker()
  value.insertEmoji(emojiEvent(choice.value))
  assert.equal(value.data.emojiOpen, false)
  assert.equal(value.events[0].detail.value, 'A😺 B')
})
test('Fluent rendering keeps unsupported joined sequences whole as native text', () => {
  const parts = splitEmoji('今天💪‍🪄💪🏽🏃‍♀️\n❤️📚')
  assert.deepEqual(parts.map(part => part.text), ['今天💪‍🪄', '💪🏽', '🏃‍♀️\n❤️📚'])
  assert.equal(parts[0].src, undefined)
  assert.match(parts[1].src, /flexed_biceps_3d_medium\.png$/)
  assert.equal(parts[2].src, undefined)
})
test('rich editor round-trips retained image emoji and omitted native emoji', () => {
  const original = '今天🐈和💪🏽，真棒😺❤️\n\n'
  const delta = editorDelta(original)
  assert.equal(delta.ops.filter(op => op.insert.image).length, 2)
  assert.equal(editorText(delta), original)
  assert.equal(editorText({ ops: [{ insert: '文字' }, { insert: { image: 'https://example.test/photo.png' } }, { insert: '\n' }] }), '文字')
})
test('a picker choice inserts a static inline image and submits the latest Unicode draft', () => {
  const value = editor({ content: '今天' })
  let delta
  value.context = {
    insertImage(options) {
      assert.equal(options.src, editorImage('😺'))
      assert.match(options.src, /grinning_cat_3d\.png$/)
      assert.equal(options.nowrap, true)
      delta = { ops: [{ insert: '今天' }, { insert: { image: options.src } }, { insert: '\n' }] }
      options.success()
    },
    getContents(options) { options.success({ delta }); options.complete() },
    blur() {}
  }
  value.insertEmoji({ detail: { value: '😺', animated: true } })
  assert.equal(value.events[0].detail.value, '今天😺')
  delta.ops[2].insert = '来啦\n'
  value.submit()
  assert.deepEqual(value.events.at(-1), { name: 'submit', detail: { value: '今天😺来啦' } })
})
test('picker choices insert into the native caret without submitting or replacing the draft', () => {
  const value = editor({ content: '今天练了' })
  value.blur({ detail: { cursor: 2 } })
  value.insertEmoji(emojiEvent('😊'))
  assert.deepEqual(value.events, [{ name: 'input', detail: { value: '今天😊练了' } }])
  assert.equal(value.data.cursor, 4)
  assert.equal(value.data.requestedFocus, true)
  assert.equal(value.data.content, '今天练了')
  const existing = editor({ content: 'A😊B' })
  existing.caret = 2
  existing.insertEmoji(emojiEvent('😞'))
  assert.equal(existing.events[0].detail.value, 'A😞😊B')
})
test('picker insertion respects the character limit and ignores an empty choice', () => {
  const value = editor({ content: 'a'.repeat(999) })
  const notices = []
  global.wx = { showToast: options => notices.push(options.title) }
  try {
    value.insertEmoji(emojiEvent('😊'))
    value.insertEmoji(emojiEvent(''))
    assert.deepEqual(value.events, [])
    assert.equal(notices.length, 1)
  } finally { delete global.wx }
})
test('the same editor handles local photos and existing uploaded photos without losing their source', () => {
  const value = editor()
  definition.observers.photos.call(value, ['wxfile://new', { key: 'saved', url: '/images/files/old', path: 'wxfile://downloaded' }])
  assert.deepEqual(value.data.photoItems.map(photo => photo.path), ['wxfile://new', 'wxfile://downloaded'])
  assert.equal(value.data.photoItems[1].url, '/images/files/old')
  value.data.photos = value.data.photoItems
  value.removePhoto({ currentTarget: { dataset: { index: '1' } } })
  assert.deepEqual(value.events, [{ name: 'removephoto', detail: { index: 1 } }])
  value.removePhoto({ currentTarget: { dataset: { index: -1 } } })
  assert.equal(value.events.length, 1)
})
test('saving blocks edits, photo changes, privacy changes and duplicate submission', () => {
  const value = editor({ busy: true, photos: ['photo'] })
  value.input({ detail: { value: 'changed' } }); value.insertEmoji(emojiEvent('😊'))
  value.choosePhotos(); value.removePhoto({ currentTarget: { dataset: { index: 0 } } })
  value.togglePrivate(); value.submit()
  assert.deepEqual(value.events, [])
  value.data.busy = false
  value.choosePhotos(); value.togglePrivate(); value.submit()
  assert.deepEqual(value.events.map(event => event.name), ['choosephotos', 'privatechange', 'input', 'submit'])
  value.data.photos = Array(9).fill('photo'); value.choosePhotos()
  value.data.canSubmit = false; value.submit()
  assert.equal(value.events.length, 4)
})

test('the quick menu closes without changing privacy unless the other option is selected', () => {
  const value = editor({ notePrivate: false })
  const option = privacy => ({ currentTarget: { dataset: { private: privacy } } })

  value.togglePrivacyMenu()
  assert.equal(value.data.privacyMenuOpen, true)
  value.closePrivacyMenu()
  value.selectPrivacy(option(true))
  assert.deepEqual(value.events, [])

  value.togglePrivacyMenu()
  value.selectPrivacy(option(false))
  assert.equal(value.data.privacyMenuOpen, false)
  assert.deepEqual(value.events, [])

  value.togglePrivacyMenu()
  value.selectPrivacy(option(true))
  assert.equal(value.data.privacyMenuOpen, false)
  assert.deepEqual(value.events.map(event => event.name), ['privatechange'])

  value.data.privateProject = true
  value.togglePrivacyMenu()
  assert.equal(value.data.privacyMenuOpen, false)
})

test('a touch selection uses the native selected range and ignores late blur from before insertion', () => {
  const value = editor({ content: '今天练了', focused: true })
  let complete
  global.wx = { getSelectedTextRange(options) { complete = options.complete } }
  try {
    value.caret = 0
    value.insertEmoji(emojiEvent('😊'))
    assert.equal(value.data.selectingEmoji, true)
    value.submit()
    assert.deepEqual(value.events, [])
    complete({ start: 2, end: 4 })
    assert.equal(value.events[0].detail.value, '今天😊')
    assert.equal(value.data.cursor, 4)
    value.blur({ detail: { value: '今天练了', cursor: 2 } })
    assert.equal(value.data.focused, true)
  assert.equal(value.data.requestedFocus, true)
    assert.equal(value.caret, 4)
  } finally { delete global.wx }
})

test('form submission flushes the native final composition instead of waiting for blur', () => {
  const value = editor({ content: '原草稿', focused: true, keyboardHeight: 300 })
  value.submit({ detail: { value: { content: '输入法刚确认的文字' } } })
  assert.deepEqual(value.events, [
    { name: 'input', detail: { value: '输入法刚确认的文字' } },
    { name: 'submit', detail: { value: '输入法刚确认的文字' } }
  ])
  assert.equal(value.data.keyboardHeight, 0)
})

test('keyboard height changes follow the native keyboard and cannot resurrect tools on a hidden page', () => {
  const value = editor()
  let updates = 0
  const setData = value.setData
  value.setData = function(patch) { updates++; setData.call(this, patch) }
  value.keyboardChange({ detail: { height: 300 } })
  assert.equal(value.data.keyboardHeight, 300)
  value.keyboardChange({ detail: { height: 300 } })
  assert.equal(updates, 1)
  value.keyboardChange({ detail: { height: NaN } })
  assert.equal(updates, 1)
  definition.pageLifetimes.hide.call(value)
  value.keyboardChange({ detail: { height: 300 } })
  assert.equal(value.data.keyboardHeight, 0)
  definition.pageLifetimes.show.call(value)
  value.focus({ detail: { height: 260 } })
  assert.equal(value.data.keyboardHeight, 260)
  value.dismissKeyboard()
  assert.equal(value.data.keyboardHeight, 0)
})

test('the compact editor moves its sheet once and resets the offset when dismissing the keyboard', () => {
  const value = editor({ compact: true })
  value.focus({ detail: { height: 300 } })
  value.keyboardChange({ detail: { height: 300 } })
  value.dismissKeyboard()
  assert.deepEqual(value.events, [
    { name: 'keyboardchange', detail: { height: 300 } },
    { name: 'keyboardchange', detail: { height: 0 } }
  ])
  const { editorBodyHeight } = require('../miniprogram/utils/editor-layout')
  const info = { windowWidth: 390, windowHeight: 620, screenHeight: 820, safeArea: { bottom: 784 } }
  const height = editorBodyHeight(info, 1, 440, 300)
  assert.ok(height + 104 * 390 / 750 <= 320)
  assert.ok(height < editorBodyHeight(info, 1, 440))
})

test('native textarea focus updates styling without issuing another focus command', () => {
  const value = editor({ compact: true })
  value.focus({ detail: { height: 300 } })
  value.focus({ detail: { height: 0 } })
  assert.equal(value.data.focused, true)
  assert.equal(value.data.requestedFocus, false)
  assert.deepEqual(value.events, [{ name: 'keyboardchange', detail: { height: 300 } }])

  value.blur({ detail: { cursor: 0 } })
  value.keyboardChange({ detail: { height: 0 } })
  value.insertEmoji(emojiEvent('😊'))
  assert.equal(value.data.requestedFocus, true)
  value.dismissKeyboard()
  assert.equal(value.data.requestedFocus, false)
})

test('compact sheets use a textarea and keep keyboard positioning in the sheet during emoji search', () => {
  const { readFileSync } = require('node:fs')
  const path = require('node:path')
  const template = readFileSync(path.join(__dirname, '../miniprogram/components/dynamic-editor/index.wxml'), 'utf8')
  assert.ok(template.includes('<editor wx:if="{{!compact && !nativeFallback}}"'))
  assert.match(template, /<textarea[^>]+\bfocus="{{requestedFocus}}"/)
  assert.match(template, /<textarea[^>]+\sfixed="{{compact}}"/)
  assert.ok(template.includes('adjust-position="{{!compact}}"'))
  const value = editor({ compact: true, content: '保留草稿', photos: ['photo'], emojiOpen: true })
  let keyboard
  global.wx = { onKeyboardHeightChange(listener) { keyboard = listener } }
  try {
    definition.lifetimes.attached.call(value)
    keyboard({ height: 300 })
    value.keyboardChange({ detail: { height: 300 } })
    keyboard({ height: 0 })
    assert.deepEqual(value.events, [
      { name: 'keyboardchange', detail: { height: 300 } },
      { name: 'keyboardchange', detail: { height: 0 } }
    ])
    assert.equal(value.data.content, '保留草稿')
    assert.deepEqual(value.data.photos, ['photo'])
  } finally { delete global.wx }
})

test('a native selection failure falls back to the remembered caret and delayed replies cannot edit a hidden draft', () => {
  const value = editor({ content: '日常', focused: true })
  value.caret = 1
  let complete
  global.wx = { getSelectedTextRange(options) { complete = options.complete } }
  try {
    value.insertEmoji(emojiEvent('😞')); complete({ errMsg: 'unsupported' })
    assert.equal(value.events[0].detail.value, '日😞常')
    value.insertEmoji(emojiEvent('😊'))
    definition.pageLifetimes.hide.call(value)
    complete({ start: 0, end: 0 })
    assert.equal(value.events.length, 1)
    assert.equal(value.data.selectingEmoji, false)
  } finally { delete global.wx }
})

test('tapping a photo opens the native preview with only loaded photos and preserves the draft', () => {
  const value = editor({ content: '保留草稿', keyboardHeight: 260,
    photoItems: [{ path: 'wxfile://a' }, { path: '' }, { path: 'wxfile://b' }] })
  let preview
  global.wx = { previewImage(options) { preview = options } }
  try {
    value.previewPhoto({ currentTarget: { dataset: { index: 2 } } })
    assert.deepEqual(preview, { current: 'wxfile://b', urls: ['wxfile://a', 'wxfile://b'] })
    assert.equal(value.data.content, '保留草稿')
    assert.equal(value.data.keyboardHeight, 0)
    assert.deepEqual(value.events, [])
  } finally { delete global.wx }
})

test('the compact drawer fits a small phone and extra photos do not grow it vertically', () => {
  const { editorBodyHeight } = require('../miniprogram/utils/editor-layout')
  for (const info of [{ windowWidth: 320, windowHeight: 480 }, { windowWidth: 375, windowHeight: 667, screenHeight: 812, safeArea: { bottom: 778 } }]) {
    const empty = editorBodyHeight(info, 0)
    const one = editorBodyHeight(info, 1)
    const nine = editorBodyHeight(info, 9)
    assert.equal(one, nine)
    assert.ok(empty < one)
    const safeBottom = info.safeArea ? info.screenHeight - info.safeArea.bottom : 0
    assert.ok(one + 104 * info.windowWidth / 750 + safeBottom <= info.windowHeight * .88 + 1)
    const oversized = editorBodyHeight(info, 9, 1000)
    assert.ok(oversized + 104 * info.windowWidth / 750 + safeBottom <= info.windowHeight * .88 + 1)
  }
  assert.ok(Number.isFinite(editorBodyHeight({ screenHeight: 800, safeArea: {} }, 1)))
})
