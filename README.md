# EmoteKey

Bạn nhỏ ngồi trên màn hình, gõ phím và bấm chuột theo bạn. Dành cho Windows 10/11 (64-bit), miễn phí.

*A free desktop companion for Windows that types and clicks along with you. Fork of [KuroCat](https://github.com/qianyiai/KuroCat) (MIT).*

## Có gì trong app

- 4 nhân vật: Rùa, Mèo (6 màu lông), Cá voi, Claude
- 13 loại tiếng switch bàn phím cơ
- Tự nhắm mắt khi nhận ra ô mật khẩu; bấm `Alt+Shift+L` để nhắm mắt ngay
- Nguồn trình duyệt nền trong suốt cho OBS
- Hiện trạng thái của trợ lý AI như Claude Code, kèm mức đầy của phiên
- Giao diện tiếng Việt và 12 ngôn ngữ khác

## App đọc phím để làm gì

Nhân vật cần biết bạn vừa bấm phím nào để cử động theo, kể cả khi bạn đang ở app khác. Vì vậy EmoteKey đọc phím và chuột trên toàn máy, và một số phần mềm diệt virus có thể nghi nhầm.

- Chữ bạn gõ không được lưu lại và không gửi đi.
- App chỉ đếm số phím và số click theo giờ, lưu ở `%APPDATA%\emotekey\activity_stats.json` trên máy bạn.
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
- Tác giả và nguồn của từng hình, âm thanh: xem [NOTICE.txt](NOTICE.txt).

Claude là nhân vật fan không chính thức. EmoteKey không do Anthropic làm, bảo trợ hay liên kết. EmoteKey cũng không phải bản chính thức của KuroCat.
