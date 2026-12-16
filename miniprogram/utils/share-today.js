// 作者：DBAA-LCT｜今日分享逻辑
const { HOME_TAB_PATH } = require('./tab-gestures')

const { publicAsset } = require('./public-asset')

const shareScenes = ['water', 'workout', 'meal', 'study', 'clean']

function shareToday() {
  const scene = shareScenes[Math.floor(Math.random() * shareScenes.length)]
  return {
    title: '你练了么',
    path: HOME_TAB_PATH,
    imageUrl: publicAsset('brand/share-posters/' + scene + '.jpg')
  }
}

module.exports = { shareToday }
