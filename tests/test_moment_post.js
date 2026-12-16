// 作者：DBAA-LCT｜动态卡片回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const apiPath = require.resolve('../miniprogram/api/request')
const requests = [], errors = []
const api = { request: async (...args) => { requests.push(args); return { my_reaction: args[1] === 'DELETE' ? '' : args[2].emoji } }, errorToast: error => errors.push(error.message) }
require.cache[apiPath] = { id: apiPath, filename: apiPath, loaded: true, exports: api }
let definition
const previousComponent = global.Component
global.Component = value => { definition = value }
require('../miniprogram/components/moment-post/index')
global.Component = previousComponent
function component() {
  requests.length = 0; errors.length = 0
  return { ...definition.methods, data: { ...JSON.parse(JSON.stringify(definition.data)), post: { id: 'post' } },
    alive: true, visible: true, events: [], setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    triggerEvent(name, detail) { this.events.push({ name, detail }) } }
}

const select = (post, key) => post.saveReaction({ detail: { key } })
const showReaction = (post, mine, counts) =>
  definition.observers['post.my_reaction, post.reaction_counts'].call(post, mine, counts)

test('long or multiline posts always have a matching preview and show the complete saved text', () => {
  const post = component()
  const update = definition.observers['post.content'].bind(post)
  const short = '今天早点睡。'
  update(short)
  assert.equal(post.data.previewText, '')

  const paragraphs = '第一行\n第二行\n第三行\n第四行\n第五行\n第六行\n第七行'
  update(paragraphs)
  assert.match(post.data.previewText, /第六行…$/)
  assert.doesNotMatch(post.data.previewText, /第七行/)
  post.toggleText()
  assert.equal(post.data.expanded, true)
  post.toggleText()
  assert.equal(post.data.expanded, false)

  update('字'.repeat(119) + '💪' + '末尾')
  assert.equal(post.data.previewText, '字'.repeat(119) + '💪…')
})

test('selecting a reaction saves its key, switching replaces it and selecting it again removes it', async () => {
  const post = component()
  await select(post, 'like')
  assert.equal(post.data.reaction.mine, 'like')
  await select(post, 'clap')
  assert.equal(post.data.reaction.mine, 'clap')
  await select(post, 'clap')
  assert.equal(post.data.reaction.mine, '')
  assert.deepEqual(requests, [
    ['/checkins/post/reaction', 'PUT', { emoji: 'like' }],
    ['/checkins/post/reaction', 'PUT', { emoji: 'clap' }],
    ['/checkins/post/reaction', 'DELETE']
  ])
  assert.deepEqual(post.events.at(-1), { name: 'reactionchange', detail: { id: 'post', my_reaction: '' } })
})

test('existing reactions hydrate from the feed and can all be cleared', async () => {
  for (const key of ['heart', 'like', 'clap']) {
    const post = component()
    showReaction(post, key, { [key]: 3 })
    assert.deepEqual(post.data.reaction, { mine: key, counts: { [key]: 3 } })
    await select(post, key)
    assert.equal(requests[0][1], 'DELETE')
  }
})

test('pending saves block duplicate taps and keep the saved reaction until the response', async () => {
  const post = component(), original = api.request
  let resolve
  api.request = (...args) => { requests.push(args); return new Promise(done => { resolve = done }) }
  try {
    const pending = select(post, 'heart')
    await select(post, 'like')
    assert.equal(requests.length, 1)
    assert.deepEqual(post.data.reaction, {})
    assert.equal(post.data.busy, true)
    resolve({ my_reaction: 'heart', reaction_counts: { heart: 2, clap: 1 } })
    await pending
    assert.deepEqual(post.data.reaction, { mine: 'heart', counts: { heart: 2, clap: 1 } })
    assert.equal(post.data.busy, false)
  } finally { api.request = original }
})

test('failed saves and cancellations keep the previous reaction and counts, and allow retry', async () => {
  const original = api.request
  api.request = async () => { throw new Error('offline') }
  try {
    for (const key of ['heart', 'like']) {
      const post = component()
      showReaction(post, 'heart', { heart: 3 })
      await select(post, key)
      assert.deepEqual(post.data.reaction, { mine: 'heart', counts: { heart: 3 } })
      assert.equal(post.data.busy, false)
      assert.deepEqual(errors, ['offline'])
      assert.deepEqual(post.events, [])
    }
  } finally { api.request = original }
})

