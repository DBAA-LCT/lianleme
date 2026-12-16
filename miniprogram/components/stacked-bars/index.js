// 作者：DBAA-LCT｜堆叠条形图交互逻辑
const groupLabels = { complete: '普通打卡', timed: '计时打卡', skipped: '已跳过' }
const completedCount = day => day.complete + day.timed
const heatLevel = count => count < 3 ? count : count < 5 ? 3 : 4

Component({
  properties: {
    days: { type: Array, value: [] },
    range: String,
    weekTitle: String,
    monthDays: { type: Array, value: [] },
    monthLabel: String,
    yearLabel: String,
    yearMonths: { type: Array, value: [] },
    canNext: Boolean,
    windowLoading: Boolean,
    windowError: Boolean,
    yearLoading: Boolean,
    yearError: Boolean,
    weekOnly: Boolean,
    period: { type: String, value: 'week' }
  },
  data: { columns: [], heatmap: [], yearGrid: [], heatmapWeeks: [], yearScrollTarget: '', total: 0, selected: null, selectedProject: '', selectedState: '', gap: 4, unit: 0 },
  observers: {
    'days,monthDays,yearMonths,period'(days, monthDays, yearMonths, period) {
      const maxCompleted = Math.max(1, ...days.map(completedCount))
      const maxSkipped = Math.max(1, ...days.map(day => day.skipped))
      // Narrow the gap for dense stacks before reducing the space that carries data.
      const gap = Math.min(4, 38 / maxCompleted)
      const heatmap = monthDays.map(day => day.outside ? day : { ...day, level: heatLevel(completedCount(day)) })
      const heatmapWeeks = []
      for (let start = 0; start < heatmap.length; start += 7) {
        const dates = heatmap.slice(start, start + 7)
        heatmapWeeks.push({ start: dates[0].date, dates, isCurrent: dates.some(day => day.isToday) })
      }
      const yearGrid = yearMonths.map(group => {
        const cells = group.days.map(day => day.outside ? day : { ...day, level: heatLevel(day.completed) })
        const completed = group.days.reduce((sum, day) => sum + (day.completed || 0), 0)
        return { ...group, days: cells, completed }
      })
      const currentMonth = yearGrid.find(group => group.current)
      const total = period === 'year'
        ? yearGrid.reduce((sum, group) => sum + group.completed, 0)
        : (period === 'week' ? days : heatmap.filter(day => !day.outside))
          .reduce((sum, day) => sum + completedCount(day), 0)
      this.setData({
        gap,
        unit: (144 - gap * (maxCompleted - 1)) / maxCompleted,
        columns: days.map(day => ({ ...day, skippedHeight: day.skipped / maxSkipped * 30 })),
        heatmap, heatmapWeeks, yearGrid, total,
        yearScrollTarget: currentMonth ? 'trend-month-' + currentMonth.month : '',
        selected: null, selectedProject: '', selectedState: ''
      })
    }
  },
  methods: {
    selectPeriod(event) {
      const { period } = event.currentTarget.dataset
      if (['week', 'month', 'year'].includes(period) && period !== this.data.period) {
        this.triggerEvent('periodchange', { period })
      }
    },
    selectYearMonth(event) {
      this.triggerEvent('monthchange', { month: event.currentTarget.dataset.month })
    },
    retryYear() { this.triggerEvent('retryyear') },
    retryWindow() { this.triggerEvent('retrywindow') },
    shiftWindow(event) {
      this.triggerEvent('windowshift', { delta: event.currentTarget.dataset.delta })
    },
    resetWindow() { this.triggerEvent('windowreset') },
    selectDay(event) {
      const { date } = event.currentTarget.dataset
      if (date === this.data.selected?.date) {
        this.setData({ selected: null, selectedProject: '', selectedState: '' })
        return
      }
      this.showDay(date)
    },
    selectProject(event) {
      const { date, projectId, state } = event.currentTarget.dataset
      this.showDay(date, projectId, state)
    },
    showDay(date, selectedProject = '', selectedState = '') {
      const days = this.data.period === 'week' ? this.data.columns : this.data.heatmap
      const day = days.find(item => item.date === date)
      if (!day || day.future || day.outside) return
      const grouped = {
        complete: day.projects.filter(project => project.state === 'complete'),
        timed: day.projects.filter(project => project.state === 'timed'),
        skipped: day.skippedProjects
      }
      const groups = Object.entries(grouped).filter(([, projects]) => projects.length)
        .map(([state, projects]) => ({ state, label: groupLabels[state], projects }))
      this.setData({ selected: { ...day, groups }, selectedProject, selectedState })
    }
  }
})
