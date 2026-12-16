// 作者：DBAA-LCT｜日程时间轴逻辑
const createSchedulePage = require('./page')
const { withSeasonalTheme } = require('../../utils/seasonal-theme')

Page(withSeasonalTheme(createSchedulePage('day'), '#FFFFFF'))
