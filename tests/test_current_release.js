// 作者：DBAA-LCT｜验证更新日志卡片跟随微信版本及版本缺失时的展示
const test = require('node:test')
const assert = require('node:assert/strict')

for (const version of ['1.2.2', '2.0.3', '']) {
  test(`release cards follow WeChat version ${version || '(unavailable)'}`, t => {
    const original = { wx: global.wx, Page: global.Page }
    t.after(() => Object.assign(global, original))
    global.wx = {
      getAccountInfoSync: () => ({ miniProgram: { version } }),
      setNavigationBarTitle() {}
    }
    let page
    global.Page = definition => { page = definition }
    for (const path of ['../miniprogram/utils/current-release',
      '../miniprogram/utils/release-notes-version', '../miniprogram/pages-account/release-notes/index']) {
      delete require.cache[require.resolve(path)]
    }
    require('../miniprogram/pages-account/release-notes/index')
    const { releases } = page.data
    assert.equal(releases[0].version, version || '当前版本')
    assert.equal(require('../miniprogram/utils/release-notes-version'), releases[0].version)
    assert.equal(new Set(releases.map(item => item.series)).size, releases.length)
    page.setData = data => Object.assign(page.data, data)
    page.onLoad({ version: releases[0].version })
    assert.equal(page.data.selectedIndex, 0)
    assert.equal(page.data.selected.title, releases[0].title)
  })
}
