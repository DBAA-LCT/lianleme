// 作者：DBAA-LCT｜待办详情回归测试
const assert = require('node:assert/strict')
const test = require('node:test')

const apiPath = require.resolve('../miniprogram/api/request')
const api = { errorToast() {} }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }

global.getApp = () => ({ ensureLogin: async () => {} })
let definition
global.Page = page => { definition = page }
require('../miniprogram/pages-history/habit-detail/habit-detail.js')

function makePage(data = {}) {
  return { ...definition, data: { ...definition.data, ...data },
    setData(patch) { Object.assign(this.data, patch) } }
}

test('weekly chart clips partial weeks to the last and current month', async () => {
  const page = makePage({ projectId: 'habit-a',
    habit: { monthly_duration_seconds: { '2026-08': 100, '2026-09': 120, '2026-10': 10, '2026-11': 30 } } })
  const paths = []
  api.request = async path => {
    paths.push(path)
    if (path.endsWith('2026-09')) return [
      { project_id: 'habit-a', date: '2026-09-27', duration_seconds: 100 },
      { project_id: 'habit-a', date: '2026-09-28', duration_seconds: 20 }
    ]
    if (path.endsWith('2026-10')) return [
      { project_id: 'habit-a', date: '2026-10-04', duration_seconds: 10 },
      { project_id: 'habit-a', date: '2026-10-05', skipped: true, duration_seconds: 30 },
      { project_id: 'habit-b', date: '2026-10-05', duration_seconds: 30 }
    ]
    return [{ project_id: 'habit-a', date: '2026-11-18', duration_seconds: 30 }]
  }
  await page.loadTimeWeeks('2026-11-18')
  assert.deepEqual(paths, ['/me/checkins?month=2026-10', '/me/checkins?month=2026-11'])
  const { bars, total } = page.data.timeWeekChart
  assert.equal(bars.length, 10)
  assert.equal(bars[0].detail, '10/1–10/4')
  assert.equal(bars[0].label, '10 秒')
  assert.equal(bars[1].height, 0)
  assert.equal(bars.at(-1).detail, '11/30')
  assert.equal(bars[page.data.timeWeekIndex].detail, '11/16–11/22')
  assert.equal(total, '40 秒')
})

test('weekly chart excludes adjacent months across New Year', () => {
  const { timeWeeks, weeklyTimeChart } = require('../miniprogram/pages-history/habit-detail/habit-metrics')
  const weeks = timeWeeks('2027-01-10')
  const entries = ['2026-11-30', '2026-12-01', '2027-01-31', '2027-02-01']
    .map(date => ({ date, project_id: 'a', duration_seconds: 10 }))
  assert.equal(weeklyTimeChart(entries, weeks, 'a').total, '20 秒')
})

test('habit detail without a project id shows a recoverable error state', () => {
  const page = makePage({ projectId: '', loading: true })
  page.onShow()
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadError, true)
})

test('habit detail opens the photo that was tapped', async () => {
  const page = makePage({ dayPosts: [{ id: 'post', image_urls: ['/one', '/two'] }] })
  api.downloadImage = async url => `local:${url}`
  let preview
  global.wx = { previewImage: options => { preview = options } }
  try {
    await page.previewDayPhotos({ currentTarget: { dataset: { postId: 'post', photoIndex: 1 } } })
    assert.equal(preview.current, 'local:/two')
    assert.deepEqual(preview.urls, ['local:/one', 'local:/two'])
  } finally {
    delete api.downloadImage
    delete global.wx
  }
})

test('habit detail reports a load failure instead of leaving a blank page', async () => {
  const page = makePage({ projectId: 'habit-a', year: 2026, month: 10, selectedDate: '2026-10-29' })
  api.request = async () => { throw new Error('offline') }
  await page.load()
  assert.equal(page.data.loading, false)
  assert.equal(page.data.loadError, true)
})

test('habit detail requests only the current user records for the selected day', async () => {
  const page = makePage({ projectId: 'habit-a', selectedDate: '2020-01-02', selectedEntry: { id: 'own' } })
  const paths = []
  api.request = async path => {
    paths.push(path)
    return [{ id: 'own', user: { id: 'me', nickname: '我' }, content: '自己的随笔',
      image_urls: [], created_at: '2020-01-02T10:00:00+08:00' }, { id: 'other', user: { id: 'other', nickname: '别人' }, content: '不显示', image_urls: [], created_at: '2020-01-02T10:00:00+08:00' }]
  }
  await page.loadDayPosts('2020-01-02')
  assert.deepEqual(paths, ['/projects/habit-a/checkins?day=2020-01-02&mine=true'])
  assert.equal(page.data.dayPosts[0].content, '自己的随笔')
  assert.equal(page.data.dayPosts.length, 1)
  await page.loadDayPosts('2020-01-02')
  assert.equal(paths.length, 1)
})
