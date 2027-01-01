# EmoteKey

Bạn nhỏ ngồi trên màn hình, gõ phím và bấm chuột theo bạn. Dành cho Windows 10/11 (64-bit), miễn phí.

**[English below](#english)**

![4 nhân vật gõ phím / 4 characters typing](.github/images/go-phim.gif)

## Có gì trong app

- 4 nhân vật: Rùa, Mèo (6 màu lông), Cá voi, Claude
- Thêm Miku và Teto bằng gói tải riêng, miễn phí, ở mục [Releases](https://github.com/KaizyIsHere/EmoteKey/releases/latest)
- 13 loại tiếng switch bàn phím cơ
- 10 bộ phím, chuột đổi màu theo
- Miệng cử động theo giọng nói; hét thì sợ, quát thì tức (mặc định tắt)
- Tự nhắm mắt khi nhận ra ô mật khẩu; bấm `Alt+Shift+L` để nhắm mắt ngay
- Nguồn trình duyệt nền trong suốt cho OBS
- Hiện trạng thái của trợ lý AI như Claude Code, kèm mức đầy của phiên
- 13 ngôn ngữ, tự chọn theo vùng đặt trên Windows; đổi được trong menu

## App đọc phím để làm gì

Nhân vật cần biết bạn vừa bấm phím nào để cử động theo, kể cả khi bạn đang ở app khác. Vì vậy EmoteKey đọc phím và chuột trên toàn máy, và một số phần mềm diệt virus có thể nghi nhầm.

- Chữ bạn gõ không được lưu lại và không gửi đi.
- App chỉ đếm số phím và số click theo giờ, lưu ở `%APPDATA%\emotekey\activity_stats.json` trên máy bạn.
- Mic mặc định tắt. Khi bạn bật, app chỉ đo độ to và độ cao của giọng ngay trên máy, không ghi âm, không gửi đi (`src-tauri/src/voice.rs`).
- Bản này tắt phần tự cập nhật và gửi thống kê của app gốc (`PHONE_HOME_DISABLED` trong `src-tauri/src/updater.rs`).
- App chỉ mở cổng nội bộ `127.0.0.1` cho trạng thái AI và OBS. Khi bật nguồn OBS, người xem livestream thấy được phím bạn gõ.

Phần đọc phím nằm ở `src-tauri/src/input_hook.rs`, phần đếm phím ở `src-tauri/src/activity_stats.rs`.

## Tự build

Cần Node.js, Rust và Visual Studio Build Tools (C++).

```
npm ci
npx tauri build --bundles nsis
```

Bộ cài nằm trong `src-tauri/target/release/bundle/nsis/`.

Thư mục `android` và `src-kylin` giữ nguyên từ KuroCat, EmoteKey không dùng và chưa kiểm tra.

## Giấy phép

- **Mã nguồn:** MIT, Copyright (c) 2026 KuroCat Contributors. Xem [LICENSE](LICENSE).
- **Hình Cá voi và Claude:** CC BY-NC-SA 4.0, **không dùng cho mục đích thương mại**. Hai bộ hình này không theo giấy phép MIT.
- **Rùa:** vẽ lại từ Google Noto Emoji, Apache 2.0.
- **Gói Miku, Teto:** tác phẩm của người hâm mộ, không chính thức, có dùng công cụ AI, chỉ phát miễn phí, **không dùng cho mục đích thương mại**. Hình không nằm trong app hay mã nguồn này và không theo giấy phép MIT.
  - この作品はピアプロ・キャラクター・ライセンスに基づいてクリプトン・フューチャー・メディア株式会社のキャラクター「初音ミク」を描いたものです。 Hatsune Miku, © Crypton Future Media, Inc. 2007, [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/)
  - 重音テト © 線 / 小山乃舞世 / TWINDRILL
- Tác giả và nguồn của từng hình, âm thanh: xem [NOTICE.txt](NOTICE.txt).

Claude là nhân vật fan không chính thức. EmoteKey không do Anthropic làm, bảo trợ hay liên kết. EmoteKey cũng không phải bản chính thức của KuroCat, và không liên kết với Crypton Future Media hay TWINDRILL.

---

# English

A little friend that sits on your screen, typing and clicking along with you. Free, for Windows 10/11 (64-bit). Based on [KuroCat](https://github.com/qianyiai/KuroCat) (MIT).

## Features

- 4 characters: Turtle, Cat (6 coats), Whale, Claude
- Miku and Teto as free, separate packs on the [Releases](https://github.com/KaizyIsHere/EmoteKey/releases/latest) page
- 13 mechanical key switch sounds
- 10 keycap sets with a matching mouse
- Mouth moves with your voice; screams scare it, shouts make it angry (off by default)
- Covers its eyes when it recognizes a password box; press `Alt+Shift+L` to cover them right away
- Transparent browser source for OBS
- Shows the status of AI assistants such as Claude Code, including how full the session is
- 13 languages, chosen from your Windows region format; you can change it in the menu

## Why it reads your keyboard

The character needs to know which key you pressed so it can move with you, even while you work in another app. EmoteKey therefore reads keys and mouse input across the whole PC, and some antivirus tools may flag it by mistake.

- What you type is not saved and not sent anywhere.
- The app only counts keys and clicks per hour, in `%APPDATA%\emotekey\activity_stats.json` on your PC.
- The microphone is off by default. When you turn it on, the app only measures loudness and pitch on your PC; nothing is recorded or sent (`src-tauri/src/voice.rs`).
- This build turns off the original app's auto-update and statistics (`PHONE_HOME_DISABLED` in `src-tauri/src/updater.rs`).
- The app only opens local `127.0.0.1` ports, for AI status and OBS. While the OBS source is on, your viewers can see the keys you type.

The key hook is in `src-tauri/src/input_hook.rs` and the counter is in `src-tauri/src/activity_stats.rs`.

## Build it yourself

You need Node.js, Rust and Visual Studio Build Tools (C++).

```
npm ci
npx tauri build --bundles nsis
```

The installer is written to `src-tauri/target/release/bundle/nsis/`.

The `android` and `src-kylin` folders come from KuroCat. EmoteKey does not use them and has not tested them.

## License

- **Source code:** MIT, Copyright (c) 2026 KuroCat Contributors. See [LICENSE](LICENSE).
- **Whale and Claude artwork:** CC BY-NC-SA 4.0, **no commercial use**. This artwork is not covered by the MIT License.
- **Turtle:** redrawn from Google Noto Emoji, Apache 2.0.
- **Miku and Teto packs:** unofficial fan works made with the help of AI tools, free of charge, **no commercial use**. The artwork is not in the app or this source code and is not covered by the MIT License.
  - Hatsune Miku, © Crypton Future Media, Inc. 2007, [CC BY-NC 3.0](https://creativecommons.org/licenses/by-nc/3.0/), used under the Piapro Character License
  - Kasane Teto (重音テト) © 線 / 小山乃舞世 / TWINDRILL
- Authors and sources for all artwork and sound: see [NOTICE.txt](NOTICE.txt).

Claude is an unofficial fan character. EmoteKey is not made, sponsored or endorsed by Anthropic, it is not an official KuroCat release, and it is not affiliated with Crypton Future Media or TWINDRILL.
