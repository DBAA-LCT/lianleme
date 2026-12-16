// 作者：DBAA-LCT｜从版本说明生成小程序页面与版本索引
import { copyFile, readFile, writeFile } from 'node:fs/promises'

const source = new URL('../docs/release-notes/release-notes.html', import.meta.url)
const output = new URL('../miniprogram/pages-account/release-notes/', import.meta.url)
const html = await readFile(source, 'utf8')
const sections = html.match(/<section id="release-notes">([\s\S]*?)<\/section>/)
const styles = html.match(/<style id="release-notes-styles">([\s\S]*?)<\/style>/)

if (!sections || !styles) throw new Error('Missing release notes section or styles')
const releases = [...sections[1].matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/g)].map(([, card]) => {
  const version = card.match(/class="release-version">(当前版本|[0-9]+\.[0-9]+\.[0-9]+)<\//)?.[1]
  const date = card.match(/<time class="release-date" datetime="([^"]+)"/)?.[1]
  const title = card.match(/class="release-title">([^<]+)<\//)?.[1]?.trim()
  const body = card.match(/<\/summary>\s*([\s\S]+)$/)?.[1].trimEnd()
  if (!version || !date || !title || !body) throw new Error('Each release requires a version, date, title and details')
  return { series: version.split('.').slice(0, 2).join('.'), version, date, title, body }
})
if (releases[0]?.version !== '当前版本') throw new Error('第一张卡片的版本请填写“当前版本”')
if (new Set(releases.map(item => item.series)).size !== releases.length) {
  throw new Error('同一系列只能有一张卡片，请更新已有卡片的版本号、日期和特性')
}
const catalog = releases.map(({ series, version, date, title }) => ({ series, version, date, title }))

const tags = { span: 'view', time: 'text', div: 'view', article: 'view',
  header: 'view', h3: 'text', button: 'button', ul: 'view', li: 'view', p: 'view', strong: 'text', em: 'text', a: 'text' }
function moduleArt(title) {
  if (/话题/.test(title)) return 'topic'
  if (/随笔/.test(title)) return 'journal'
  if (/统计/.test(title)) return 'stats'
  if (/日程|提醒/.test(title)) return 'calendar'
  if (/打卡|清单|待办/.test(title)) return 'check'
  if (/示例/.test(title)) return 'journal'
  return 'news'
}

function toWxml(body) {
  return body.replace(/<(\/?)([a-z][\w-]*)([^<>]*)>/gi, (_, slash, name, attrs) => {
    name = name.toLowerCase()
    if (name === 'img' && attrs.includes('src="release-dial.png"')) {
      return `<image mode="widthFix"${attrs.replace('src="release-dial.png"', 'src="./art/release-dial.png"').replace(' alt=', ' aria-label=')}/>`
    }
    const tag = tags[name]
    if (!tag) throw new Error(`Unsupported release notes tag: ${name}`)
    if (slash) return `</${tag}>`
    if (name === 'button') {
      return `<button${attrs.replace(/\s+(?:type="button"|hidden)(?=\s|$)/g, '')} bindtap="openModule">`
    }
    if (name === 'a') {
      const href = attrs.match(/\shref="([^"]+)"/)?.[1]
      if (!href || !URL.canParse(href) || new URL(href).protocol !== 'https:') {
        throw new Error('Release note links require an absolute HTTPS href')
      }
      return `<text class="release-link" data-url="${href}" catchtap="copyLink" aria-role="link">`
    }
    if (name === 'strong') return '<text class="release-strong">'
    if (name === 'em') return '<text class="release-emphasis">'
    return `<${tag}${attrs.replace(/\s+datetime="[^"]*"/g, '')}>`
  }).replace(/<text class="release-module-title">([^<]+)<\/text>/g, (heading, title) => {
    const src = title.includes('圣诞') ? '/assets/illustrations/christmas/avatar-hat.png' : `./art/${moduleArt(title)}.svg`
    return `<image class="release-module-art" src="${src}" mode="aspectFit" aria-hidden="true"/>${heading}`
  })
}
const details = releases.map(({ series, body }, index) => {
  const condition = index === 0 ? 'selectedIndex === 0' : `selected.series === '${series}'`
  return `    <block wx:if="{{${condition}}}">\n        ${toWxml(body)}\n    </block>`
}).join('\n')
const content = `<!-- 作者：DBAA-LCT｜由 scripts/build-release-notes.mjs 生成版本说明 -->
<template name="release-cover">
  <view class="release-cover-art" aria-hidden="true">
    <view class="release-cover-orbit"/>
    <view class="release-cover-orbit release-cover-orbit-small"/>
    <text class="release-cover-sparkle">✦</text>
  </view>
  <view class="release-cover-copy">
    <view class="release-cover-meta">
      <text>{{release.date}}</text>
      <text wx:if="{{!detail && index === 0}}" class="release-cover-latest">最新一期</text>
    </view>
    <text class="release-cover-version">{{release.version}}</text>
    <text class="release-cover-title">{{release.title}}</text>
  </view>
  <view wx:if="{{!detail}}" class="release-cover-action" aria-hidden="true">查看 <text>›</text></view>
</template>
<view class="page release-page">
  <block wx:if="{{selected}}">
    <view class="release-cover release-hero release-palette-{{selectedIndex % 3}}">
      <template is="release-cover" data="{{release: selected, detail: true}}"/>
    </view>
${details}
  </block>
  <block wx:else>
    <navigator class="release-guide-link" url="/pages-account/getting-started/index" hover-class="release-cover-pressed"
      aria-label="你练了么 {{releases[0].version}} Beta 版使用指引">
      <view class="release-guide-art" aria-hidden="true"/>
      <image class="release-guide-mark" src="/assets/brand/app-icon-144.png" mode="aspectFill" aria-hidden="true"/>
      <view class="release-guide-copy">
        <text class="release-guide-brand">你练了么</text>
        <text class="release-guide-version">{{releases[0].version}}</text>
        <text class="release-guide-caption">Beta 版使用指引</text>
      </view>
      <view class="release-guide-action" aria-hidden="true">查看 <text>›</text></view>
    </navigator>
    <navigator wx:for="{{releases}}" wx:key="series" class="release-cover release-palette-{{index % 3}}"
      url="/pages-account/release-notes/index?version={{item.version}}" hover-class="release-cover-pressed"
      aria-label="{{item.version}} {{item.title}}，查看详情">
      <template is="release-cover" data="{{release: item, index: index}}"/>
    </navigator>
  </block>
</view>
`
const css = styles[1].trimEnd().replace(/^ {4}/gm, '')

await Promise.all([
  copyFile(new URL('release-dial.png', source), new URL('art/release-dial.png', output)),
  writeFile(new URL('index.wxml', output), content),
  writeFile(new URL('index.wxss', output), `/* 作者：DBAA-LCT｜由 scripts/build-release-notes.mjs 生成版本说明 */\n@import "./layout.wxss";${css}\n`),
  writeFile(new URL('releases.js', output),
    `// 作者：DBAA-LCT｜由 scripts/build-release-notes.mjs 生成版本说明\nmodule.exports = ${JSON.stringify(catalog, null, 2)}\n`),
  writeFile(new URL('../miniprogram/utils/latest-release.js', import.meta.url),
    `// 作者：DBAA-LCT｜由 scripts/build-release-notes.mjs 生成版本说明\nmodule.exports = ${JSON.stringify(catalog[0], null, 2)}\n`),
  writeFile(new URL('../miniprogram/utils/release-notes-version.js', import.meta.url),
    `// 作者：DBAA-LCT｜由 scripts/build-release-notes.mjs 生成版本说明\nmodule.exports = require('./current-release').version\n`)
])
