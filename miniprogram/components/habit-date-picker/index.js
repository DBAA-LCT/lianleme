// 作者：DBAA-LCT｜日期选择器交互逻辑
const { beijingDateParts } = require('../../utils/habit-calendar')

Component({
  properties: {
    year: Number, month: Number, cells: { type: Array, value: [] }, selectedDate: String,
    loading: Boolean, error: { type: String, value: '' }
  },
  data: { weekDays: [], monthDays: [], weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    weekIndex: 0, weekCount: 1, monthExpanded: false, monthValue: '', atStart: true, atEnd: true },
  observers: { 'cells, selectedDate, year, month'() { this.syncDays() } },
  methods: {
    syncDays() {
      const monthDays = (this.data.cells || []).map((cell, index) => ({ ...cell, weekday: this.data.weekdays[index % 7] }))
      const selectedIndex = monthDays.findIndex(cell => cell.date === this.data.selectedDate)
      const firstIndex = monthDays.findIndex(cell => !cell.outMonth)
      const weekIndex = Math.floor(Math.max(0, selectedIndex >= 0 ? selectedIndex : firstIndex) / 7)
      this.setData({ monthDays, weekCount: Math.max(1, Math.ceil(monthDays.length / 7)),
        monthValue: `${this.data.year}-${String(this.data.month).padStart(2, '0')}` })
      this.showWeek(weekIndex)
    },
    showWeek(index) {
      const weekIndex = Math.max(0, Math.min(this.data.weekCount - 1, index))
      this.setData({ weekIndex, weekDays: this.data.monthDays.slice(weekIndex * 7, weekIndex * 7 + 7),
        atStart: weekIndex === 0, atEnd: weekIndex === this.data.weekCount - 1 })
    },
    selectDay(event) {
      if (this.data.loading || this.swiped) return
      const date = event.currentTarget.dataset.date
      const cell = this.data.monthDays.find(item => item.date === date)
      if (!cell || cell.isFuture) return
      this.triggerEvent('datechange', { date })
    },
    pickMonth(event) {
      if (this.data.loading) return
      const value = String(event.detail.value || '')
      if (!/^20\d{2}-(0[1-9]|1[0-2])(?:-\d{2})?$/.test(value)) return
      const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7))
      if (year !== this.data.year || month !== this.data.month) this.triggerEvent('monthchange', { year, month })
    },
    navigate(event) { this.shift(Number(event.currentTarget.dataset.delta)) },
    shift(delta) {
      if (this.data.loading || ![-1, 1].includes(delta)) return
      if (this.data.monthExpanded) {
        if ((delta < 0 && this.data.year === 2000 && this.data.month === 1) ||
            (delta > 0 && this.data.year === 2099 && this.data.month === 12)) return
        this.triggerEvent('monthshift', { delta })
      } else this.showWeek(this.data.weekIndex + delta)
    },
    toggleMonth() { if (!this.data.loading) this.setData({ monthExpanded: !this.data.monthExpanded }) },
    today() {
      if (this.data.loading) return
      const now = beijingDateParts()
      if (now.year === this.data.year && now.month === this.data.month) {
        const index = this.data.monthDays.findIndex(cell => cell.isToday)
        if (index >= 0) this.showWeek(Math.floor(index / 7))
      }
      this.triggerEvent('today')
    },
    retry() { if (!this.data.loading) this.triggerEvent('retry') },
    touchStart(event) {
      this.swiped = false
      const touches = event.touches || []
      this.touch = touches.length === 1 ? { ...touches[0], vertical: false } : null
    },
    touchMove(event) {
      if (!this.touch) return
      if ((event.touches || []).length !== 1) { this.touch = null; return }
      const point = event.touches[0]
      if (point.identifier !== this.touch.identifier) { this.touch = null; return }
      const dx = point.clientX - this.touch.clientX, dy = point.clientY - this.touch.clientY
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) this.touch.vertical = true
    },
    touchEnd(event) {
      const start = this.touch
      this.touch = null
      if (!start || start.vertical) return
      const point = (event.changedTouches || []).find(item => item.identifier === start.identifier)
      if (!point) return
      const dx = point.clientX - start.clientX, dy = point.clientY - start.clientY
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        this.swiped = true
        this.shift(dx < 0 ? 1 : -1)
      }
    },
    touchCancel() { this.touch = null }
  }
})
