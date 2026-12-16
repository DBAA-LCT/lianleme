// 作者：DBAA-LCT｜话题卡片交互逻辑
const api = require('../../api/request')
const { defaultAvatarFor } = require('../../utils/avatar')
const { prefersReducedMotion } = require('../../utils/motion-preference')

const bankAuthor = { nickname: '「你练了么」话题库', avatar: '/assets/brand/app-icon-144.png' }

Component({
  properties: {
    topics: { type: Array, value: [], observer: 'showTopics' },
    choosing: Boolean,
    selected: { type: Number, value: -1 },
    disabled: Boolean
  },
  data: { cards: [], reduced: false, deal: 0 },
  lifetimes: {
    attached() {
      this.ready = true
      this.setData({ reduced: prefersReducedMotion() })
      this.showTopics()
    },
    detached() { this.ready = false }
  },
  methods: {
    showTopics() {
      if (!this.ready) return
      const deal = this.data.deal + 1
      const cards = this.properties.topics.map(({ content, author }, index) => {
        const key = deal + ':' + index
        if (!author || author.built_in || (!author.id && author.nickname === 'ChatGPT')) {
          return { content, index, key, ...bankAuthor }
        }
        const url = author.avatar_url || ''
        return { content, index, key, nickname: author.nickname || '题库',
          avatar: url.startsWith('https://') ? url : defaultAvatarFor(author),
          thumbnail: url.startsWith('/images/files/') ? url : '' }
      })
      this.setData({ cards, deal })
      for (const card of cards) {
        if (!card.thumbnail) continue
        api.downloadThumbnail(card.thumbnail).then(avatar => {
          if (this.ready && this.data.deal === deal) this.setData({ ['cards[' + card.index + '].avatar']: avatar })
        }).catch(() => {})
      }
    },
    choose(event) {
      const index = Number(event.currentTarget.dataset.index)
      if (!this.properties.disabled && this.data.cards[index]) this.triggerEvent('change', { index })
    }
  }
})
