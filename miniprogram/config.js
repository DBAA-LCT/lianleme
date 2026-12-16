// 作者：DBAA-LCT｜运行配置逻辑
// 正式环境使用 HTTPS API 和微信登录；本地调试时可临时改为回环地址与开发登录。
// 今日、规划与其他页面共用同一后端，避免数据来源不一致。
module.exports = {
  API_BASE: 'https://good-luck-lct.icu',
  DEV_LOGIN: false
}
