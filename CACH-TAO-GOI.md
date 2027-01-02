# Cách tạo gói nhân vật cho EmoteKey

Gói là một file `.zip`. Trong app: chuột phải vào nhân vật → mục **Nhân vật** → **+ Thêm nhân vật** → chọn file zip.
App chỉ đọc ảnh WebP và file thông số, bỏ qua mọi file khác trong zip.

## Trong zip có gì

Với nhân vật có mã là `ban-moi`:

| File | Bắt buộc | Là hình gì |
|---|---|---|
| `nhan-vat.json` | có | tên, ghi công, vị trí các bộ phận |
| `ban-moi_mo.webp` | có | nhân vật nhìn thẳng, mắt mở, **không** có phần mắt sẽ lia, miệng, tay |
| `ban-moi_nham.webp` | có | như trên, mắt nhắm |
| `ban-moi_cuoi.webp` | có | như trên, mắt cười ^^ |
| `ban-moi_truoc.webp` | có | phần đầu nằm trước tay (cằm, tóc trước), vẽ đè lên tay khi tay đưa lên mặt |
| `ban-moi_hocmat.webp` | có | vùng mắt được phép hiện ra; chỗ nào có mi, tóc, gọng kính che thì để trống |
| `ban-moi_dongtu.webp` | có | phần mắt lia theo chuột. Mắt không có tròng trắng (kiểu chibi) thì vẽ cả con mắt ở đây, và ở hình `mo` tô màu da vào chỗ đó |
| `ban-moi_may.webp` | có | miếng da (và tóc nếu tóc đè lên) che lông mày gốc, khi app vẽ lông mày giận / sợ |
| `ban-moi_tocL.webp`, `_tocR` | không | tóc hai bên, đung đưa được |
| `ban-moi_chom.webp` | không | chỏm tóc trên đầu |
| `ban-moi_duoi.webp` | không | đuôi, nằm sau thân và trước tóc; vẽ đủ cao để bàn phím không che mất |
| `ban-moi_tuc.webp` | không | mí mắt xếch khi giận |
| `ban-moi_saomat.webp` | không | con ngươi không có đốm sáng, dùng khi mắt lấp lánh |
| `ban-moi_so.webp` | không | nhân vật như hình `mo` nhưng mắt hoảng sợ vẽ sẵn, dùng khi hét vào mic. Không có thì app tự co nhỏ con ngươi |

Mọi ảnh là WebP nền trong, cỡ **896 x 1112**, các lớp xếp chồng khít nhau. Riêng `tocL` và `tocR` được rộng **1344 x 1112** (thừa đều hai bên) cho tóc dài.
Mỗi ảnh tối đa 4 MB, cả zip tối đa 24 MB.

## File `nhan-vat.json`

Tọa độ tính trên khung **224 x 278** (lấy vị trí trên ảnh chia 4). L là bên trái ảnh, R là bên phải ảnh.

```json
{
  "format": 1,
  "id": "ban-moi",
  "name": "Bạn mới",
  "credit": "Hình của ..., giấy phép ...",
  "rig": {
    "shoulderL": [90, 184],
    "shoulderR": [136, 184],
    "eyeL": [88.8, 141],
    "eyeR": [137.6, 141],
    "browL": [85, 112],
    "browR": [133.5, 111],
    "cheekL": [82, 157],
    "cheekR": [144.5, 157],
    "chin": [125, 170],
    "crown": [113, 32],
    "mouth": { "x": 112.6, "y": 158, "tilt": 0, "scale": 1 },
    "hairL": [52, 150],
    "hairR": [174, 150],
    "tuft": [112.6, 34],
    "tail": [126, 254],
    "swing": 1,
    "sleeves": "long",
    "colors": {
      "ink": "#17182f",
      "skin": "#fbe2d6",
      "brow": "#1d1c3a",
      "sleeve": "#383763",
      "trim": "#e8d3b0"
    }
  }
}
```

- `id`: 2 đến 24 ký tự, chỉ chữ thường không dấu, số và gạch ngang. Không trùng nhân vật có sẵn.
- `name`: tên hiện trong menu, tối đa 20 ký tự. `credit` hiện trong mục giới thiệu.
- `crown` là đỉnh đầu, `chin` là cằm.
- `hairL`, `hairR`, `tuft`, `tail`: điểm gốc để tóc, chỏm, đuôi xoay quanh. Không có lớp đó thì bỏ dòng đó.
- `swing`: tóc đung đưa mạnh hay nhẹ, 0 đến 3.
- `mouth.style`: `line` (mặc định) là miệng có nét viền. `soft` là miệng hồng mềm, không viền. Cần EmoteKey 5.7.4 trở lên, bản cũ hơn vẫn nhập được nhưng hiện miệng nét viền.
- `sleeves`: `long` là tay áo liền từ vai, có viền ren ở cổ tay. `flare` là ống tay rời, loe, hở bắp tay (kiểu Miku).
- `colors`: màu nét viền, da, lông mày, tay áo, viền tay áo. Miệng và hai tay do app tự vẽ.

## Gói nét đậm (format 2), không cần ảnh

Cần EmoteKey 5.7.6 trở lên. Zip chỉ có `nhan-vat.json` với `"format": 2` và mục `draw` thay cho `rig`: nhân vật vẽ bằng nét SVG.

- `paths`: các nét, mỗi nét là một chuỗi kiểu thuộc tính `d` của SVG.
- `torso`, `head`: các bước vẽ theo thứ tự. `part` tô và viền một nét, `skin` là da mặt, `oval` là hình bầu dục, `mirror` vẽ thêm bản lật gương, `clip` cắt theo một nét, `spin` xoay theo chuyển động (`hair`, `hit`, `fear`, `rage`, `wag`, `pet`, `laugh`).
- Mắt, miệng, tay do app vẽ. Đủ các mục: xem `PackDraw` trong `src/character.ts`.

Nhập lại gói cùng `id` sẽ thay bản cũ. Nút **Gỡ** hiện ra khi đang chọn nhân vật từ gói.

Chỉ chia sẻ hình của bạn, hoặc hình được phép chia sẻ.
