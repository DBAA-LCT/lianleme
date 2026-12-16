// 作者：DBAA-LCT｜日历交互逻辑
const { createStatisticsPage } = require('./statistics-page')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')

Page(withSeasonalTheme(createStatisticsPage('/pages/calendar/calendar')))
