// 作者：DBAA-LCT｜分享回归测试
// 这些用例覆盖分享、组队、话题等社交能力：测试期间打开社交开关，个人模式用例见 test_personal_mode.js。
require('../miniprogram/config').SOCIAL_ENABLED = true
const assert = require('node:assert/strict')
const test = require('node:test')
const vm = require('node:vm')
const fs = require('node:fs')
const path = require('node:path')
const { linesFor, pickSharePalette, projectInviteCover } = require('../miniprogram/pages-projects/utils/share-poster')
const { defaultAvatarPathFor } = require('../miniprogram/utils/avatar')
const { publicAsset } = require('../miniprogram/utils/public-asset')
const { shareToday } = require('../miniprogram/utils/share-today')

const coverScenes = ['water', 'workout', 'meal', 'study', 'clean']

function assertTodayShare(card) {
  assert.equal(card.title, '你练了么')
  assert.equal(card.path, '/pages/spider-track-preview/index')
  assert.ok(coverScenes.some(scene => card.imageUrl === publicAsset('brand/share-posters/' + scene + '.jpg')))
}

test('each random selection uses a hosted poster and opens Today', t => {
  let roll = 0
  t.mock.method(Math, 'random', () => roll)
  coverScenes.forEach((scene, index) => {
    roll = (index + 0.5) / coverScenes.length
    const card = shareToday()
    assertTodayShare(card)
    assert.equal(card.imageUrl, publicAsset('brand/share-posters/' + scene + '.jpg'))
    assert.ok(fs.existsSync(path.join(__dirname, '../static/miniprogram/brand/share-posters', scene + '.jpg')))
  })
})

const fixture = { checkin_id: 'record', project_id: 'habit', title: '练了么', action_label: '练了',
  date: '2026-11-04', nickname: '小林', content: '今天跑了五公里', image_url: '/images/files/photo.png', streak: 7 }
const tick = () => new Promise(resolve => setImmediate(resolve))
function page(name) {
  const calls = [], errors = [], navigation = []
  let logins = 0, definition
  const app = { globalData: {}, ensureLogin: async () => { logins++ } }
  const api = {
    request: async (...args) => { calls.push(args); return args[0].endsWith('/share-preview') ? fixture : { id: 'a'.repeat(32) } },
    downloadImage: async () => '/local-photo.png', errorToast: error => errors.push(error.message)
  }
  const wx = { switchTab: options => navigation.push(options.url), reLaunch: options => navigation.push(options.url),
    previewImage() {}, showToast() {} }
  const renderer = { drawShareCard: async () => ({ path: '/cover.png' }), drawProjectInviteCover: async () => '/invite-cover.png' }
  const routes = {
    'plan-schedule': 'pages-projects/plan-schedule/index',
    'project-invite': 'pages-projects/project-invite/project-invite',
    'share-preview': 'pages-projects/share-preview/share-preview',
    'share-detail': 'pages/share-detail/share-detail'
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../miniprogram', routes[name] + '.js'), 'utf8'), {
    require: name => {
      if (name.endsWith('/api/project-paths')) return require('../miniprogram/api/project-paths')
      if (name.endsWith('/api/request')) return api
      if (name.endsWith('/invite-code')) {
        const module = { exports: {} }
        vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../miniprogram/utils/invite-code.js'), 'utf8'), {
          module, require: name => {
            if (name === '../api/request') return api
            if (name === '../api/project-paths') return require('../miniprogram/api/project-paths')
            return require('../miniprogram/utils/tab-gestures')
          },
          wx, getApp: () => app
        })
        return module.exports
      }
      if (name.endsWith('/tab-gestures')) return require('../miniprogram/utils/tab-gestures')
      if (name.endsWith('/social-mode')) return require('../miniprogram/utils/social-mode')
      if (name.endsWith('/plan-item')) return require('../miniprogram/models/plan-item')
      if (name.endsWith('/shared-note')) return require('../miniprogram/utils/shared-note')
      if (name.endsWith('/share-today')) return { shareToday }
      if (name.endsWith('/avatar')) return { defaultAvatarPathFor }
      return { drawShareCard: (...args) => renderer.drawShareCard(...args), pickSharePalette,
        projectInviteCover, drawProjectInviteCover: (...args) => renderer.drawProjectInviteCover(...args) }
    },
    getApp: () => app, Page: value => { definition = value }, wx,
    Promise, Error, encodeURIComponent
  })
  const instance = { ...definition, data: JSON.parse(JSON.stringify(definition.data || {})), alive: true,
    setData(patch) { Object.assign(this.data, patch) } }
  instance.canvasNode = async () => ({})
  return { instance, app, api, wx, calls, errors, navigation, renderer, logins: () => logins }
}

