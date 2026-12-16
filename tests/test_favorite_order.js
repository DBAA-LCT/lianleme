// 作者：DBAA-LCT｜收藏排序回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
const { orderKey, orderFavorites } = require('../miniprogram/utils/favorite-order')

test('stored order survives a fresh list, while the pinned favorite remains first', () => {
  const items = [{ id: 'a' }, { id: 'p', pinned: true }, { id: 'b' }]
  assert.deepEqual(orderFavorites(items, ['b', 'a', 'p']).map(item => item.id), ['p', 'b', 'a'])
  assert.deepEqual(items.map(item => item.id), ['a', 'p', 'b'])
  assert.notEqual(orderKey('alice'), orderKey('bob'))
})
