// 作者：DBAA-LCT｜卡片堆叠回归测试
const assert = require('node:assert/strict')
const test = require('node:test')
let definition
global.Component = component => { definition = component }
require('../miniprogram/components/stack-deck/index.js')

function deck(data = {}) {
  return { ...definition.methods, data: { ...definition.data, items: [], sorting: false, busy: false, statistics: false, layout: 'fan', ...data },
    events: [], setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const path = key.match(/^cards\[(\d+)\]\.(\w+)$/)
        if (path) this.data.cards[Number(path[1])][path[2]] = value
        else this.data[key] = value
      }
    },
    triggerEvent(name, detail) { this.events.push({ name, detail }) } }
}
function layout(component, items = component.data.items, sorting = component.data.sorting) {
  component.setData({ items, sorting })
  definition.observers['items,sorting,activeId,layout,statistics,selectionDate'].call(component, items, sorting, component.data.activeId, component.data.layout, component.data.statistics, component.data.selectionDate)
}

test('the card only displays steps from the latest completed check-in, including zero', () => {
  const component = deck({ standalone: true })
  const show = (checked, record) => {
    layout(component, [{ id: 'run', checked_today: checked, my_checkin: record }])
    return component.data.activeItem.checkinSteps
  }
  assert.equal(show(false, null), null)
  assert.equal(show(true, { werun_steps: 0 }), 0)
  assert.equal(show(true, { werun_steps: 6428 }), 6428)
  assert.equal(show(true, {}), null)
  assert.equal(show(true, { skipped: true, werun_steps: 6428 }), null)
  assert.equal(show(false, { werun_steps: 6428 }), null)
})

test('public starter cards select their demonstration mode and keep manual mode changes', () => {
  const component = deck({ standalone: true })
  layout(component, [{ id: 'skip', starter_mode: 'skip' }])
  assert.equal(component.data.skipMode, true)
  component.selectCheckinMode({ currentTarget: { dataset: { mode: 'normal' } } })
  layout(component)
  assert.equal(component.data.skipMode, false)
  layout(component, [{ id: 'timer', starter_mode: 'timer' }])
  assert.equal(component.data.timerMode, true)
  layout(component, [{ id: 'normal', starter_mode: 'normal' }])
  assert.equal(component.data.timerMode, false)
})

test('a personal check-in mode takes precedence and refreshes an already open card', () => {
  const component = deck({ standalone: true })
  layout(component, [{ id: 'current', starter_mode: 'skip', checkin_mode: 'normal' }])
  assert.equal(component.data.skipMode, false)
  layout(component, [{ id: 'current', starter_mode: 'skip', checkin_mode: 'timer' }])
  assert.equal(component.data.timerMode, true)
  layout(component, [{ id: 'current', starter_mode: 'skip' }])
  assert.equal(component.data.timerMode, false)
  assert.equal(component.data.skipMode, true)
})

test('the stopwatch only switches mode, then the primary button starts and finishes timing', () => {
  const component = deck({ standalone: true, activeId: 'a', activeItem: { id: 'a' } })
  component.toggleTimer()
  assert.equal(component.data.timerMode, true)
  assert.deepEqual(component.events, [])
  component.checkIn({ detail: { id: 'a' } })
  component.setData({ timing: true })
  component.checkIn({ detail: { id: 'a' } })
  assert.deepEqual(component.events.map(event => event.name), ['timerstart', 'timerfinish'])
})

test('ordinary repeat check-in waits for the primary button after mode selection', () => {
  const item = { id: 'a', checked_today: true, my_checkin: { id: 'first' } }
  const component = deck({ standalone: true, activeId: item.id, activeItem: item })
  const checkin = { currentTarget: { dataset: { id: item.id, mode: 'normal', repeat: true } } }

  component.selectCheckinMode(checkin)
  component.repeatCheckin()
  assert.equal(component.data.repeatMenuOpen, true)
  assert.deepEqual(component.events, [])
  component.closeRepeatCheckinMenu()
  assert.deepEqual(component.events, [])

  component.repeatCheckin()
  component.selectCheckinMode(checkin)
  assert.equal(component.data.repeatMenuOpen, false)
  assert.equal(component.data.repeatMode, 'normal')
  assert.deepEqual(component.events, [])

  component.toggleTimer()
  assert.equal(component.data.repeatMode, '')
  assert.deepEqual(component.events, [])
  component.repeatCheckin()
  component.selectCheckinMode(checkin)
  component.checkIn({ detail: { id: item.id } })
  assert.deepEqual(component.events, [{ name: 'checkin', detail: { id: item.id, repeat: true } }])

  component.setData({ finishingId: item.id })
  definition.observers['busy,finishingId,favoriteBusyId,loading,sorting,suspended'].call(component)
  assert.equal(component.data.repeatMode, '')
  component.setData({ finishingId: '' })
  component.repeatCheckin()
  layout(component, [{ ...item, id: 'b' }])
  assert.equal(component.data.repeatMenuOpen, false)
  component.selectCheckinMode(checkin)
  assert.equal(component.events.length, 1)
})

