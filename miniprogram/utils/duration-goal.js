// 作者：DBAA-LCT｜时长目标逻辑
function durationLabel(seconds) {
  if (seconds > 0 && seconds < 60) return seconds + ' 秒'
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? hours + ' 小时' + (rest ? ' ' + rest + ' 分钟' : '') : rest + ' 分钟'
}

function durationGoalProgress(goalMinutes, records, date) {
  if (!Number.isInteger(goalMinutes) || goalMinutes < 1) return null
  const seconds = records.reduce((total, record) => !record.skipped && Number.isInteger(record.duration_seconds)
    && record.duration_seconds > 0 && (!record.local_date || record.local_date === date)
    ? total + record.duration_seconds : total, 0)
  const target = goalMinutes * 60
  return {
    elapsed: durationLabel(seconds),
    target: durationLabel(target),
    percent: Math.min(100, Math.floor(seconds / target * 100))
  }
}

module.exports = { durationLabel, durationGoalProgress }
