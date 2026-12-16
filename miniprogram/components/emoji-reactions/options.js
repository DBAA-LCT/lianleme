// 作者：DBAA-LCT｜表情互动选项逻辑
const REACTIONS = [
  { key: 'like', emoji: '👍', label: '点赞', motion: 'nod' },
  { key: 'celebrate', emoji: '🎉', label: '庆祝', motion: 'clap' },
  { key: 'eyes', emoji: '👀', label: '围观', motion: 'glance' },
  { key: 'done', emoji: '✅', label: '完成', motion: 'nod' },
  { key: 'rocket', emoji: '🚀', label: '起飞', motion: 'launch' },
  { key: 'fire', emoji: '🔥', label: '火热', motion: 'beat' }
]

const SAVED_REACTIONS = [
  ...REACTIONS,
  { key: 'heart', emoji: '❤️', label: '爱心', motion: 'beat' },
  { key: 'clap', emoji: '👏', label: '鼓掌', motion: 'clap' }
]

module.exports = { REACTIONS, SAVED_REACTIONS }
