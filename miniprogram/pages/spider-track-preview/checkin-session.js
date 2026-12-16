// 作者：DBAA-LCT｜防止打卡和撤销操作跨账号回写
function sessionFor(page) {
  const app = getApp()
  const version = app.sessionVersion
  const userId = app.globalData?.user?.id
  return {
    userId,
    current: () =>
      !page.unloaded &&
      version === app.sessionVersion &&
      (!userId || userId === app.globalData?.user?.id)
  }
}

module.exports = { sessionFor }
