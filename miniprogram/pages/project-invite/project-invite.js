// 作者：DBAA-LCT｜待办邀请交互逻辑
Page({
  onLoad(query = {}) {
    const params = ['id', 'uid', 'token', 'mode']
      .filter(key => query[key] !== undefined)
      .map(key => key + '=' + encodeURIComponent(query[key]))
    const destination = '/pages-projects/project-invite/project-invite'
    return wx.redirectTo({ url: params.length ? destination + '?' + params.join('&') : destination })
  }
})