test('choosing the repeat timer waits for the primary button to start timing', () => {
  const item = { id: 'a', checked_today: true, my_checkin: { id: 'first' } }
  const component = deck({ standalone: true, activeId: item.id, activeItem: item, timerElsewhere: true })
  const timer = { currentTarget: { dataset: { id: item.id, mode: 'timer', repeat: true } } }

  component.repeatCheckin()
  component.selectCheckinMode(timer)
  assert.deepEqual(component.events, [])
  component.setData({ timerElsewhere: false })
  component.selectCheckinMode(timer)
  assert.equal(component.data.repeatMenuOpen, false)
  assert.equal(component.data.repeatMode, 'timer')
  assert.deepEqual(component.events, [])

  component.toggleTimer()
  assert.equal(component.data.repeatMode, '')
  assert.deepEqual(component.events, [])

  component.repeatCheckin()
  component.selectCheckinMode(timer)
  component.checkIn({ detail: { id: item.id } })
  assert.deepEqual(component.events, [{ name: 'timerstart', detail: { id: item.id, repeat: true } }])

  component.setData({ timing: true })
  definition.observers.timing.call(component, true)
  assert.equal(component.data.repeatMode, '')
  component.checkIn({ detail: { id: item.id } })
  assert.deepEqual(component.events, [
    { name: 'timerstart', detail: { id: item.id, repeat: true } },
    { name: 'timerfinish', detail: undefined }
  ])
})

test('the standalone card counts saved check-ins and excludes skips after records change', () => {
  const component = deck({ standalone: true })
  const first = { id: 'first' }
  const second = { id: 'second' }
  const skipped = { id: 'skipped', skipped: true }
  const item = { id: 'a', checked_today: true, my_checkin: first }
  layout(component, [item])
  assert.equal(component.data.activeItem.todayCheckinCount, 1)
  layout(component, [{ ...item, my_checkins: [first, skipped] }])
  assert.equal(component.data.activeItem.todayCheckinCount, 1)
  layout(component, [{ ...item, my_checkin: second, my_checkins: [second, first, skipped] }])
  assert.equal(component.data.activeItem.todayCheckinCount, 2)
  layout(component, [{ ...item, my_checkins: [first, skipped] }])
  assert.equal(component.data.activeItem.todayCheckinCount, 1)
})

test('the checked project bell opens the panel and only its panel action toggles the subscription', () => {
  const component = deck({ standalone: true, activeItem: { id: 'a', favorite: true, checked_today: true } })
  let toggles = 0
  component.selectComponent = selector => {
    assert.equal(selector, '#project-reminder')
    return { toggle() { toggles++ } }
  }
  component.openReminderSettings()
  assert.deepEqual(component.events, [{ name: 'remindertime', detail: { id: 'a' } }])
  assert.equal(toggles, 0)
  component.toggleManagedReminder('another-project')
  component.toggleManagedReminder('a')
  assert.equal(toggles, 1)
})

test('native controls keep their own taps without starting a card drag or changing selection', () => {
  const component = deck({ layout: 'orbit' })
  layout(component, [{ id: 'a' }, { id: 'b' }])
  let rotationRestarts = 0
  component.armRotation = () => { rotationRestarts++ }
  component.setData = () => assert.fail('A native control touch must not repaint or move its card')
  component.touchStart({ mark: { localgesture: true }, touches: [{ clientX: 180, clientY: 120 }] })
  assert.equal(component.gesture, null)
  assert.equal(component.data.activeId, 'a')
  component.touchEnd({ mark: { localgesture: true }, changedTouches: [{ clientX: 182, clientY: 120 }] })
  assert.equal(rotationRestarts, 1)
  component.touchCancel({ mark: { localgesture: true } })
  assert.equal(rotationRestarts, 2)
  assert.deepEqual(component.events, [])
  assert.equal(component.data.activeId, 'a')
})

