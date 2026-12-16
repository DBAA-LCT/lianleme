// 作者：DBAA-LCT｜订阅提醒逻辑
const pad = value => String(value).padStart(2, '0')
const chinaTime = value => new Date(new Date(value).getTime() + 8 * 3600000)
function dateKey(value) { return chinaTime(value).toISOString().slice(0, 10) }
function timeText(value) { const date = chinaTime(value); return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}` }
const statuses = { pending: '待提醒', sending: '正在发送', sent: '已发送', skipped: '已打卡或时间已过，未发送',
  cancelled: '已取消', failed: '发送失败，请重新订阅', unknown: '发送结果待确认，请查看微信服务通知' }
function displayReminder(row) {
  const date = dateKey(row.scheduled_at)
  return { ...row, date, when: `${date.replace(/-/g, '.')} ${timeText(row.scheduled_at)}`,
    statusText: statuses[row.status] || '状态待刷新', active: row.status === 'pending' || row.status === 'sending',
    cancellable: row.status === 'pending' }
}
function newRequestId() { return `reminder_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}` }
module.exports = { dateKey, timeText, displayReminder, newRequestId }