test('a topic share includes its question only after the user selects it', async () => {
  const { instance, api, renderer, calls } = page('share-preview')
  const topic = '今天做这件事时，哪一步最轻松？'
  api.request = async (...args) => {
    calls.push(args)
    return args[0].endsWith('/share-preview') ? { ...fixture, kind: 'topic', topic } : { id: 'a'.repeat(32) }
  }
  const paintedOptions = []
  renderer.drawShareCard = async (_canvas, _record, options) => {
    paintedOptions.push({ ...options })
    return { path: '/cover.png' }
  }
  instance.onLoad({ id: 'note-id', kind: 'topic' })
  await tick()
  assert.equal(instance.data.options.include_topic, false)
  assert.equal(paintedOptions[0].include_topic, false)
  instance.toggleOption({ currentTarget: { dataset: { key: 'include_topic' } } })
  await tick()
  assert.equal(paintedOptions.at(-1).include_topic, true)
  assert.deepEqual(calls.filter(([url]) => url.endsWith('/shares')).map(([url, , options]) => [url, options.include_topic]), [
    ['/topic-notes/note-id/shares', false], ['/topic-notes/note-id/shares', true]
  ])
})

test('opening a project invite link joins immediately and selects the project', async () => {
  const token = 'b'.repeat(32)
  const projectId = 'be75dacb-90fb-4bed-af36-1795e5fabf12'
  const member = page('plan-schedule')
  member.api.request = async () => ({ title: '练了么', token })
  member.instance.projectId = projectId
  await member.instance.loadUid()
  const link = member.instance.onShareAppMessage({ from: 'button' }).path
  assert.equal(link, '/pages/project-invite/project-invite?token=' + token)

  const guest = page('project-invite')
  let finishJoin
  guest.api.request = async (...args) => {
    guest.calls.push(args)
    return new Promise(resolve => { finishJoin = resolve })
  }
  const joining = guest.instance.onLoad({ token: link.split('=').at(-1) })
  assert.equal(guest.instance.onShareAppMessage().path, '/pages/spider-track-preview/index')
  await guest.instance.retryLink()
  finishJoin({ joined: true, project_id: projectId, title: '练了么' })
  await joining
  assert.deepEqual(JSON.parse(JSON.stringify(guest.calls)), [['/project-invites/join', 'POST', { credential: token }]])
  assert.equal(guest.app.globalData.joinedProjectId, projectId)
  assert.deepEqual(guest.navigation, ['/pages/spider-track-preview/index'])
})

test('a project shares its current UID and accepts it from the share link', async () => {
  const uid = 'AB0123CD456E'
  const projectId = 'be75dacb-90fb-4bed-af36-1795e5fabf12'
  const member = page('plan-schedule')
  member.api.request = async () => ({ title: '练了么', uid, shareable: true })
  member.instance.projectId = projectId
  await member.instance.loadUid()
  assertTodayShare(member.instance.onShareAppMessage({ from: 'menu' }))
  assert.equal(member.instance.onShareAppMessage({ from: 'button' }).path, '/pages/project-invite/project-invite?uid=' + uid)
  assert.equal(member.instance.onShareAppMessage({ from: 'button' }).imageUrl, projectInviteCover)
  member.instance.createSelectorQuery = () => ({
    select() { return this }, fields() { return this },
    exec(callback) { callback([{ node: {} }]) }
  })
  member.instance.onReady()
  await tick()
  assert.equal(member.instance.onShareAppMessage({ from: 'button' }).imageUrl, '/invite-cover.png')

  const guest = page('project-invite')
  guest.api.request = async (...args) => {
    guest.calls.push(args)
    return { joined: true, project_id: projectId }
  }
  await guest.instance.onLoad({ uid })
  assert.deepEqual(JSON.parse(JSON.stringify(guest.calls)), [['/project-invites/join', 'POST', { credential: uid }]])
})

test('a saved personal mode updates the share link and the recipient forwards its signed value', async () => {
  const uid = 'AB0123CD456E'
  const mode = 'timer.' + 'a'.repeat(64)
  const member = page('plan-schedule')
  member.instance.projectId = 'project'
  member.instance.setData({ project: {}, uidRecord: { uid, title: '练了么', shareable: true } })
  member.api.request = async (...args) => {
    member.calls.push(args)
    return { checkin_mode: 'timer', share_mode: mode }
  }
  await member.instance.selectCheckinMode({ currentTarget: { dataset: { mode: 'timer' } } })
  assert.deepEqual(JSON.parse(JSON.stringify(member.calls)), [['/projects/project/my-checkin-mode', 'PUT', { mode: 'timer' }]])
  assert.equal(member.instance.onShareAppMessage({ from: 'button' }).path,
    '/pages/project-invite/project-invite?uid=' + uid + '&mode=' + mode)

  const guest = page('project-invite')
  guest.api.request = async (...args) => {
    guest.calls.push(args)
    return { joined: true, project_id: 'project' }
  }
  await guest.instance.onLoad({ uid, mode })
  assert.deepEqual(JSON.parse(JSON.stringify(guest.calls)),
    [['/project-invites/join', 'POST', { credential: uid, share_mode: mode }]])
})

