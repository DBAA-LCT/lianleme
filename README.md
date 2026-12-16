<!-- 作者：DBAA-LCT｜你练了么项目首页 -->
# 你练了么 · Lianleme

**简体中文** · [English](README.en.md)　｜　[Web 端](https://github.com/DBAA-LCT/lianleme-web) · [版本记录](docs/release-notes/release-notes.html) · [许可证](LICENSE)

你练了么是一款免费的微信习惯打卡小程序。用 24 小时表盘安排一天，完成后点一下打卡，还可以写下感受、附上照片，或邀请朋友一起坚持。

这款小程序由我独立开发和维护，已在微信上线。截至 2026 年 12 月，约有 **50～60 人**使用过「你练了么」。

<p align="center">
  <a href="docs/miniprogram.jpg"><img src="docs/miniprogram.jpg" width="172" alt="你练了么微信小程序码"></a><br>
  微信扫一扫，打开「你练了么」
</p>

## 从安排到记录

<table>
  <tr>
    <th width="33%" align="center">今日清单</th>
    <th width="33%" align="center">打卡提醒</th>
    <th width="33%" align="center">每周统计</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/today.jpg"><img src="docs/screenshots/today.svg" alt="今日清单" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/reminders.jpg"><img src="docs/screenshots/reminders.jpg" alt="打卡提醒" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/weekly.jpg"><img src="docs/screenshots/weekly.jpg" alt="每周统计" width="280"></a></td>
  </tr>
  <tr>
    <th width="33%" align="center">微信服务通知</th>
    <th width="33%" align="center">随笔与互动（已脱敏）</th>
    <th width="33%" align="center">打卡项安排</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/notification.jpg"><img src="docs/screenshots/notification.jpg" alt="微信服务通知" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/journal.png"><img src="docs/screenshots/journal.png" alt="随笔与互动（已脱敏）" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/schedule.jpg"><img src="docs/screenshots/schedule.jpg" alt="打卡项安排" width="280"></a></td>
  </tr>
</table>

- **安排有规律的事**　可以只选工作日、指定星期，也可以设置「上 4 休 2」这样的轮班周期。今天临时多练一次，不会改变之后的计划。
- **区分完成和跳过**　休息一天可以选择跳过，连续天数会保留。统计页单独列出跳过次数，完成率只计算实际完成的记录。
- **决定分享多少**　可以只给自己写随笔，也可以邀请朋友加入同一个待办。分享时可选择是否附上文字、照片和统计。
- **回看当天的状态**　为某个待办开启微信运动后，打卡时可以保存当时的步数。不授权也能正常打卡。

## 开发与贡献

本仓库提供微信小程序源码。[Web 客户端](https://github.com/DBAA-LCT/lianleme-web) 独立维护。两端通过 HTTPS 访问同一套私有服务。登录、同步和提醒需要可用的服务端。

先读[开发与评审规范](AGENTS.md)。使用 [.nvmrc](.nvmrc) 指定的 Node.js 版本，在仓库根目录运行以下命令。自动化测试无需部署后端。

```sh
npm ci
python scripts/check_conventions.py
npm run check
```

打卡记录、个人历史和动态请求统一从 [api/checkins.js](miniprogram/api/checkins.js) 调用。打卡流程可从[页面反馈](miniprogram/pages/spider-track-preview/checkin-feedback.js) 追踪到[参数和状态规则](miniprogram/models/checkin.js)、[提交服务](miniprogram/services/checkin.js)和[重试存储](miniprogram/storage/checkin-retries.js)。网页登录接口见 [api/web-login.js](miniprogram/api/web-login.js)。

在微信开发者工具中导入 [miniprogram/](miniprogram/)，使用自己的测试 AppID。[配置文件](miniprogram/config.js) 默认连接线上服务。联调时请使用自己的兼容接口，避免向生产环境写入测试数据。接口调用见 [api](miniprogram/api/)。[static](static/) 保存线上图片的副本，用于资源校验，不打入小程序包。新增资源应先完成服务端发布。

欢迎通过 [Issues](https://github.com/DBAA-LCT/lianleme/issues) 反馈问题。请附上复现步骤、预期结果和微信版本，截图请先遮住个人信息。

## 许可证

本项目的原创代码采用 [GNU AGPL v3.0，仅限此版本](LICENSE)（`AGPL-3.0-only`）。如果修改程序并让用户通过网络与修改版交互，须向这些用户显著提供免费获取该版本对应源码的途径，详见第 13 条。

表盘改编自 [Circal](https://github.com/VSHT3/circal)。第三方代码、字体、图标与插画遵循各自的许可条件，详见[第三方声明](THIRD_PARTY_NOTICES.md)。复用设计素材前请核对原始授权。
