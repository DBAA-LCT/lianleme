// 作者：DBAA-LCT｜随笔草稿回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const test = require('node:test')
const assert = require('node:assert/strict')

let app, storage, removedFiles, notices, requests, post, events
const apiPath = require.resolve('../miniprogram/api/request')
const api = {
  async request(...args) { requests.push(args); return { ...post, image_urls: [...post.image_urls] } },
  async downloadImage(url) { return 'preview:' + url },
  async upload() { return '/images/files/new.jpg' },
  errorToast(error) { notices.push(error.message) }
}
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
global.getApp = () => app
let definition
global.Component = value => { definition = value }
require('../miniprogram/components/checkin-note-sheet/index')
const sheet = definition
require('../miniprogram/components/dynamic-editor/index')
const dynamicEditor = definition
const drafts = require('../miniprogram/storage/note-drafts')
const { beijingTodayKey } = require('../miniprogram/utils/habit-calendar')

function setup() {
  storage = new Map(); removedFiles = []; notices = []; requests = []; events = []
  post = { id: 'note-a', content: '原内容', image_urls: ['/images/files/old.jpg'], note_private: false, local_date: '2026-11-16' }
  app = { globalData: { user: { id: 'alice' } }, sessionVersion: 0, ensureLogin: async () => {} }
  app.getProfile = async () => app.globalData.user
  global.wx = {
    getWindowInfo: () => ({ windowHeight: 800 }),
    getStorageSync: key => structuredClone(storage.get(key)),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    removeStorageSync: key => storage.delete(key),
    getStorageInfoSync: () => ({ keys: [...storage.keys()] }),
    showToast: ({ title }) => notices.push(title),
    chooseMedia: ({ success, complete }) => { success({ tempFiles: [{ tempFilePath: '/tmp/photo.jpg' }] }); complete() },
    saveFile: ({ success }) => success({ savedFilePath: '/saved/photo.jpg' }),
    removeSavedFile: ({ filePath }) => removedFiles.push(filePath),
    getFileSystemManager: () => ({ access: ({ success }) => success() })
  }
}

function makeEditor() {
  return { ...sheet.methods, data: { ...structuredClone(sheet.data), checkinId: 'note-a' },
    setData(patch) { Object.assign(this.data, patch) }, selectComponent: () => null,
    triggerEvent: name => events.push(name) }
}

test('the note editor shows the published topic for today without inserting it into the draft', async t => {
  setup()
  const date = beijingTodayKey()
  const question = '今天做这件事时，哪一步最轻松？'
  post = { ...post, project_id: 'reading', local_date: date, content: '', image_urls: [] }
  let finishTopic
  const topicResponse = new Promise(resolve => { finishTopic = resolve })
  const request = t.mock.method(api, 'request', async path => path === '/projects/reading/today-topic' ? topicResponse : post)
  const editor = makeEditor()
  const loading = editor.load()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(editor.data.loading, false)
  assert.equal(editor.data.todayTopic, '')
  finishTopic({ local_date: date, content: question })
  await loading
  assert.equal(editor.data.todayTopic, question)
  assert.equal(editor.data.content, '')
  assert.equal(storage.size, 0)

  post = { ...post, local_date: beijingTodayKey(Date.now() - 24 * 60 * 60 * 1000) }
  await editor.load()
  assert.equal(editor.data.todayTopic, '')
  assert.equal(request.mock.calls.filter(call => call.arguments[0] === '/projects/reading/today-topic').length, 1)
})

test('the topic reply opens and saves a separate note without touching the check-in draft', async t => {
  setup()
  const topic = { local_date: beijingTodayKey(), content: '今天练得怎么样？' }
  const topicPath = '/projects/reading/today-topic/my-note'
  post = { ...post, image_urls: [], local_date: topic.local_date }
  const originalRequest = api.request
  t.mock.method(api, 'request', async (...args) => {
    if (args[0] !== topicPath) return originalRequest(...args)
    requests.push(args)
    return args[1] === 'PATCH' ? { id: 'topic-a' } : { local_date: topic.local_date, content: '', image_urls: [], topic }
  })
  const ordinary = makeEditor()
  await ordinary.load()
  ordinary.setContent({ detail: { value: '打卡草稿' } })
  const editor = makeEditor()
  editor.data.topicReply = { ...topic, project_id: 'reading' }
  await editor.load()
  assert.equal(editor.data.todayTopic, topic.content)
  assert.equal(editor.data.content, '')
  await editor.save({ detail: { value: '今天很顺利' } })
  assert.deepEqual(requests.at(-1), [topicPath, 'PATCH', {
    content: '今天很顺利', image_urls: [], note_private: false, topic
  }])
  assert.equal(drafts.readNoteDraft('alice', 'note-a').content, '打卡草稿')
  assert.deepEqual(events, ['saved'])
  await ordinary.save({ detail: { value: '普通随笔' } })
  assert.deepEqual(requests.at(-1), ['/checkins/note-a', 'PATCH', {
    content: '普通随笔', image_urls: [], note_private: false
  }])
})

