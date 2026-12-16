// 作者：DBAA-LCT｜打卡资源编码与读取范围的回归测试
const test = require('node:test')
const assert = require('node:assert/strict')
const api = require('../miniprogram/api/request')
const checkins = require('../miniprogram/api/checkins')

test('a note and its parent check-in have separate delete endpoints', async t => {
  const send = t.mock.method(api, 'request', async () => {})
  const id = 'a/b?c'
  await checkins.getPost(id)
  await checkins.deletePost(id)
  await checkins.deleteCheckin(id)
  await checkins.setReaction(id, 'like')
  await checkins.setReaction(id, '')
  assert.deepEqual(
    send.mock.calls.map(call => call.arguments),
    [
      ['/checkins/a%2Fb%3Fc/post'],
      ['/checkins/a%2Fb%3Fc/post', 'DELETE'],
      ['/checkins/a%2Fb%3Fc', 'DELETE'],
      ['/checkins/a%2Fb%3Fc/reaction', 'PUT', { emoji: 'like' }],
      ['/checkins/a%2Fb%3Fc/reaction', 'DELETE']
    ]
  )
})

test('personal history does not inherit the group feed query', async t => {
  t.mock.method(api, 'request', async path => path)
  const id = 'a/b'
  const day = '2026-12-16'
  const base = '/projects/a%2Fb/checkins?day=2026-12-16'
  assert.equal(await checkins.getProjectPosts(id, day, { mine: true }), base + '&mine=true')
  assert.equal(
    await checkins.getProjectPosts(id, day, { includeTopicNotes: true }),
    base + '&include_deleted_posts=true&include_topic_notes=true'
  )
  assert.equal(await checkins.getDayRecords(day), '/me/checkins/day?day=2026-12-16')
  assert.equal(await checkins.getMonthlyRecords('2026-12'), '/me/checkins?month=2026-12')
})
