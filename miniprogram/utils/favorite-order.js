// 作者：DBAA-LCT｜收藏排序逻辑
const { API_BASE } = require('../config')

function orderKey(userId) { return 'favorite-order:' + API_BASE + ':' + userId }

function orderFavorites(items, order = []) {
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...items].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)
    || (rank.has(a.id) ? rank.get(a.id) : order.length) - (rank.has(b.id) ? rank.get(b.id) : order.length))
}

module.exports = { orderKey, orderFavorites }