test('invite code entry rejects malformed values and accepts pasted separators', async () => {
  const guest = page('project-invite')
  guest.api.request = async (...args) => {
    guest.calls.push(args)
    return { joined: true, project_id: 'invite-project' }
  }
  const toasts = []
  guest.wx.showToast = ({ title }) => toasts.push(title)
  guest.wx.showLoading = guest.wx.hideLoading = () => {}
  guest.wx.showModal = options => {
    assert.equal(options.editable, true)
    options.success({ confirm: false, content: 'a1b2c3d4e5f6' })
  }
  await guest.instance.openCodeForm()
  assert.equal(guest.calls.length, 0)
  guest.wx.showModal = options => options.success({ confirm: true, content: 'A1B2' })
  await guest.instance.openCodeForm()
  assert.equal(guest.calls.length, 0)
  assert.match(toasts.at(-1), /12/)
  guest.wx.showModal = options => options.success({ confirm: true, content: 'a1b2-c3d4 e5f6' })
  await guest.instance.openCodeForm()
  assert.equal(guest.calls[0][2].credential, 'a1b2c3d4e5f6')
  assert.equal(guest.app.globalData.joinedProjectId, 'invite-project')
  assert.deepEqual(guest.navigation, ['/pages/spider-track-preview/index'])
})

test('preview renders selected content and prepares an opaque native share destination', async () => {
  const env = page('share-preview'), p = env.instance
  const profile = { id: 'user-1', nickname: '小林', avatar_url: null }
  const request = env.api.request
  env.api.request = (...args) => args[0] === '/me' ? Promise.resolve(profile) : request(...args)
  const downloads = []
  env.api.downloadImage = async (...args) => {
    downloads.push(args)
    return args[0].endsWith('.jpg') ? '/local-avatar.jpg' : '/local-photo.png'
  }
  p.checkinId = 'record'
  await p.load()
  assert.deepEqual(downloads[0], [defaultAvatarPathFor(profile), false])
  assert.equal(p.avatarPath, '/local-avatar.jpg')
  assert.equal(p.data.coverPath, '/cover.png')
  assert.equal(p.data.preparing, false)
  assert.equal(env.logins(), 1)
  assert.deepEqual(JSON.parse(JSON.stringify(env.calls.at(-1))), ['/checkins/record/shares', 'POST',
    { include_note: true, include_photo: true, show_streak: true }])
  assertTodayShare(p.onShareAppMessage({ from: 'menu' }))
  const card = p.onShareAppMessage({ from: 'button' })
  assert.equal(card.path, '/pages/spider-track-preview/index?shareId=' + 'a'.repeat(32))
  assert.equal(card.imageUrl, '/cover.png')
  const previews = []
  env.wx.previewImage = ({ urls }) => previews.push(urls[0])
  p.previewImage()
  assert.deepEqual(previews, [card.imageUrl])
})

test('changing disclosure clears the previous share before creating a separate selection', async () => {
  const env = page('share-preview'), p = env.instance
  p.checkinId = 'record'; await p.load()
  p.toggleOption({ currentTarget: { dataset: { key: 'include_note' } } })
  assert.equal(p.data.shareId, '')
  assert.equal(p.data.rendering, true)
  assertTodayShare(p.onShareAppMessage({ from: 'button' }))
  await tick()
  assert.equal(env.calls.at(-1)[2].include_note, false)
  assert.equal(p.data.shareId, 'a'.repeat(32))
})

test('an invitation-project share only includes the note and photo after opt-in', async () => {
  const env = page('share-preview'), p = env.instance
  env.api.request = async (...args) => {
    env.calls.push(args)
    return args[0].endsWith('/share-preview') ? { ...fixture, joins_project: true } : { id: 'a'.repeat(32) }
  }
  p.checkinId = 'record'
  await p.load()
  assert.equal(env.calls.at(-1)[2].include_note, false)
  assert.equal(env.calls.at(-1)[2].include_photo, false)
})

test('private/empty notes produce a complete status card without selecting unavailable media', async () => {
  const env = page('share-preview'), p = env.instance
  env.api.request = async (...args) => { env.calls.push(args); return args[0].endsWith('/share-preview')
    ? { ...fixture, content: '', image_url: null, note_private: true } : { id: 'a'.repeat(32) } }
  p.checkinId = 'record'; await p.load()
  p.toggleOption({ currentTarget: { dataset: { key: 'include_note' } } })
  assert.equal(p.data.options.include_note, false)
  assert.equal(p.data.options.include_photo, false)
  assert.equal(env.calls.filter(([, method]) => method === 'POST').length, 1)
  assert.ok(p.data.coverPath)
})

