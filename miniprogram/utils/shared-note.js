// 作者：DBAA-LCT｜共享随笔逻辑
const { HOME_TAB_PATH } = require('./tab-gestures')

const validShareId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
const sharedNoteUrl = id => HOME_TAB_PATH + '?shareId=' + (validShareId(id) ? id : 'invalid')

module.exports = { validShareId, sharedNoteUrl }
