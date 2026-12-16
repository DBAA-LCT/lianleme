// 作者：DBAA-LCT｜节日主题逻辑
const { beijingTodayKey } = require('./habit-calendar')
const { christmasPaper, christmasStyle, isChristmasSeason } = require('../themes/christmas')

const CHRISTMAS_THEME_KEY = 'display:christmas-theme'

function christmasThemeEnabled() {
  try { return wx.getStorageSync(CHRISTMAS_THEME_KEY) !== false }
  catch (_) { return true }
}

function setChristmasThemeEnabled(enabled) {
  wx.setStorageSync(CHRISTMAS_THEME_KEY, enabled)
}

function themeState(date = beijingTodayKey()) {
  const christmasThemeAvailable = isChristmasSeason(date)
  const christmasSeason = christmasThemeAvailable && christmasThemeEnabled()
  return { christmasThemeAvailable, christmasSeason, seasonalPageStyle: christmasSeason ? christmasStyle : '' }
}

function usesChristmasTheme() {
  return themeState().christmasSeason
}

function syncTheme(page, defaultNavigation) {
  const today = beijingTodayKey()
  const state = themeState(today)
  const active = state.christmasSeason
  if (page.data.christmasSeason !== active || page.data.christmasThemeAvailable !== state.christmasThemeAvailable) {
    page.setData(state)
  }
  if (defaultNavigation && (active || page.christmasNavigation)) {
    if (typeof wx !== 'undefined') {
      wx.setNavigationBarColor?.({ frontColor: '#000000', backgroundColor: active ? christmasPaper : defaultNavigation })
    }
    page.christmasNavigation = active
  }
  page.getTabBar?.()?.setSeasonalTheme?.(active)
  clearTimeout(page.seasonalTimer)
  const midnight = Date.parse(today + 'T16:00:00Z')
  page.seasonalTimer = setTimeout(() => syncTheme(page, defaultNavigation), Math.max(1000, midnight - Date.now() + 50))
  page.seasonalTimer?.unref?.()
}

function withSeasonalTheme(options, defaultNavigation = '#EDEDED') {
  return {
    ...options,
    data: { ...options.data, ...themeState() },
    refreshSeasonalTheme() { syncTheme(this, defaultNavigation) },
    onShow(...args) {
      this.refreshSeasonalTheme()
      return options.onShow?.apply(this, args)
    },
    onHide(...args) {
      clearTimeout(this.seasonalTimer)
      return options.onHide?.apply(this, args)
    },
    onUnload(...args) {
      clearTimeout(this.seasonalTimer)
      return options.onUnload?.apply(this, args)
    }
  }
}

module.exports = { setChristmasThemeEnabled, usesChristmasTheme, withSeasonalTheme }