test('the card uses the authenticated profile avatar and can still be shared if the avatar download fails', async () => {
  const env = page('share-preview'), p = env.instance
  const original = env.api.request
  const avatars = []
  env.api.request = (...args) => args[0] === '/me'
    ? Promise.resolve({ avatar_url: '/images/files/avatar.png' }) : original(...args)
  env.api.downloadImage = async url => url.endsWith('avatar.png') ? '/local-avatar.png' : '/local-photo.png'
  env.renderer.drawShareCard = async (canvas, record, options, photo, avatar) => {
    avatars.push(avatar)
    return { path: '/cover.png' }
  }
  p.checkinId = 'record'
  await p.load()
  assert.deepEqual(avatars, ['/local-avatar.png'])
  env.api.downloadImage = async url => {
    if (url.endsWith('avatar.png')) throw new Error('avatar unavailable')
    return '/local-photo.png'
  }
  await p.load()
  assert.deepEqual(avatars, ['/local-avatar.png', ''])
  assert.ok(p.data.shareId)
})

test('failed share preparation can retry without regenerating or enabling a stale destination', async () => {
  const env = page('share-preview'), p = env.instance
  p.checkinId = 'record'; await p.load()
  const original = env.api.request
  env.api.request = async () => { throw new Error('offline') }
  await p.prepareShare()
  assert.equal(p.data.shareId, '')
  assert.equal(p.data.preparing, false)
  assert.ok(p.data.shareError)
  env.api.request = original
  await p.prepareShare()
  assert.equal(p.data.shareId, 'a'.repeat(32))
})

test('photo/render failure clears the old card so selected content is never silently omitted', async () => {
  const env = page('share-preview'), p = env.instance
  p.checkinId = 'record'; await p.load()
  env.api.downloadImage = async () => { throw new Error('照片加载失败') }
  await p.render()
  assert.equal(p.data.coverPath, '')
  assert.equal(p.data.shareId, '')
  assert.equal(p.data.renderError, '照片加载失败')
  assert.equal(p.data.rendering, false)
})

test('a share response after unloading cannot enable the share menu', async () => {
  const env = page('share-preview'), p = env.instance
  p.checkinId = 'record'; await p.load()
  let resolve
  env.api.request = () => new Promise(done => { resolve = done })
  const pending = p.prepareShare()
  p.onUnload(); resolve({ id: 'b'.repeat(32) }); await pending
  assert.equal(p.data.shareId, '')
})

test('saving uses the displayed card, blocks duplicates and explains denied album permission', async () => {
  const env = page('share-preview'), p = env.instance
  p.data.coverPath = '/shown-card.png'
  const saved = [], modals = []
  let fail
  env.wx.saveImageToPhotosAlbum = options => { saved.push(options.filePath); fail = options.fail }
  env.wx.showModal = options => modals.push(options)
  const pending = p.saveCard()
  await p.saveCard()
  assert.deepEqual(saved, ['/shown-card.png'])
  fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' }); await pending
  assert.equal(p.data.saving, false)
  assert.equal(modals[0].confirmText, '去设置')
  assert.deepEqual(env.errors, [])
})

test('old recipient links forward to the drawer and an unlinked sender preview returns home', () => {
  const old = page('share-detail')
  const id = 'a'.repeat(32)
  old.instance.onLoad({ id })
  old.instance.onReady()
  old.instance.onLoad({ id: 'bad&other=1' })
  old.instance.onReady()
  assert.deepEqual(old.navigation, ['/pages/spider-track-preview/index?shareId=' + id,
    '/pages/spider-track-preview/index?shareId=invalid'])
  assert.deepEqual(old.calls, [])

  const preview = page('share-preview')
  preview.instance.onLoad()
  preview.instance.onReady()
  assert.deepEqual(preview.navigation, ['/pages/spider-track-preview/index'])
  assert.deepEqual(preview.calls, [])
})

test('poster wrapping handles long titles, newlines and emoji without exceeding its limits', () => {
  const ctx = { measureText: value => ({ width: Array.from(value).length * 10 }) }
  for (const [value, limit] of [['很长的打卡项名称'.repeat(20), 1], ['今天\n明天\n后天\n第四天', 3], ['🏃'.repeat(80), 2]]) {
    const lines = linesFor(ctx, value, 100, limit)
    assert.ok(lines.length <= limit)
    assert.ok(lines.every(line => ctx.measureText(line).width <= 100))
    assert.ok(lines.at(-1).endsWith('…'))
  }
})
