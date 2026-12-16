// 作者：DBAA-LCT｜校验待办接口路径、动态标识编码与小程序页面注册
const test = require('node:test')
const assert = require('node:assert/strict')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const paths = require('../miniprogram/api/project-paths')
const config = require('../miniprogram/app.json')

test('待办资源统一命名，动态标识中的斜线与查询字符只编码一次', () => {
  assert.equal(paths.collection, '/projects')
  assert.equal(paths.joinInvite, '/project-invites/join')
  assert.equal(paths.statistics, '/me/statistics/projects')
  assert.equal(paths.projectPath('a/b?#', '/favorite'), '/projects/a%2Fb%3F%23/favorite')
})

test('主包和分包注册的页面都存在，邀请链接使用新入口', () => {
  const packages = config.subpackages || config.subPackages || []
  const pages = [
    ...config.pages,
    ...packages.flatMap(group => group.pages.map(page => group.root + '/' + page))
  ]
  assert.ok(pages.includes('pages/project-invite/project-invite'))
  assert.ok(pages.includes('pages-projects/project-invite/project-invite'))
  for (const page of pages) {
    for (const ext of ['.js', '.json', '.wxml']) {
      assert.ok(existsSync(join(__dirname, '../miniprogram', page + ext)), page + ext)
    }
  }
})