test('a new day selects the first pending project without moving it in the list', () => {
  const component = deck({ selectionDate: '2026-11-04' })
  const items = [{ id: 'pinned', pinned: true, checked_today: true }, { id: 'pending' }]
  layout(component, items)
  assert.equal(component.data.activeId, 'pending')
  assert.deepEqual(component.data.cards.map(card => card.id), ['pinned', 'pending'])

  component.data.activeId = 'pinned'
  layout(component)
  assert.equal(component.data.activeId, 'pinned')

  component.data.selectionDate = '2026-11-05'
  layout(component)
  assert.equal(component.data.activeId, 'pending')
})

test('the first favorite opens by default, all other favorites remain stacked', () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ id: String(i), pinned: i === 6 }))
  const component = deck()
  layout(component, items)
  assert.equal(component.data.cards.length, 7)
  assert.equal(component.data.activeId, '6')
  assert.deepEqual(component.data.cards.filter(item => item.active).map(item => item.id), ['6'])
  assert.equal(items[0].id, '0')
})

test('selecting a stacked card opens only that card; its explicit action opens the feed', () => {
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  const event = { currentTarget: { dataset: { id: 'b' } } }
  component.checkIn(event)
  assert.deepEqual(component.events, [])
  component.openCard(event)
  layout(component)
  assert.equal(component.data.activeId, 'b')
  assert.deepEqual(component.data.cards.filter(item => item.active).map(item => item.id), ['b'])
  assert.deepEqual(component.events, [])
  component.setData({ busy: true })
  component.checkIn(event)
  component.openFeed(event)
  assert.deepEqual(component.events, [])
  component.setData({ busy: false })
  component.checkIn(event)
  component.openCard(event)
  assert.deepEqual(component.events, [{ name: 'checkin', detail: { id: 'b' } }])
  component.openFeed(event)
  assert.deepEqual(component.events, [
    { name: 'checkin', detail: { id: 'b' } }, { name: 'open', detail: { id: 'b' } }
  ])
})

test('the Today card defaults to check-in and toggles skip mode without recording', () => {
  const component = deck({ standalone: true })
  const item = { id: 'a', favorite: true }
  const next = { id: 'b' }
  layout(component, [item, next])
  const skip = { detail: { id: 'a', skipped: true } }
  assert.equal(component.data.skipMode, false)
  component.checkIn(skip)
  component.toggleSkipMode()
  assert.equal(component.data.skipMode, true)
  assert.deepEqual(component.events, [])
  component.toggleSkipMode()
  assert.equal(component.data.skipMode, false)

  component.toggleSkipMode()
  component.reminderIntent(skip)
  component.checkIn(skip)
  assert.deepEqual(component.events, [
    { name: 'reminderintent', detail: { id: 'a' } },
    { name: 'checkin', detail: { id: 'a', skipped: true } }
  ])

  component.setData({ activeId: 'b' })
  layout(component)
  assert.equal(component.data.skipMode, false)
  component.setData({ activeId: 'a' })
  layout(component)
  component.toggleSkipMode()
  layout(component, [{ ...item, checked_today: true, my_checkin: { skipped: true } }, next])
  assert.equal(component.data.skipMode, false)
  component.toggleSkipMode()
  component.checkIn(skip)
  assert.equal(component.data.skipMode, false)
  assert.equal(component.events.length, 2)
})

test('refresh preserves the active project by ID, and removing it falls back to the first card', () => {
  const component = deck({ activeId: 'b' })
  layout(component, [{ id: 'a' }, { id: 'b', checked_today: true }])
  assert.equal(component.data.activeId, 'b')
  layout(component, [{ id: 'a' }])
  assert.equal(component.data.activeId, 'a')
  layout(component, [])
  assert.equal(component.data.deckHeight, 0)
  assert.equal(component.data.activeId, '')
})

