// 作者：DBAA-LCT｜提交打卡、获取步数与复用请求编号
const { submitCheckin } = require('../api/checkins')
const { repeatSubmission } = require('../storage/checkin-retries')
const werun = require('../utils/werun')

// 调用方在提交前记录会话。微信运动授权可能弹窗等待，返回后必须重新确认账号。
async function saveCheckin({ project, body, skipped, repeat }, session, submissions) {
  const retry = repeat ? repeatSubmission(submissions, session.userId, body) : null
  const payload = retry ? { ...body, repeat_request_id: retry.id } : { ...body }
  const captureSteps = !skipped && werun.enabled(project)
  let stepFailure
  try {
    if (captureSteps) {
      payload.werun = await werun.capture(reason => {
        stepFailure = reason
      })
      if (!session.current()) return null
    }
    const record = await submitCheckin(payload, skipped)
    retry?.clear()
    if (skipped && record.skipped !== true) throw new Error('服务器未确认跳过，请刷新后查看')
    const stepWarning =
      captureSteps && record.werun_steps == null
        ? stepFailure || record.werun_error || 'server'
        : null
    return { record, stepWarning }
  } catch (error) {
    // 超时或连接中断可能发生在写入之后，下一次重试必须沿用同一请求编号。
    if (error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408)
      retry?.clear()
    throw error
  }
}

module.exports = { saveCheckin }
