// 作者：DBAA-LCT｜话题额度逻辑
const themeCount = 6

function randomQuotaTheme(previousTheme) {
  if (previousTheme == null) return Math.floor(Math.random() * themeCount)
  const choice = Math.floor(Math.random() * (themeCount - 1))
  return choice >= previousTheme ? choice + 1 : choice
}

module.exports = { randomQuotaTheme }