test('a fresh note submits the final keyboard text and saves without reopening', async () => {
  setup()
  post = { ...post, content: '', image_urls: [] }
  const editor = makeEditor()
  await editor.load()
  let submitted
  const field = {
    ...dynamicEditor.methods,
    data: { ...dynamicEditor.data, compact: true, canSubmit: true, content: '' },
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent(name, detail) {
      if (name === 'keyboardchange') editor.onKeyboardChange({ detail })
      if (name === 'input') editor.setContent({ detail })
      if (name === 'submit') submitted = editor.save({ detail })
    }
  }
  field.focus({ detail: { height: 280 } })
  field.input({ detail: { value: '今天练得' } })
  assert.equal(editor.data.keyboardHeight, 280)
  field.submit({ detail: { value: { content: '今天练得很开心' } } })
  await submitted
  assert.deepEqual(requests.filter(([, method]) => method === 'PATCH'), [
    ['/checkins/note-a', 'PATCH', { content: '今天练得很开心', image_urls: [], note_private: false }]
  ])
  assert.equal(editor.data.keyboardHeight, 0)
  assert.deepEqual(events, ['saved'])
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
})

test('closing and reopening restores text, persisted photos and privacy; saving removes the draft', async () => {
  setup()
  const editor = makeEditor()
  await sheet.lifetimes.attached.call(editor)
  assert.equal(storage.size, 0)
  editor.setContent({ detail: { value: '未写完的内容' } })
  editor.togglePrivate()
  editor.choosePhotos()
  await editor.close()
  sheet.lifetimes.detached.call(editor)
  const draft = drafts.readNoteDraft('alice', 'note-a')
  assert.equal(draft.content, '未写完的内容')
  assert.equal(draft.notePrivate, true)
  assert.equal(draft.photos[1].path, '/saved/photo.jpg')
  assert.equal(draft.photos[1].persisted, true)
  assert.deepEqual(events, ['close'])
  const reopened = makeEditor()
  await sheet.lifetimes.attached.call(reopened)
  assert.equal(reopened.data.content, '未写完的内容')
  assert.equal(reopened.data.notePrivate, true)
  assert.equal(reopened.data.photos[1].path, '/saved/photo.jpg')
  await reopened.save({ detail: { value: reopened.data.content } })
  assert.deepEqual(requests.at(-1), ['/checkins/note-a', 'PATCH', {
    content: '未写完的内容', image_urls: ['/images/files/old.jpg', '/images/files/new.jpg'], note_private: true
  }])
  sheet.lifetimes.detached.call(reopened)
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
  assert.ok(removedFiles.includes('/saved/photo.jpg'))
})

test('drafts are account scoped and deletion clears only that account, including saved files', async () => {
  setup()
  const alice = makeEditor()
  await alice.load()
  alice.setContent({ detail: { value: 'Alice 草稿' } })
  alice.choosePhotos(); await alice.photoPersistence
  app.globalData.user = { id: 'bob' }
  const bob = makeEditor()
  await bob.load()
  assert.equal(bob.data.content, '原内容')
  bob.setContent({ detail: { value: 'Bob 草稿' } })
  drafts.clearAccountNoteDrafts('alice')
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
  assert.equal(drafts.readNoteDraft('bob', 'note-a').content, 'Bob 草稿')
  assert.deepEqual(removedFiles, ['/saved/photo.jpg'])
  sheet.pageLifetimes.hide.call(alice)
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
})