test('sorting keeps compact rows and restores the first card after finishing', () => {
  const component = deck({ activeId: 'b' })
  const items = [{ id: 'a' }, { id: 'b' }]
  layout(component, items, true)
  assert.equal(component.data.cards.some(item => item.active), false)
  layout(component, items, false)
  assert.equal(component.data.activeId, 'a')
  assert.deepEqual(component.data.cards.filter(item => item.active).map(item => item.id), ['a'])
})

test('long pressing a favorite enters sorting without opening its feed or checking in', () => {
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }])
  const event = { currentTarget: { dataset: { id: 'b' } } }
  component.startSort(event)
  assert.deepEqual(component.events, [{ name: 'sort', detail: undefined }])
  layout(component, component.data.items, true)
  component.startSort(event)
  component.openCard(event)
  component.checkIn(event)
  assert.equal(component.events.length, 1)
  component.sort()
  assert.equal(component.events.length, 2)
})

test('long press ignores unavailable cards, single favorites and pending operations', () => {
  const event = { currentTarget: { dataset: { id: 'a' } } }
  const single = deck()
  layout(single, [{ id: 'a' }])
  single.startSort(event)
  assert.deepEqual(single.events, [])
  for (const patch of [{ busy: true }, { loading: true }, { favoriteBusyId: 'a' }]) {
    const component = deck(patch)
    layout(component, [{ id: 'a' }, { id: 'b' }])
    component.startSort(event)
    assert.deepEqual(component.events, [])
  }
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }])
  component.startSort({ currentTarget: { dataset: { id: 'missing' } } })
  assert.deepEqual(component.events, [])
})

test('the favorite icon can remove a stacked card and ignores repeated clicks while busy', () => {
  const component = deck()
  const event = { currentTarget: { dataset: { id: 'a' } } }
  component.toggleFavorite(event)
  assert.deepEqual(component.events, [{ name: 'favorite', detail: { id: 'a' } }])
  component.setData({ favoriteBusyId: 'a' })
  component.toggleFavorite(event)
  assert.equal(component.events.length, 1)
})

test('success feedback keeps the active card in place, and the shared button routes its event', () => {
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }])
  component.setData({ busy: true, finishingId: 'a' })
  component.openCard({ currentTarget: { dataset: { id: 'b' } } })
  component.toggleFavorite({ currentTarget: { dataset: { id: 'a' } } })
  assert.equal(component.data.activeId, 'a')
  assert.deepEqual(component.events, [])
  component.setData({ busy: false, finishingId: '' })
  component.checkIn({ detail: { id: 'a' } })
  assert.deepEqual(component.events, [{ name: 'checkin', detail: { id: 'a' } }])
})

test('the card note action opens the completed active project in each favorite layout', () => {
  for (const layoutName of ['stack', 'fan', 'orbit']) {
    const component = deck({ layout: layoutName })
    const noteTap = id => ({ currentTarget: { dataset: { id } } })
    layout(component, [{ id: 'a', checked_today: true, my_checkin: { id: 'note' } }, { id: 'b' }])
    component.editNote(noteTap('b'))
    assert.deepEqual(component.events, [])
    component.editNote(noteTap('a'))
    assert.deepEqual(component.events, [{ name: 'editnote', detail: { id: 'a' } }])
    component.setData({ busy: true })
    component.editNote(noteTap('a'))
    assert.equal(component.events.length, 1)
  }
})

test('the fan shows one center and at most two side cards while every favorite remains reachable', () => {
  const component = deck()
  layout(component, Array.from({ length: 6 }, (_, i) => ({ id: String(i) })))
  assert.deepEqual(component.data.cards.filter(card => card.slot !== 'hidden').map(card => [card.id, card.slot]), [['0', 'center'], ['1', 'right'], ['5', 'left']])
  const visited = new Set()
  for (let i = 0; i < 6; i++) {
    visited.add(component.data.activeId)
    component.advance(1); layout(component)
  }
  assert.equal(visited.size, 6)
  assert.equal(component.data.activeId, '0')
  component.advance(-1); layout(component)
  assert.equal(component.data.activeId, '5')
  layout(component, [{ id: 'a' }, { id: 'b' }])
  assert.deepEqual(component.data.cards.map(card => card.slot), ['center', 'right'])
  layout(component, [{ id: 'a' }])
  component.advance(1)
  assert.equal(component.data.activeId, 'a')
})

