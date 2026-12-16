// 作者：DBAA-LCT｜日程时间轴交互逻辑
const createSchedulePage = require('./page')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')

Page(withSeasonalTheme(createSchedulePage('agenda'), '#FFFFFF'))