test('server changes require an explicit restore choice and deleted posts clear old drafts', async () => {
  setup()
  const editor = makeEditor(); await editor.load()
  editor.setContent({ detail: { value: '本机草稿' } })
  post.content = '另一台设备已保存的版本'
  const reopened = makeEditor(); await reopened.load()
  assert.equal(reopened.data.content, post.content)
  assert.equal(reopened.data.draftConflict, true)
  const count = requests.length
  await reopened.save({ detail: { value: '不应提交' } })
  assert.equal(requests.length, count)
  await reopened.restoreDraft()
  assert.equal(reopened.data.content, '本机草稿')
  assert.equal(reopened.data.draftConflict, false)
  post.post_deleted = true
  const deleted = makeEditor(); await deleted.load()
  assert.equal(deleted.data.content, post.content)
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
})

test('expired local photos are visible as an error and cannot be silently omitted on save', async () => {
  setup()
  const editor = makeEditor(); await editor.load()
  editor.choosePhotos(); await editor.photoPersistence
  wx.getFileSystemManager = () => ({ access: ({ fail }) => fail() })
  const reopened = makeEditor(); await reopened.load()
  assert.equal(reopened.data.photos.length, 2)
  assert.equal(reopened.data.photos[1].missing, true)
  assert.match(reopened.data.draftNotice, /失效/)
  await reopened.save({ detail: { value: reopened.data.content } })
  assert.equal(requests.some(([, method]) => method === 'PATCH'), false)
  reopened.removePhoto({ detail: { index: 1 } })
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
})

test('a conflicting save reloads the server note, keeps the draft, and preserves newly private visibility on restore', async () => {
  setup()
  post.note_revision = '1'.repeat(64)
  const editor = makeEditor(); await editor.load()
  editor.setContent({ detail: { value: '另一台设备上编辑的草稿' } })
  const request = api.request
  api.request = async (path, method, body) => {
    if (method === 'PATCH') {
      assert.equal(body.expected_note_revision, '1'.repeat(64))
      throw Object.assign(new Error('冲突'), { code: 'NOTE_CONFLICT', statusCode: 409 })
    }
    return request(path, method, body)
  }
  try {
    Object.assign(post, { content: '已经保存的私密随笔', note_private: true, note_revision: '2'.repeat(64) })
    await editor.save({ detail: { value: editor.data.content } })
    assert.equal(editor.data.draftConflict, true)
    assert.equal(editor.data.content, post.content)
    assert.equal(drafts.readNoteDraft('alice', 'note-a').content, '另一台设备上编辑的草稿')
    assert.deepEqual(events, [])
    await editor.close()
    assert.deepEqual(events, ['close'])
    const reopened = makeEditor(); await reopened.load()
    assert.equal(reopened.data.draftConflict, true)
    await reopened.restoreDraft()
    assert.equal(reopened.data.notePrivate, true)
    assert.equal(reopened.data.content, '另一台设备上编辑的草稿')
    api.request = request
    await reopened.save({ detail: { value: reopened.data.content } })
    assert.equal(requests.at(-1)[2].expected_note_revision, '2'.repeat(64))
    assert.equal(requests.at(-1)[2].note_private, true)
    assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
  } finally { api.request = request }
})

test('saving a check-in note links even zero steps to note visibility without sending a step count', async () => {
  setup()
  post.werun_steps = 0
  const editor = makeEditor()
  await editor.load()
  await editor.save({ detail: { value: '散步' } })
  const body = requests.at(-1)[2]
  assert.equal(body.steps_with_note, true)
  assert.equal(body.werun_steps, undefined)
})

test('reopening an older deleted note finds the matching record among multiple checkins', async () => {
  setup()
  const request = api.request
  const record = { ...post, post_deleted: true, image_urls: [], content: '', note_revision: '3'.repeat(64) }
  const latest = { ...record, id: 'newer' }
  api.request = async path => {
    if (path === '/projects') return [{ id: 'project', title: '阅读', my_checkin: latest, my_checkins: [latest, record] }]
    throw Object.assign(new Error('随笔已删除'), { statusCode: 404 })
  }
  try {
    const editor = makeEditor()
    editor.data.todayProjectId = 'project'
    await editor.load()
    assert.equal(editor.data.post.id, 'note-a')
    api.request = request
    await editor.save({ detail: { value: '重新补写' } })
    assert.equal(requests.at(-1)[0], '/checkins/note-a')
    assert.equal(requests.at(-1)[2].expected_note_revision, record.note_revision)
  } finally { api.request = request }
})