test('fan swipes do not check in on release and vertical scrolling never changes cards', () => {
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  const touch = (x, y, timeStamp, end = false) => ({ timeStamp, touches: end ? [] : [{ identifier: 1, clientX: x, clientY: y }], changedTouches: [{ identifier: 1, clientX: x, clientY: y }] })
  component.touchStart(touch(240, 200, 0)); component.touchMove(touch(130, 202, 100)); component.touchEnd(touch(120, 202, 150, true)); layout(component)
  assert.equal(component.data.activeId, 'b')
  assert.equal(component.data.rotationPaused, true)
  component.checkIn({ detail: { id: 'b' } })
  component.openFeed({ currentTarget: { dataset: { id: 'b' } } })
  assert.deepEqual(component.events, [])
  component.touchStart(touch(240, 200, 0)); component.touchMove(touch(238, 260, 100)); component.touchEnd(touch(100, 280, 150, true))
  assert.equal(component.data.activeId, 'b')
  component.touchStart(touch(240, 200, 0)); component.touchCancel(); component.touchEnd(touch(100, 200, 150, true))
  assert.equal(component.data.activeId, 'b')
})

test('automatic rotation pauses during interaction, operations and hidden pages, and cleans up on detach', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const component = deck()
  layout(component, [{ id: 'a' }, { id: 'b' }])
  definition.lifetimes.attached.call(component)
  component.toggleRotation()
  t.mock.timers.tick(5000); layout(component)
  assert.equal(component.data.activeId, 'b')
  component.pauseRotation()
  t.mock.timers.tick(15000)
  assert.equal(component.data.activeId, 'b')
  component.toggleRotation()
  definition.pageLifetimes.hide.call(component)
  t.mock.timers.tick(10000)
  assert.equal(component.data.activeId, 'b')
  definition.pageLifetimes.show.call(component)
  component.setData({ busy: true }); component.armRotation()
  t.mock.timers.tick(10000)
  assert.equal(component.data.activeId, 'b')
  component.setData({ busy: false, suspended: true }); component.armRotation()
  t.mock.timers.tick(10000)
  assert.equal(component.data.activeId, 'b')
  component.setData({ suspended: false }); component.armRotation()
  definition.lifetimes.detached.call(component)
  assert.equal(component.rotationTimer, null)
  t.mock.timers.tick(10000)
  assert.equal(component.data.activeId, 'b')
})


function finger(x, y, timeStamp, end = false) {
  const touch = { identifier: 1, clientX: x, clientY: y }
  return { timeStamp, touches: end ? [] : [touch], changedTouches: [touch] }
}

test('the ring uses equally spaced real favorites, a stable radius and shortest rotation across wraparound', () => {
  const component = deck({ layout: 'orbit' })
  const items = Array.from({ length: 10 }, (_, i) => ({ id: String(i), title: `打卡项${i}` }))
  layout(component, items)
  assert.equal(component.data.rotationPaused, true)
  assert.equal(component.data.cards.length, 10)
  assert.deepEqual(component.data.cards.map(card => card.orbitAngle), items.map((_, i) => i * 36))
  assert.ok(component.data.orbitRadius >= 180)
  const radius = component.data.orbitRadius
  component.advance(-1); layout(component)
  assert.equal(component.data.activeId, '9')
  assert.equal(component.data.orbitAngle, 36)
  component.advance(1); layout(component)
  assert.equal(component.data.orbitAngle, 0)
  for (let i = 0; i < 10; i++) { component.advance(1); layout(component) }
  assert.equal(component.data.orbitAngle, -360)
  assert.equal(component.data.orbitRadius, radius)
  assert.equal(component.data.activeItem.id, '0')
  layout(component, [{ id: 'only' }])
  assert.equal(component.data.orbitRadius, 0)
  component.advance(1)
  assert.equal(component.data.activeId, 'only')
})