test('an unavailable server route explains the failure in Chinese', async () => {
  const post = component(), original = api.request
  api.request = async () => { const error = new Error('Not Found'); error.statusCode = 404; throw error }
  try {
    await select(post, 'heart')
    assert.deepEqual(post.data.reaction, {})
    assert.deepEqual(errors, ['点赞服务尚未更新，请稍后重试'])
  } finally { api.request = original }
})

test('detached posts ignore pending responses', async () => {
  const post = component(), original = api.request
  let resolve
  api.request = () => new Promise(done => { resolve = done })
  try {
    const pending = select(post, 'heart')
    definition.lifetimes.detached.call(post)
    resolve({ my_reaction: 'heart' })
    await pending
    assert.deepEqual(post.data.reaction, {})
    assert.deepEqual(post.events, [])
  } finally { api.request = original }
})

test('posts without a record id and unsupported reaction keys cannot send writes', async () => {
  const post = component()
  await select(post, 'unknown')
  post.data.post = {}
  await select(post, 'heart')
  assert.deepEqual(requests, [])
})

test('only editable posts expose actions, and edit/delete emit an intent without making a request', () => {
  const post = component()
  post.toggleActions(); post.edit(); post.deletePost()
  assert.equal(post.data.actionsOpen, false)
  assert.deepEqual(post.events, [])
  post.data.editable = true
  post.toggleActions()
  assert.equal(post.data.actionsOpen, true)
  post.edit()
  assert.equal(post.data.actionsOpen, false)
  assert.deepEqual(post.events.at(-1), { name: 'edit', detail: { id: 'post' } })
  post.toggleActions(); post.deletePost()
  assert.deepEqual(post.events.at(-1), { name: 'deletepost', detail: { id: 'post' } })
  assert.equal(post.data.actionsOpen, false)
  assert.deepEqual(requests, [])
})

test('the menu opens above the post when it would overlap the dock', () => {
  const post = component()
  post.data.editable = true
  let resolveBounds
  post.createSelectorQuery = () => ({
    select(selector) {
      assert.equal(selector, '.post-actions')
      return this
    },
    boundingClientRect(callback) { resolveBounds = callback; return this },
    exec() {}
  })
  post.toggleActions()
  post.fitMenuAbove(600, post.events.at(-1).detail.version)
  resolveBounds({ bottom: 590 })
  assert.equal(post.data.actionsAbove, false)

  post.fitMenuAbove(600, post.events.at(-1).detail.version)
  resolveBounds({ bottom: 640 })
  assert.equal(post.data.actionsAbove, true)
  post.toggleActions()
  assert.equal(post.data.actionsAbove, false)

  post.toggleActions()
  post.fitMenuAbove(600, post.events.at(-1).detail.version)
  post.closeMenu()
  post.toggleActions()
  resolveBounds({ bottom: 640 })
  assert.equal(post.data.actionsAbove, false)
})

test('preview preserves original photo indexes after failed thumbnails, and multiline notes can expand', () => {
  const post = component()
  post.data.post.previewIndexes = [0, 2]
  post.data.editable = true; post.toggleActions()
  post.preview({ currentTarget: { dataset: { index: 1 } } })
  assert.deepEqual(post.events.at(-1), { name: 'preview', detail: { id: 'post', index: 2 } })
  assert.equal(post.data.actionsOpen, false)
  definition.observers['post.content'].call(post, Array(9).fill('一行').join('\n'))
  assert.match(post.data.previewText, /…$/)
  post.toggleText()
  assert.equal(post.data.expanded, true)
})

test('timeline compares absolute timestamps, keeps equal times stable and never mutates source data', () => {
  const { chronologicalPosts } = require('../miniprogram/utils/moment-order')
  const rows = [{ id: 'late', created_at: '2026-11-03T04:00:00Z' },
    { id: 'early', created_at: '2026-11-03T09:00:00+08:00' },
    { id: 'same-time', created_at: '2026-11-03T01:00:00Z' },
    { id: 'unknown', created_at: 'invalid' }]
  assert.deepEqual(chronologicalPosts(rows).map(post => post.id), ['early', 'same-time', 'late', 'unknown'])
  assert.deepEqual(rows.map(post => post.id), ['late', 'early', 'same-time', 'unknown'])
  rows[1].content = '编辑了内容'
  rows[1].my_reaction = 'heart'
  assert.deepEqual(chronologicalPosts(rows).map(post => post.id), ['early', 'same-time', 'late', 'unknown'])
  assert.deepEqual(chronologicalPosts([]), [])
})

