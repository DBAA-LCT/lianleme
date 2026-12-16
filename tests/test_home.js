// 作者：DBAA-LCT｜首页回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const config = require('../miniprogram/app.json')
const { HOME_TAB_PATH } = require('../miniprogram/utils/tab-gestures')

let legacyHome
global.Page = page => { legacyHome = page }
require('../miniprogram/pages/index/index')

test('the old home route remains registered and opens the Today tab', () => {
  assert.ok(config.pages.includes('pages/index/index'))
  assert.equal('/' + config.pages[0], HOME_TAB_PATH)
  assert.ok(config.tabBar.list.some(tab => '/' + tab.pagePath === HOME_TAB_PATH))

  const calls = []
  global.wx = { switchTab: options => calls.push(options) }
  legacyHome.onLoad()
  assert.deepEqual(calls, [{ url: HOME_TAB_PATH }])
})

test('a legacy project link opens the corresponding check-in details', () => {
  const detailPath = 'pages-history/habit-detail/habit-detail'
  assert.ok(config.subpackages.some(pkg => pkg.pages.some(page => pkg.root + '/' + page === detailPath)))

  const calls = []
  global.wx = { redirectTo: options => calls.push(options) }
  legacyHome.onLoad({ project: 'project/id?foo=bar' })
  assert.deepEqual(calls, [{ url: '/' + detailPath + '?id=project%2Fid%3Ffoo%3Dbar' }])
})

const api = require('../miniprogram/api/request')
let todayPage
global.Page = definition => { todayPage = definition }
require('../miniprogram/pages/spider-track-preview/index')

function homePage() {
  const app = { sessionVersion: 1, globalData: { user: { id: 'me' } }, ensureLogin: async () => {} }
  global.getApp = () => app
  global.wx = { getStorageSync() {} }
  return { ...todayPage, visible: true, data: structuredClone(todayPage.data), getTabBar() {},
    setData(patch, done) {
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.match(/[^.[\]]+/g)
        const last = parts.pop()
        const target = parts.reduce((object, part) => object[part], this.data)
        target[last] = structuredClone(value)
      }
      done?.()
    } }
}

function pendingDownloads(t, method) {
  const calls = []
  t.mock.method(api, method, url => new Promise(resolve => { calls.push({ url, resolve }) }))
  return calls
}

const flushDownloads = () => new Promise(resolve => setImmediate(resolve))

test('Today is usable before any avatar arrives and only fetches the selected card', async t => {
  const page = homePage()
  const avatars = pendingDownloads(t, 'downloadThumbnail')
  const cards = Array.from({ length: 10 }, (_, i) => ({
    id: 'project-' + i, title: '散步了么', today_users: Array.from({ length: 3 }, (_, j) => ({
      id: `user-${i}-${j}`, avatar_url: `/images/files/avatar-${i}-${j}`
    }))
  }))
  t.mock.method(api, 'request', async path => path === '/projects' ? cards : cards.map(({ id }) => ({ id })))
  await page.load()
  assert.equal(page.data.projects.length, 10)
  assert.equal(page.data.loading || page.data.refreshing, false)
  assert.deepEqual(avatars.map(call => call.url), cards[0].today_users.map(user => user.avatar_url))
  page.switchProject(cards[1].id)
  avatars[0].resolve('stale-card')
  avatars[3].resolve('current-card')
  await flushDownloads()
  assert.equal(page.data.activeCard[0].visibleUsers[0].avatar, 'current-card')

  const remainingUsers = cards[1].today_users.filter((_, index) => index !== 1)
  page.updateProject(cards[1].id, { checked_today: false, today_users: remainingUsers })
  avatars[4].resolve('removed-participant')
  await flushDownloads()
  assert.deepEqual(page.data.activeCard[0].visibleUsers.map(user => user.id), remainingUsers.map(user => user.id))
  assert.ok(page.data.activeCard[0].visibleUsers.every(user => user.avatar !== 'removed-participant'))
  assert.equal(avatars.length, 6, 'pending thumbnails are shared across card updates')
})

test('drawer publishes text first, loads nearby photos, and keeps previews at original resolution', async t => {
  const page = homePage()
  const photos = pendingDownloads(t, 'downloadThumbnail')
  const originals = pendingDownloads(t, 'downloadImage')
  const previews = []
  let intersect
  let disconnected = false
  wx.previewImage = options => previews.push(options)
  wx.createIntersectionObserver = () => ({
    relativeTo(selector) { assert.equal(selector, '.drawer-scroll'); return this },
    observe(selector, callback) { intersect = index => callback({ intersectionRatio: 1, dataset: { index } }) },
    disconnect() { disconnected = true }
  })
  const posts = ['a', 'b'].map(id => ({ id, user: { id }, content: '正文 ' + id, image_urls: ['/images/files/' + id],
    created_at: '2026-12-01T10:00:00Z' }))
  const card = { id: 'project', title: '读书' }
  page.data.projects = [card]
  t.mock.method(api, 'request', async path => path.includes('/checkins?') ? posts : {})
  await page.openFeed({ detail: { id: card.id } })
  assert.equal(page.data.feedLoading, false)
  assert.deepEqual(page.data.feedPosts.map(row => row.content), ['正文 a', '正文 b'])
  assert.deepEqual(photos, [])
  intersect(0)
  intersect(0)
  assert.deepEqual(photos.map(call => call.url), ['/images/files/a'])
  page.onDrawerReaction({ detail: { id: 'a', my_reaction: 'heart' } })
  photos[0].resolve('thumbnail-a')
  await flushDownloads()
  assert.deepEqual(page.data.feedPosts[0].thumbnailPaths, ['thumbnail-a'])
  assert.equal(page.data.feedPosts[0].my_reaction, 'heart')
  assert.deepEqual(originals, [])
  const tapped = page.onDrawerPreview({ detail: { id: 'a', index: 0 } })
  originals[0].resolve('original-a')
  await tapped
  assert.deepEqual(previews, [{ current: 'original-a', urls: ['original-a'] }])
  await page.onDrawerPreview({ detail: { id: 'a', index: 0 } })
  assert.equal(originals.length, 1)

  intersect(1)
  const latePreview = page.onDrawerPreview({ detail: { id: 'b', index: 0 } })
  page.closeFeed()
  photos[1].resolve('stale-thumbnail')
  originals[1].resolve('stale-original')
  await latePreview
  assert.ok(disconnected)
  assert.deepEqual(page.data.feedPosts, [])
  assert.equal(previews.length, 2)
})

test('an account change or a new day discards pending media and its temporary files', async t => {
  const page = homePage()
  const app = getApp()
  let now = Date.parse('2026-12-01T10:00:00Z')
  t.mock.method(Date, 'now', () => now)
  const downloads = pendingDownloads(t, 'downloadThumbnail')
  const card = { id: 'project', today_users: [{ id: 'author', avatar_url: '/images/files/avatar' }] }
  page.showProjects([card], '2026-12-01')
  app.globalData.user = { id: 'another-user' }
  downloads[0].resolve('previous-account')
  await flushDownloads()
  assert.notEqual(page.data.activeCard[0].visibleUsers[0].avatar, 'previous-account')
  page.showProjects([card], '2026-12-01')
  now += 86400000
  downloads[1].resolve('yesterday')
  await flushDownloads()
  assert.notEqual(page.data.activeCard[0].visibleUsers[0].avatar, 'yesterday')
  page.showProjects([card], '2026-12-02')
  downloads[2].resolve('current-day')
  await flushDownloads()
  assert.equal(page.data.activeCard[0].visibleUsers[0].avatar, 'current-day')
})