test('ring neighbours show their faces at eye level even with four favorites', () => {
  for (const count of [3, 4, 5, 10]) {
    const component = deck({ layout: 'orbit' })
    layout(component, Array.from({ length: count }, (_, i) => ({ id: String(i) })))
    const next = component.data.cards[1]
    const radians = next.orbitAngle * Math.PI / 180
    const radius = component.data.orbitRadius
    const projectedX = radius * Math.sin(radians) * 1400 / (1400 + radius * (1 - Math.cos(radians)))
    assert.ok(Math.abs(projectedX - 285) < 1)
    assert.ok(Math.abs(next.orbitAngle + next.orbitFaceAngle) < 50)
    assert.ok(next.orbitOpacity < component.data.cards[0].orbitOpacity)
    component.advance(-1); layout(component)
    const active = component.data.activeItem
    assert.ok(Math.abs(component.data.orbitAngle + active.orbitAngle + active.orbitFaceAngle) < .001)
  }
})

test('ring faces follow the finger and return on cancellation; two favorites do not hide each other', () => {
  const component = deck({ layout: 'orbit' })
  layout(component, [{ id: 'a' }, { id: 'b' }])
  assert.equal(component.data.cards[0].orbitPeekX, 0)
  assert.ok(component.data.cards[1].orbitPeekX > 400)
  const initial = component.data.cards[1].orbitFaceAngle
  component.touchStart(finger(200, 200, 0))
  component.touchMove(finger(160, 201, 100))
  assert.notEqual(component.data.cards[1].orbitFaceAngle, initial)
  component.touchCancel()
  assert.equal(component.data.cards[1].orbitFaceAngle, initial)
  assert.equal(component.data.orbitDragAngle, 0)
})

