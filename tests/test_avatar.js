// 作者：DBAA-LCT｜默认头像回归测试
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { API_BASE } = require('../miniprogram/config')
const { defaultAvatarFor } = require('../miniprogram/utils/avatar')

test('fallback avatar stays the same when the user renames', () => {
  const before = defaultAvatarFor({ id: 'person-42', nickname: '阿明' })
  const after = defaultAvatarFor({ id: 'person-42', nickname: '小明' })
  assert.equal(before, after)
})

test('all five fallback avatars resolve to public static files', () => {
  const avatars = new Set(Array.from({ length: 25 }, (_, i) => defaultAvatarFor({ id: `user-${i}` })))
  assert.equal(avatars.size, 5)
  for (const avatar of avatars) {
    assert.ok(avatar.startsWith(API_BASE))
    const assetPath = new URL(avatar).pathname
    assert.match(assetPath, /^\/static\/avatars\/painting-[1-5]\.jpg$/)
    assert.ok(fs.statSync(path.join(__dirname, '..', assetPath)).size > 0)
  }
  assert.ok(avatars.has(defaultAvatarFor()))
  assert.equal(fs.existsSync(path.join(__dirname, '../miniprogram/assets/avatars')), false)
})

test('an unavailable avatar shows initials and a later source can still load', () => {
  let definition
  const previous = global.Component
  global.Component = value => { definition = value }
  try { require('../miniprogram/components/user-avatar/index') }
  finally { global.Component = previous }

  const src = defaultAvatarFor({ id: 'person-42' })
  const avatar = { data: { ...definition.data, src },
    setData(patch) { Object.assign(this.data, patch) } }
  definition.observers.name.call(avatar, '阿明')
  definition.methods.imageError.call(avatar, { currentTarget: { dataset: { src } } })
  assert.equal(avatar.data.failed, true)
  assert.equal(avatar.data.initial, '阿明')

  avatar.data.src = 'wxfile://new-avatar'
  definition.observers.src.call(avatar)
  definition.methods.imageError.call(avatar, { currentTarget: { dataset: { src } } })
  assert.equal(avatar.data.failed, false)
})
