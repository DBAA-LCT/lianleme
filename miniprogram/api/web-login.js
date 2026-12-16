// 作者：DBAA-LCT｜网页登录短码和扫码确认接口
const api = require('./request')

const issueCode = () => api.request('/auth/web/code', 'POST', {})
const checkCode = code => api.request('/auth/web/code/status', 'POST', { code })
const decideLogin = (scene, action) => api.request('/auth/web/decision', 'POST', { scene, action })

module.exports = { issueCode, checkCode, decideLogin }