test('both layouts track horizontal drags, snap back small movements and accept intentional flicks', () => {
  for (const mode of ['fan', 'orbit']) {
    const component = deck({ layout: mode })
    layout(component, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    component.touchStart(finger(240, 200, 0))
    component.touchMove(finger(210, 201, 300))
    assert.equal(component.data.dragX, -30)
    assert.equal(component.data.dragging, true)
    if (mode === 'orbit') assert.ok(component.data.orbitDragAngle < 0)
    assert.equal(component.data.activeId, 'a')
    component.touchEnd(finger(210, 201, 600, true)); layout(component)
    assert.equal(component.data.activeId, 'a')
    assert.equal(component.data.dragX, 0)
    component.touchStart(finger(200, 200, 700))
    component.touchMove(finger(170, 201, 720))
    component.touchEnd(finger(170, 201, 740, true)); layout(component)
    assert.equal(component.data.activeId, 'b')
    assert.equal(component.data.orbitDragAngle, 0)
    component.checkIn({ detail: { id: 'b' } })
    component.openFeed({ currentTarget: { dataset: { id: 'b' } } })
    component.toggleFavorite({ currentTarget: { dataset: { id: 'b' } } })
    assert.deepEqual(component.events, [])
  }
})

test('both layouts leave vertical scrolls alone and reset cancelled or multi-finger drags', () => {
  for (const mode of ['fan', 'orbit']) {
    const component = deck({ layout: mode })
    layout(component, [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    component.touchStart(finger(200, 200, 0))
    component.touchMove(finger(202, 250, 40))
    component.touchEnd(finger(60, 270, 100, true)); layout(component)
    assert.equal(component.data.activeId, 'a')
    assert.equal(component.data.dragging, false)
    for (const cancel of [false, true]) {
      component.touchStart(finger(240, 200, 0))
      component.touchMove(finger(160, 201, 50))
      if (cancel) component.touchCancel()
      else {
        const multiple = finger(140, 201, 80)
        multiple.touches.push({ identifier: 2, clientX: 50, clientY: 50 })
        component.touchStart(multiple)
      }
      component.touchEnd(finger(100, 201, 100, true)); layout(component)
      assert.equal(component.data.activeId, 'a')
      assert.equal(component.data.dragX, 0)
    }
  }
})

test('statistics reuse the fan, preserve selected habits after refresh and expose no favorite or check-in actions', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const component = deck({ statistics: true })
  const items = [{ id: 'a', total_days: 8, current_streak: 2, month_days: 3 }, { id: 'b', total_days: 4 }]
  layout(component, items)
  component.advance(1); layout(component)
  assert.equal(component.data.activeItem.total_days, 4)
  layout(component, [...items].reverse())
  assert.equal(component.data.activeId, 'b')
  component.checkIn({ detail: { id: 'b' } })
  component.toggleFavorite({ currentTarget: { dataset: { id: 'b' } } })
  component.openFeed({ currentTarget: { dataset: { id: 'b' } } })
  component.startSort({ currentTarget: { dataset: { id: 'b' } } })
  component.toggleRotation()
  definition.lifetimes.attached.call(component)
  t.mock.timers.tick(20000)
  assert.equal(component.data.activeId, 'b')
  assert.deepEqual(component.events, [])
  component.openCard({ currentTarget: { dataset: { id: 'a' } } })
  component.suppressTapUntil = Date.now() + 350
  component.openCard({ currentTarget: { dataset: { id: 'b' } } })
  assert.deepEqual(component.events, [{ name: 'open', detail: { id: 'a' } }])
  definition.lifetimes.detached.call(component)
  t.mock.timers.reset()
})


test('two ring cards keep the same swipe direction across repeated turns', () => {
  const component = deck({ layout: 'orbit' })
  layout(component, [{ id: 'a' }, { id: 'b' }])
  assert.deepEqual(component.data.cards.map(card => card.orbitAngle), [0, 180])
  component.advance(1); layout(component)
  assert.equal(component.data.orbitAngle, -180)
  component.advance(1); layout(component)
  assert.equal(component.data.orbitAngle, -360)
  component.advance(-1); layout(component)
  assert.equal(component.data.orbitAngle, -180)
})

test('a wide ring drag settles on the nearest card rather than always advancing one', () => {
  const component = deck({ layout: 'orbit' })
  layout(component, Array.from({ length: 10 }, (_, i) => ({ id: String(i) })))
  const travel = Math.round(component.data.orbitRadius / 2 * (72 * Math.PI / 180))
  component.touchStart(finger(travel + 100, 200, 0))
  component.touchMove(finger(100, 201, 350))
  component.touchEnd(finger(100, 201, 500, true)); layout(component)
  assert.equal(component.data.activeId, '2')
  assert.equal(component.data.orbitAngle, -72)
  assert.equal(component.data.orbitDragAngle, 0)
})


function operationState(component, patch) {
  component.setData(patch)
  definition.observers['busy,finishingId,favoriteBusyId,loading,sorting,suspended'].call(component)
}

test('successful check-in waits for feedback then skips completed favorites to the next unfinished card', () => {
  for (const mode of ['stack', 'fan', 'orbit']) {
    const component = deck({ layout: mode })
    const items = [{ id: 'a', checked_today: false }, { id: 'b', checked_today: true }, { id: 'c', checked_today: false }]
    layout(component, items)
    operationState(component, { busy: true, finishingId: 'a' })
    layout(component, items.map(item => item.id === 'a' ? { ...item, checked_today: true } : item))
    assert.equal(component.data.activeId, 'a')
    operationState(component, { busy: false })
    assert.equal(component.data.activeId, 'a')
    operationState(component, { finishingId: '' }); layout(component)
    assert.equal(component.data.activeId, 'c')
    assert.equal(component.data.activeIndex, 2)
    assert.equal(component.data.pendingCount, 1)
    assert.equal(component.data.cards.find(item => item.id === 'c').active, true)
    assert.equal(component.data.rotationPaused, true)
    assert.equal(items[0].checked_today, false)
    assert.deepEqual(component.events, [])
  }
})

test('the default stack exposes all headers and gives the selected card room to expand', () => {
  assert.equal(definition.properties.layout.value, 'stack')
  const component = deck({ layout: 'stack' })
  layout(component, [{ id: 'a', pinned: true }, { id: 'b' }, { id: 'c' }])
  assert.deepEqual(component.data.cards.map(card => card.top), [0, 540, 640])
  assert.equal(component.data.deckHeight, 764)
  component.openCard({ currentTarget: { dataset: { id: 'b' } } }); layout(component)
  assert.deepEqual(component.data.cards.map(card => card.top), [0, 100, 640])
  assert.deepEqual(component.data.cards.filter(card => card.active).map(card => card.id), ['b'])
  assert.equal(component.data.cards[0].pinned, true)
  layout(component, component.data.items, true)
  assert.deepEqual(component.data.cards.map(card => card.top), [0, 168, 336])
  assert.equal(component.data.deckHeight, 480)
})

test('switching between stack and ring preserves the selected project and its action routing', () => {
  const component = deck({ layout: 'stack', activeId: 'b' })
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  for (const mode of ['stack', 'orbit', 'stack']) {
    component.setData({ layout: mode }); layout(component, items)
    assert.equal(component.data.activeItem.id, 'b')
    component.openFeed({ currentTarget: { dataset: { id: 'b' } } })
  }
  assert.deepEqual(component.events, Array.from({ length: 3 }, () => ({ name: 'open', detail: { id: 'b' } })))
})

test('failed check-in or a normal checked-state refresh does not change the selected project', () => {
  const component = deck({ layout: 'orbit' })
  layout(component, [{ id: 'a', checked_today: false }, { id: 'b', checked_today: false }])
  operationState(component, { busy: true })
  operationState(component, { busy: false })
  assert.equal(component.data.activeId, 'a')
  layout(component, [{ id: 'a', checked_today: true }, { id: 'b', checked_today: false }])
  assert.equal(component.data.activeId, 'a')
  assert.equal(component.data.pendingCount, 1)
})

test('automatic next selection wraps around without reordering or unpinning favorites', () => {
  const component = deck({ layout: 'orbit', activeId: 'c' })
  const items = [{ id: 'a', pinned: true, checked_today: false }, { id: 'b', checked_today: true }, { id: 'c', checked_today: false }]
  layout(component, items)
  operationState(component, { busy: true, finishingId: 'c' })
  layout(component, items.map(item => item.id === 'c' ? { ...item, checked_today: true } : item))
  operationState(component, { busy: false, finishingId: '' }); layout(component)
  assert.equal(component.data.activeId, 'a')
  assert.deepEqual(component.data.cards.map(item => item.id), ['a', 'b', 'c'])
  assert.equal(component.data.cards[0].pinned, true)
})

test('completing the last unfinished or only project keeps the completed card selected', () => {
  for (const count of [1, 3]) {
    const component = deck({ layout: 'orbit' })
    const items = Array.from({ length: count }, (_, i) => ({ id: String(i), checked_today: i > 0 }))
    layout(component, items)
    operationState(component, { busy: true, finishingId: '0' })
    layout(component, items.map(item => ({ ...item, checked_today: true })))
    operationState(component, { busy: false, finishingId: '' }); layout(component)
    assert.equal(component.data.activeId, '0')
    assert.equal(component.data.pendingCount, 0)
    assert.equal(component.pendingCompletedId, null)
  }
})

test('completion does not override a different selection or change read-only statistics', () => {
  for (const statistics of [false, true]) {
    const component = deck({ layout: statistics ? 'fan' : 'orbit', statistics })
    layout(component, [{ id: 'a', checked_today: false }, { id: 'b', checked_today: false }, { id: 'c', checked_today: false }])
    operationState(component, { busy: true, finishingId: 'a' })
    layout(component, [{ id: 'a', checked_today: true }, { id: 'b', checked_today: false }, { id: 'c', checked_today: false }])
    if (!statistics) { component.setData({ activeId: 'c' }); layout(component) }
    operationState(component, { busy: false, finishingId: '' }); layout(component)
    assert.equal(component.data.activeId, statistics ? 'a' : 'c')
    assert.deepEqual(component.events, [])
  }
})

test('a hidden or suspended view defers automatic selection and handles completion only once', () => {
  for (const hidden of [true, false]) {
    const component = deck({ layout: 'orbit' })
    layout(component, [{ id: 'a', checked_today: false }, { id: 'b', checked_today: false }])
    operationState(component, { busy: true, finishingId: 'a' })
    layout(component, [{ id: 'a', checked_today: true }, { id: 'b', checked_today: false }])
    if (hidden) definition.pageLifetimes.hide.call(component)
    else operationState(component, { suspended: true })
    operationState(component, { busy: false, finishingId: '' })
    assert.equal(component.data.activeId, 'a')
    if (hidden) definition.pageLifetimes.show.call(component)
    else operationState(component, { suspended: false })
    layout(component)
    assert.equal(component.data.activeId, 'b')
    component.setData({ activeId: 'a' }); layout(component)
    definition.pageLifetimes.show.call(component)
    assert.equal(component.data.activeId, 'a')
  }
})
