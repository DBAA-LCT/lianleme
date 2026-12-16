// 作者：DBAA-LCT｜清单分享交互逻辑
const api = require('../../api/request')
const { validShareId } = require('../../utils/shared-note')

Page({
  data: { loading: false, checklist: null, error: '', retryable: false, joining: false },
  onLoad({ id } = {}) {
    if (!validShareId(id)) {
      this.setData({ error: '清单分享不完整' })
      return
    }
    this.shareId = id
    return this.loadChecklist()
  },
  onUnload() { this.unloaded = true },
  async loadChecklist() {
    if (!this.shareId || this.data.loading) return
    this.setData({ loading: true, error: '', retryable: false })
    try {
      await getApp().ensureLogin()
      const { date, titles, projects } = await api.request('/schedule-shares/' + this.shareId + '/checklist')
      if (!this.unloaded) this.setChecklist(date, projects || titles.map((title, index) => ({ title, index })))
    } catch (error) {
      if (this.unloaded) return
      const retryable = error.statusCode !== 404
      this.setData({ loading: false, retryable, error: retryable ? '暂时无法加载清单' : '清单分享已失效' })
    }
  },
  setChecklist(date, projects) {
    const remaining = projects.filter(item => item.joinable && !item.added).length
    this.setData({ checklist: { date, projects, remaining }, loading: false })
  },
  joinOne(event) { return this.joinProjects(Number(event.currentTarget.dataset.index)) },
  joinAll() { return this.joinProjects() },
  async joinProjects(index) {
    const { checklist, joining } = this.data
    if (joining || !checklist?.remaining) return
    const targets = checklist.projects.filter(item => item.joinable && !item.added && (index === undefined || item.index === index))
    if (!targets.length) return
    this.setData({ joining: true })
    try {
      const { added } = await api.request('/schedule-shares/' + this.shareId + '/join', 'POST',
        index === undefined ? {} : { index })
      if (this.unloaded) return
      const requested = new Set(targets.map(item => item.index))
      const joined = new Set(added)
      this.setChecklist(checklist.date, checklist.projects.map(item => joined.has(item.index) ? { ...item, added: true }
        : requested.has(item.index) ? { ...item, joinable: false } : item))
      wx.showToast({ title: added.length < targets.length ? `已加入 ${added.length} 项，其余项已不可加入` : '已加入今日清单', icon: 'none' })
    } catch (error) {
      if (this.unloaded) return
      api.errorToast(error)
      if (error.statusCode === 404 || error.statusCode === 409) await this.loadChecklist()
    } finally {
      if (!this.unloaded) this.setData({ joining: false })
    }
  }
})