test('oversized screenshots are resized and retried when saving a note', async () => {
  setup()
  const editor = makeEditor(); await editor.load()
  editor.choosePhotos()
  const upload = api.upload
  const paths = []
  api.upload = async path => {
    paths.push(path)
    if (paths.length === 1) throw Object.assign(new Error('图片不能超过 5 MB'), { statusCode: 413 })
    return '/images/files/screenshot.png'
  }
  wx.getImageInfo = ({ success }) => success({ width: 1300, height: 3200 })
  wx.compressImage = ({ src, compressedHeight, success }) => {
    assert.equal(src, '/saved/photo.jpg')
    assert.equal(compressedHeight, 2000)
    success({ tempFilePath: '/tmp/resized.png' })
  }
  try {
    await editor.save({ detail: { value: '截图' } })
    assert.deepEqual(paths, ['/saved/photo.jpg', '/tmp/resized.png'])
    assert.deepEqual(requests.at(-1)[2].image_urls, ['/images/files/old.jpg', '/images/files/screenshot.png'])
  } finally { api.upload = upload }
})

test('a fresh draft written after deleting a post can still be resumed', async () => {
  setup()
  post = { ...post, content: '', image_urls: [], post_deleted: true }
  const editor = makeEditor(); await editor.load()
  editor.setContent({ detail: { value: '重新补写中的随笔' } })
  await editor.close()
  const reopened = makeEditor(); await reopened.load()
  assert.equal(reopened.data.content, '重新补写中的随笔')
})

test('hide persists current edits, while storage failure keeps the editor open', async () => {
  setup()
  const editor = makeEditor(); await editor.load()
  editor.data.content = '切到后台前的内容'
  sheet.pageLifetimes.hide.call(editor)
  assert.equal(drafts.readNoteDraft('alice', 'note-a').content, editor.data.content)
  wx.setStorageSync = () => { throw new Error('storage full') }
  editor.setContent({ detail: { value: '空间不足时继续编辑' } })
  await editor.close()
  assert.deepEqual(events, [])
  assert.match(notices.at(-1), /未能保存/)
})

test('a deleted server record clears its draft and a failed save keeps the edits recoverable', async () => {
  setup()
  const editor = makeEditor(); await editor.load()
  editor.setContent({ detail: { value: '网络失败时保留' } })
  const request = api.request
  try {
    api.request = async () => { throw Object.assign(new Error('网络失败'), { statusCode: 503 }) }
    await editor.save({ detail: { value: editor.data.content } })
    assert.equal(drafts.readNoteDraft('alice', 'note-a').content, '网络失败时保留')
    assert.equal(events.includes('saved'), false)
    api.request = async () => { throw Object.assign(new Error('随笔已删除'), { statusCode: 404 }) }
    const reopened = makeEditor(); await reopened.load()
    assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
    assert.match(reopened.data.loadError, /删除/)
  } finally { api.request = request }
})

test('late photo persistence cannot recreate a draft after account deletion', async () => {
  setup()
  let finishPhoto
  wx.saveFile = ({ success }) => { finishPhoto = () => success({ savedFilePath: '/saved/late.jpg' }) }
  const editor = makeEditor(); await editor.load()
  editor.choosePhotos()
  drafts.clearAccountNoteDrafts('alice')
  app.accountClosed = true; app.sessionVersion++
  finishPhoto(); await editor.photoPersistence
  assert.equal(drafts.readNoteDraft('alice', 'note-a'), null)
  assert.deepEqual(removedFiles, ['/saved/late.jpg'])
})

test('closing waits for photo persistence and cannot race a second save', async () => {
  setup()
  let finishPhoto
  wx.saveFile = ({ success }) => { finishPhoto = () => success({ savedFilePath: '/saved/late.jpg' }) }
  const editor = makeEditor(); await editor.load()
  editor.choosePhotos()
  const closing = editor.close()
  assert.equal(editor.data.closing, true)
  await editor.save({ detail: { value: '关闭期间不能发起保存' } })
  assert.equal(requests.some(([, method]) => method === 'PATCH'), false)
  finishPhoto(); await closing
  assert.deepEqual(events, ['close'])
  assert.equal(drafts.readNoteDraft('alice', 'note-a').photos[1].path, '/saved/late.jpg')
})
