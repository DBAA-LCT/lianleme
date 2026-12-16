// 作者：DBAA-LCT｜圣诞主题逻辑
const christmasPaper = '#faeee8'
const christmasStyle = [
  `--page-bg:${christmasPaper}`, '--canvas:#fffdf6', '--card:#fffdf6',
  '--surface:#f5e0dc', '--surface-pressed:#eed1cd', '--border-subtle:#ead2cd',
  '--ink:#532b32', '--muted:#73545a', '--lime:#e8ccb0', '--line:rgba(117,48,62,.18)',
  '--season-ribbon:#8b2c3e', '--season-berry:#9a3947', '--season-gold:#f5d99c',
  '--season-paper:linear-gradient(168deg,#f4dcd7 0,#faeee8 440rpx)',
  '--season-statistics-line:#e4c3be'
].join(';')

function isChristmasSeason(date) {
  return date.slice(5, 7) === '12'
}

module.exports = { christmasPaper, christmasStyle, isChristmasSeason }
