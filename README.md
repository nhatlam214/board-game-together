# TableTogether (bản chơi trực tuyến)

Chơi **Color Clash**, **Boom Cats**, **Tiến lên** (miền Nam), **Poker** (Texas Hold'em), **Xì dách**, **Xí ngầu nói dối**, **Nối từ** và **Ma sói** với bạn bè qua trình duyệt. Một chương trình Node duy nhất vừa phục vụ trang web vừa làm máy chủ ván bài. Không cần tài khoản, không cần khóa API, không có tiền thật.

- Chủ phòng tạo phòng, gửi **mã 5 ký tự** hoặc **link mời** (`/r/MÃ`) cho bạn bè.
- Ai cũng phải đặt tên (ít nhất 2 ký tự) trước khi vào phòng; đổi tên lại được trong Hồ sơ. Mỗi người chọn hình đại diện, bấm **Sẵn sàng**. Chủ phòng chọn trò, chỉnh luật, thêm hoặc bớt máy (4 mức khó), rồi bấm **Bắt đầu**.
- Hết ván thì **Đấu lại** (tính tỉ số loạt trận) hoặc **Về phòng chờ**.
- Rớt mạng: trong 30 giây đầu ghế được giữ nguyên, sau đó máy chơi thay. Mở lại trang (cùng trình duyệt) là vào lại đúng ghế, đúng ván.
- Máy chủ giữ toàn bộ luật và bộ bài. Mỗi người chỉ nhận đúng bài của mình, nên mở công cụ trình duyệt cũng không xem được bài người khác.
- **Ma sói**: máy chủ làm người dẫn. Chủ phòng chọn vai (hoặc để tự động theo số người), nhưng không ai, kể cả chủ phòng, nhận được vai của người khác. Sói chỉ thấy đồng bọn, Tiên tri chỉ thấy kết quả mình soi.
- Chủ phòng có nút **Kết thúc ván** (Poker, Xì dách, Ma sói khi chọn "không giới hạn"; Tiến lên, Nối từ, Xí ngầu nói dối thì xếp hạng theo tình hình lúc đó).
- Giao diện kiểu A: khung và nền pixel, chữ đậm dễ đọc. Ba trò mới (Tiến lên, Nối từ, Xí ngầu nói dối) dùng đúng bàn chơi của bản artifact; máy chủ chạy luật và máy chơi cùng.

## Xu (tiền chơi)

Xu chỉ để chơi: không nạp bằng tiền thật, không đổi ra tiền, không có hộp quà may rủi.

- Người mới được **1.000 xu**. Hết xu thì không được tặng thêm: chỉ có điểm danh hoặc thắng ván.
- **Điểm danh mỗi ngày**: lần đầu 100 xu, mỗi lần sau thêm 25 xu, từ lần thứ 7 trở đi 250 xu. Ngày tính theo giờ Việt Nam. Lỡ một ngày không bị tụt mức.
- **Mức cược** (chủ phòng chọn trong phòng): Giao hữu (miễn phí), Đồng, Bạc, Vàng.
  - Các trò xếp hạng (Color Clash, Boom Cats, Tiến lên, Nối từ, Xí ngầu nói dối): phí Đồng 50, Bạc 200, Vàng 1.000. Hạng nhất nhận phí × (khoảng 1,6 khi 2 người, 1,55 khi 3 người, 2,2 khi 4 người...), hạng nhì hoà vốn (từ 3 ghế), các hạng sau được hoàn 30% phí. Máy cũng tính ghế nhưng không trả phí, nên thắng máy vẫn có lời nhưng nhà cái giữ khoảng 5%.
  - Poker và Xì dách: xu chính là chip. Vào bàn Đồng 200, Bạc 800, Vàng 4.000 xu; bàn chơi với đúng số chip đó (mù và mức cược theo tỉ lệ). Hết ván đổi chip còn lại ra xu, ít nhất được 20% tiền vào bàn.
  - Ma sói: phe thắng nhận phí × 1,4, phe thua được hoàn 30%. Dừng ván giữa chừng thì hoàn đủ phí.
  - Rời ván có phí giữa chừng: nhận ngay 30% phí (Poker, Xì dách: đổi chip đang có ra xu, ít nhất 20%). Chủ phòng đưa cả phòng về phòng chờ giữa ván thì những người còn lại được hoàn đủ phí.
- **Cửa hàng**: chân dung, lưng bài, nền bàn, giá cố định. Đồ đã mua đi theo người chơi (lưu trên máy chủ), mở trên trình duyệt nào cũng có.
- Xu riêng từng người, lưu trên máy chủ (`DATA_DIR/players.json`), gắn với một mã ngẫu nhiên lưu trong trình duyệt; đổi tên không đổi ví. Xóa dữ liệu trình duyệt là thành người mới; mỗi địa chỉ mạng chỉ nhận xu khởi đầu cho 5 người mới mỗi ngày.

## 1. Chạy trên máy của bạn

Cần **Node.js 18 trở lên** (tải ở nodejs.org).

```bash
npm install
npm start
```

Mở http://localhost:3000.

### Chơi cùng mạng Wi-Fi

Khi chạy, màn hình in ra địa chỉ dạng `http://192.168.x.x:3000`. Bạn bè cùng Wi-Fi mở địa chỉ đó (hoặc link mời) là vào được. Nếu không vào được, cho phép Node qua tường lửa của máy (Windows sẽ hỏi lần đầu chạy).

## 2. Đưa lên mạng để chơi với bạn ở xa

Chọn một trong các cách dưới. Tất cả đều làm trên tài khoản của bạn.

### Cách nhanh nhất: đường hầm Cloudflare (miễn phí, không cần tài khoản)

Giữ `npm start` đang chạy, mở cửa sổ dòng lệnh khác:

```bash
cloudflared tunnel --url http://localhost:3000
```

Cài `cloudflared` theo hướng dẫn trên trang của Cloudflare. Lệnh in ra một địa chỉ `https://....trycloudflare.com`: gửi địa chỉ đó cho bạn bè. Máy bạn phải bật trong lúc chơi, và địa chỉ đổi mỗi lần chạy lại.

Cách tương tự: `ngrok http 3000` (cần tài khoản ngrok miễn phí).

### Chạy luôn trên máy chủ (Render, Railway, Fly.io...)

Đưa thư mục này lên một kho GitHub của bạn rồi tạo dịch vụ web trỏ tới kho đó:

- **Render** (Web Service): Build `npm install`, Start `npm start`. Gói miễn phí ngủ sau một lúc không ai vào, lần mở đầu tiên chờ chừng nửa phút.
- **Railway**: tạo dự án từ kho GitHub, Railway tự nhận `npm start`.
- **Fly.io**: `fly launch` trong thư mục này (dùng sẵn Dockerfile).

Các dịch vụ này đều tự gán biến `PORT` và hỗ trợ WebSocket. Giá và gói miễn phí thay đổi theo thời gian, xem trang giá của họ trước khi đăng ký.

### Docker

```bash
docker build -t tabletogether .
docker run -p 3000:3000 -v tt-data:/data tabletogether
```

## 3. Cài đặt qua biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `3000` | Cổng web |
| `HOST` | `0.0.0.0` | Địa chỉ lắng nghe |
| `GRACE_MS` | `30000` | Thời gian giữ ghế khi rớt mạng trước khi máy chơi thay (ms) |
| `DATA_DIR` | `./data` | Thư mục lưu xu và đồ đã mua (`players.json`) |

### Lưu xu khi đưa lên mạng

Xu nằm trong `DATA_DIR/players.json`. Trên máy của bạn thì file này cứ thế nằm đó. Trên các dịch vụ như Render hay Railway, ổ đĩa thường bị **xóa mỗi lần triển khai lại hoặc khởi động lại**, nên xu sẽ về lại từ đầu. Muốn giữ xu lâu dài:

- **Railway**: thêm một Volume, gắn vào ví dụ `/data`, rồi đặt biến `DATA_DIR=/data`.
- **Fly.io**: tạo volume (`fly volumes create data`), gắn vào `/data` trong `fly.toml`, đặt `DATA_DIR=/data`.
- **Render**: gói có Persistent Disk (gói trả phí), gắn vào `/data`, đặt `DATA_DIR=/data`.
- **Docker**: `docker run -p 3000:3000 -v tt-data:/data tabletogether`.

Chơi thử với bạn bè trong một buổi thì không cần bước này.

## 4. Kiểm thử

```bash
npm test
```

Gồm test luật và bot (hàng nghìn ván máy với máy), test nhiều người chơi thật qua WebSocket cho cả tám trò (vào phòng, đồng bộ, nước đi cũ hoặc bị gửi trùng, hai người bấm cùng lúc, rớt mạng rồi vào lại, không lộ bài, không lộ vai Ma sói, chơi hết ván), và test xu (trả theo hạng, chip đổi ra xu, rời ván giữa chừng, điểm danh, cửa hàng, khởi động lại máy chủ vẫn còn xu).

`npm run test:ui` mở trang web thật trong cửa sổ giả lập (jsdom), bấm tạo phòng, vào bằng link mời, chọn mức cược, điểm danh, mua đồ, bắt đặt tên, chơi hết ván cả tám trò, đấu lại, rớt mạng rồi vào lại, và báo mọi lỗi phía trình duyệt. Nó không vẽ hình thật, nên vẫn nên thử một ván bằng trình duyệt thật.

## 5. Cấu trúc

```
server/index.js      máy chủ web + WebSocket
server/rooms.js      phòng, ghế, chủ phòng, bot, hẹn giờ, nối lại, phí bàn
server/wallets.js    xu, điểm danh, đồ đã mua (lưu ra file)
server/games/        mỗi trò một "adapter": luật, che bài, lịch bot
shared/              luật và bot, dùng chung cho máy chủ và trình duyệt
public/              trang web: bàn canvas (Color Clash, Boom Cats), bàn đơn giản
                     (simple.js: Poker, Xì dách, Ma sói), bàn của bản artifact cho
                     Tiến lên, Nối từ, Xí ngầu nói dối (play.js + srvplay.js), phòng chờ, xu
client/              nguồn của public/index.html (trang artifact, CSS kiểu A)
scripts/build-page.js  dựng lại public/index.html: npm run build:page
test/                kiểm thử
```

### Thêm trò mới

1. Viết luật dạng hàm thuần (`create / check / step / waitingOn / legalActions`) trong `shared/`.
2. Viết adapter trong `server/games/` theo mẫu `cc.js`: chuẩn hóa luật, `mask` (mỗi người thấy gì), `filterEvents`, `plan` (bot đi lúc nào, đồng hồ lượt).
3. Đăng ký trong `server/games/index.js`, rồi dạy trang web vẽ trò đó (`public/js/table.js`, `netmatch.js`).

Trò theo khuôn plug-in của bản artifact (GAMES.md) thì nhanh hơn: chép luật, bot vào `shared/`, giao diện `xxui.js` vào `public/js/`, CSS vào `client/css/`, thêm một dòng `make(...)` trong `server/games/plug.js`, thêm vào `GAMES` của `srvplay.js` và danh sách trò trong `lobby.js`, rồi `npm run build:page`.

## 6. Giới hạn hiện tại

- Phòng nằm trong bộ nhớ: khởi động lại máy chủ là mất các phòng đang mở (xu thì vẫn còn, xem phần Lưu xu).
- Chạy một tiến trình, đủ cho nhóm bạn bè; chưa tính chuyện hàng nghìn người cùng lúc.
- Đường hầm chỉ sống khi máy bạn còn bật.
- Poker, Xì dách và Ma sói vẫn dùng bàn chơi dạng trang (thẻ người chơi, lá bài, nút bấm), chưa dùng bàn của bản artifact.
- Chưa thử bằng trình duyệt thật ở bản này: test chỉ chạy trong cửa sổ giả lập.
- Ma sói không có trò chuyện bằng giọng: thảo luận bằng các câu có sẵn (tố cáo, tin, nhận Tiên tri) và ô chat của bàn.
