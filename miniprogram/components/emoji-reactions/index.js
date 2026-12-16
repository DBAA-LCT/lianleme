// 作者：DBAA-LCT｜表情互动交互逻辑
const { REACTIONS, SAVED_REACTIONS } = require('./options')

// Adapted from Bencho's Emoji reactions. See LICENSE.
const countFor = (reaction, key) => {
  const count = reaction.counts?.[key]
  return Number.isSafeInteger(count) && count > 0 ? count : 0
}
const center = rect => ({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })

Component({
  options: { multipleSlots: true },
  properties: { reaction: { type: Object, value: {} }, busy: Boolean, hasCopy: Boolean },
  data: { options: REACTIONS, digits: '0123456789'.split(''), open: false, active: '', chips: [], flight: null, landed: '' },
  observers: {
    reaction(reaction) { this.updateChips(reaction || {}) },
    busy(busy) { if (!busy) this.origin = null }
  },
  lifetimes: {
    detached() { this.stopMotion() }
  },
  pageLifetimes: {
    hide() { this.closePicker(); this.finishFlight(); this.stopMotion(); this.setData({ landed: '' }) }
  },
  methods: {
    /* One surface, two contents. The words fade and blur away and the
       emoji rise in one after another. Closing runs it back. */
    openPicker() {
      if (this.data.open || this.data.busy || this.landing) return
      this.setData({ open: true })
      this.triggerEvent('open')
    },
    closePicker() {
      this.sliding = false
      this.optionRects = null
      if (this.data.open) this.setData({ open: false, active: '' })
    },
    togglePicker() {
      if (this.held) return
      if (this.data.open) this.closePicker()
      else this.openPicker()
    },
    /* A finger holds the button, slides over the pill and lifts to pick.
       A quick tap toggles it. Lifting off the pill picks nothing. */
    beginTouch() { this.held = false },
    holdPicker() {
      this.openPicker()
      if (!this.data.open) return
      this.held = this.sliding = true
      this.createSelectorQuery().selectAll('.rxn-emo').boundingClientRect(rects => {
        if (this.sliding) this.optionRects = rects
      }).exec()
    },
    optionAt(touch) {
      if (!touch) return -1
      return (this.optionRects || []).findIndex(rect => touch.clientX >= rect.left && touch.clientX <= rect.right &&
        touch.clientY >= rect.top && touch.clientY <= rect.bottom)
    },
    moveTouch({ touches }) {
      if (!this.sliding) return
      const active = REACTIONS[this.optionAt(touches[0])]?.key || ''
      if (this.data.active !== active) this.setData({ active })
    },
    endTouch({ changedTouches }) {
      if (!this.sliding) return
      const index = this.optionAt(changedTouches[0])
      if (index < 0) this.closePicker()
      else this.choose(REACTIONS[index].key, this.optionRects[index])
    },
    cancelTouch() { if (this.sliding) this.closePicker() },
    pick({ currentTarget: { dataset: { key } } }) {
      if (!this.data.open || this.data.busy || this.data.flight || this.measuring) return
      this.measuring = true
      this.createSelectorQuery().select('.rxn-picker-' + key).boundingClientRect(rect => {
        this.measuring = false
        if (this.data.open) this.choose(key, rect)
      }).exec()
    },
    press({ currentTarget: { dataset: { key } } }) { this.choose(key) },
    choose(key, rect) {
      if (this.data.busy || this.landing) return
      const reaction = this.data.reaction || {}
      this.origin = reaction.mine === key ? null : { key, point: rect && center(rect), count: countFor(reaction, key) }
      this.closePicker()
      this.triggerEvent('choose', { key })
    },
    /* Lay out the target chip before measuring it. Hold its new emoji
       and count back until the flying copy arrives. */
    updateChips(reaction) {
      const origin = this.origin
      const arrival = origin && origin.key === reaction.mine && countFor(reaction, origin.key) > origin.count ? origin : null
      if (arrival) this.origin = null
      const target = arrival?.point ? arrival : this.landing
      const chips = SAVED_REACTIONS.map(option => {
        const count = countFor(reaction, option.key)
        const waiting = target?.key === option.key && count > target.count
        return { ...option, count, mine: reaction.mine === option.key,
          hidden: waiting && !target.count, columns: this.columns(waiting ? target.count : count) }
      }).filter(chip => chip.count > 0)
      if (arrival?.point) this.landing = arrival
      this.setData({ chips }, () => {
        if (arrival?.point) this.startFlight(arrival)
        else if (arrival) this.playArrival(arrival.key)
      })
    },
    /* The counter rolls its digit strip. The rightmost columns keep their
       identity when a count grows from one digit to two. */
    columns(count) {
      const value = String(count)
      return [...value].map((digit, i) => ({ place: value.length - i, offset: Number(digit) * -1.4 }))
    },
    startFlight(landing) {
      if (this.landing !== landing) return
      const query = this.createSelectorQuery()
      query.select('.rxn').boundingClientRect()
      query.select('.rxn-target-' + landing.key).boundingClientRect()
      query.exec(([root, target]) => {
        if (this.landing !== landing) return
        if (!root || !target) return this.finishFlight()
        const end = center(target)
        const x = landing.point.x - root.left
        const y = landing.point.y - root.top
        const tx = end.x - root.left
        const ty = end.y - root.top
        this.setData({ flight: {
          emoji: SAVED_REACTIONS.find(option => option.key === landing.key).emoji,
          style: `--fx:${x}px;--fy:${y}px;--mx:${(x + tx) / 2}px;--my:${Math.min(y, ty) - 46}px;--tx:${tx}px;--ty:${ty}px;`
        } })
        this.flightTimer = setTimeout(() => this.finishFlight(), 650)
      })
    },
    finishFlight() {
      if (!this.landing) return
      const { key } = this.landing
      this.landing = null
      clearTimeout(this.flightTimer)
      this.setData({ flight: null })
      this.updateChips(this.data.reaction)
      this.playArrival(key)
    },
    /* Every emoji has a way of arriving. It also plays when you join a
       chip or rest on the emoji in the picker. */
    playArrival(key) {
      clearTimeout(this.arrivalTimer)
      this.setData({ landed: key })
      this.arrivalTimer = setTimeout(() => this.setData({ landed: '' }), 700)
    },
    stopMotion() {
      this.origin = this.landing = null
      clearTimeout(this.flightTimer)
      clearTimeout(this.arrivalTimer)
    }
  }
})
