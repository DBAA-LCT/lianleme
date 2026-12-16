<!-- 作者：DBAA-LCT｜English project overview -->
# Lianleme · 你练了么

[简体中文](README.md) · **English**　｜　[Web client](https://github.com/DBAA-LCT/lianleme-web) · [Release notes (中文)](docs/release-notes/release-notes.html) · [License](LICENSE)

Lianleme is a free habit tracker for WeChat. Plan your day on a 24-hour dial, check off a habit with one tap, and add a photo or a private note. Invite friends to join a habit when you want company.

I built and maintain Lianleme independently. As of December 2026, approximately **50–60 people** have used the live Mini Program on WeChat.

<p align="center">
  <a href="docs/miniprogram.jpg"><img src="docs/miniprogram.jpg" width="172" alt="Lianleme Mini Program code"></a><br>
  Scan with WeChat to open Lianleme
</p>

## A day in Lianleme

<table>
  <tr>
    <th width="33%" align="center">Today’s checklist</th>
    <th width="33%" align="center">Check-in reminders</th>
    <th width="33%" align="center">Weekly statistics</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/today.jpg"><img src="docs/screenshots/today.svg" alt="Today’s checklist" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/reminders.jpg"><img src="docs/screenshots/reminders.jpg" alt="Check-in reminders" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/weekly.jpg"><img src="docs/screenshots/weekly.jpg" alt="Weekly statistics" width="280"></a></td>
  </tr>
  <tr>
    <th width="33%" align="center">WeChat notifications</th>
    <th width="33%" align="center">Journal and reactions (redacted)</th>
    <th width="33%" align="center">Habit schedules</th>
  </tr>
  <tr>
    <td align="center"><a href="docs/screenshots/notification.jpg"><img src="docs/screenshots/notification.jpg" alt="WeChat notifications" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/journal.png"><img src="docs/screenshots/journal.png" alt="Journal and reactions (redacted)" width="280"></a></td>
    <td align="center"><a href="docs/screenshots/schedule.jpg"><img src="docs/screenshots/schedule.jpg" alt="Habit schedules" width="280"></a></td>
  </tr>
</table>

- **Plan around your schedule.** Pick weekdays, specific days, or a rotating shift such as four days on and two off. Add an extra session today without changing the recurring plan.
- **Take a day off.** Skipping preserves your streak. The statistics view counts skips separately so they never inflate your completion rate.
- **Choose what to share.** Keep a journal entry private or share a check-in with friends. Choose which text, photos, and statistics to include.
- **Record steps when you check in.** Enable WeRun for individual habits to save a snapshot of your step count. Check-ins work without that permission.

## Development

This repository contains the WeChat Mini Program. The [Web client](https://github.com/DBAA-LCT/lianleme-web) shares its private API. Login, sync and reminders require a compatible service.

See the [development guidelines (Chinese)](AGENTS.md). With the Node.js version in [.nvmrc](.nvmrc), run `npm ci`, `python scripts/check_conventions.py` and `npm run check` from the repository root. Tests run without the private service.

Import [miniprogram/](miniprogram/) into WeChat DevTools with your test AppID. [Configuration](miniprogram/config.js) defaults to production. Point it at your own compatible service before integration testing. See [API calls](miniprogram/api/) and [public asset copies](static/).

## License

Original project code is licensed under the [GNU Affero General Public License version 3 only](LICENSE) (`AGPL-3.0-only`). If you modify the program and users interact with that version over a network, you must prominently offer those users access to its corresponding source at no charge. See section 13.

The dial adapts [Circal](https://github.com/VSHT3/circal). Third-party code and artwork retain their own terms. See [third-party notices](THIRD_PARTY_NOTICES.md) and check the original permissions before reusing design assets.