test('personal calendar records cannot write likes even when the handler is called directly', async () => {
  const post = component()
  post.data.allowLike = false
  showReaction(post, 'heart', { heart: 3 })
  await select(post, 'heart')
  assert.deepEqual(requests, [])
  assert.deepEqual(post.events, [])
  assert.equal(post.data.reaction.counts.heart, 3)
  const fs = require('node:fs'), path = require('node:path')
  for (const page of ['pages/calendar/calendar', 'pages-history/habit-detail/habit-detail']) {
    const template = fs.readFileSync(path.join(__dirname, '../miniprogram', page + '.wxml'), 'utf8')
    assert.match(template, /<moment-post\b[^>]*allow-like="\{\{false\}\}"/)
  }
})

test('record timeline mode cannot send likes even if reactions are enabled by default', async () => {
  const post = component()
  post.data.recordMode = true
  post.data.allowLike = true
  await select(post, 'heart')
  assert.deepEqual(requests, [])
})

test('shareable historical records open sharing without granting edit or delete permissions', () => {
  const post = component(), previousWx = global.wx, urls = []
  global.wx = { navigateTo: options => urls.push(options.url) }
  try {
    post.sharePost()
    assert.deepEqual(urls, [])
    post.data.shareable = true
    post.toggleActions()
    assert.equal(post.data.actionsOpen, true)
    post.edit(); post.deletePost()
    assert.equal(post.events.some(event => event.name === 'edit' || event.name === 'deletepost'), false)
    post.sharePost()
    assert.deepEqual(urls, ['/pages-projects/share-preview/share-preview?id=post'])
    assert.equal(post.data.actionsOpen, false)
    post.data.busy = true; post.sharePost()
    assert.equal(urls.length, 1)
  } finally { global.wx = previousWx }
})


test('picker holds the chip count until the measured flight lands and keeps digit columns stable', () => {
  let pickerDefinition
  global.Component = value => { pickerDefinition = value }
  try { require('../miniprogram/components/emoji-reactions/index') }
  finally { global.Component = previousComponent }
  const picker = { ...pickerDefinition.methods, data: { ...pickerDefinition.data, reaction: { mine: '', counts: { like: 9 } } },
    setData(patch, callback) { Object.assign(this.data, patch); callback?.() },
    triggerEvent() {},
    createSelectorQuery() {
      const result = [{ left: 10, top: 20 }, { left: 10, top: 100, width: 20, height: 20 }]
      const query = { select: () => ({ boundingClientRect() {} }), exec: callback => callback(result) }
      return query
    } }
  assert.deepEqual(picker.data.options.map(({ emoji }) => emoji), ['👍', '🎉', '👀', '✅', '🚀', '🔥'])
  picker.updateChips({ mine: 'rocket', counts: { fire: 2, rocket: 4, clap: 1 } })
  assert.deepEqual(picker.data.chips.map(({ key, count, mine }) => [key, count, mine]),
    [['rocket', 4, true], ['fire', 2, false], ['clap', 1, false]])
  picker.updateChips(picker.data.reaction)
  assert.deepEqual(picker.data.chips[0].columns, [{ place: 1, offset: 9 * -1.4 }])
  picker.choose('like', { left: 20, top: 40, width: 44, height: 44 })
  picker.data.reaction = { mine: 'like', counts: { like: 10 } }
  try {
    picker.updateChips(picker.data.reaction)
    assert.equal(picker.data.flight.emoji, '👍')
    assert.equal(picker.data.chips[0].hidden, false)
    assert.equal(picker.data.chips[0].columns.length, 1)
    picker.finishFlight()
    assert.equal(picker.data.flight, null)
    assert.deepEqual(picker.data.chips[0].columns.map(column => column.place), [2, 1])
  } finally { picker.stopMotion() }
})
