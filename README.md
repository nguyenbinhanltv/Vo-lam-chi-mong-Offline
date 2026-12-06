# Võ Lâm Chân Mệnh

Server tự dựng cho client H5 **Mộng Chí Tôn**. Client web gốc được giữ nguyên, còn backend Node.js viết lại mọi thứ game cần từ server: cổng đăng nhập, HTTP API, phục vụ file tĩnh/CDN, giao thức WebSocket nhị phân và gameplay. Trang đăng nhập và màn hình tải dùng logo riêng của dự án ("Mặc Long"), không dùng logo của nhà phát hành.

Chạy được hai bản client:

- `7c1bebf98598` (mặc định): bản mirror ổn định nhất, đầy đủ chức năng đã làm từ đầu dự án.
- `c4e0fb041d42` (bản mới của game gốc, bật bằng `CLIENT_BUILD=c4e0fb041d42`): thêm các chức năng của bản mới (xem [Gameplay đã có](#gameplay-đã-có)).

## Chạy nhanh

Không cần cài gì trước, kể cả Node.js. Script tự lo hết rồi mở trình duyệt vào game.

### Bước 1: Tải mã nguồn (chỉ làm một lần)

```bash
git clone https://github.com/nguyenbinhanltv/vo-lam-chan-menh.git
cd vo-lam-chan-menh
```

Hai lệnh này chạy được trên Windows (PowerShell, CMD), Linux và macOS. Repo nặng (client khoảng 1,7 GB), nên lần clone đầu mất một lúc. Không có git thì tải ZIP từ GitHub (**Code → Download ZIP**), giải nén rồi mở thư mục vừa giải nén.

### Bước 2: Chạy game (mỗi lần chơi)

Trong thư mục mã nguồn:

**Windows** (PowerShell hoặc CMD):

```powershell
.\run.bat
```

Hoặc bấm đúp vào file `run.bat`.

**Linux / macOS:**

```bash
./run.sh
```

Lần sau chơi tiếp chỉ cần làm bước 2.

Muốn chơi bản client mới `c4e0fb041d42`, đặt biến môi trường trước khi chạy:

```powershell
$env:CLIENT_BUILD='c4e0fb041d42'; .\run.bat
```

```bash
CLIENT_BUILD=c4e0fb041d42 ./run.sh
```

Khi server lên, màn hình in ra:

```
[vlcm] Đăng ký:   http://localhost:3100/dang-ky/
[vlcm] Đăng nhập: http://localhost:3100/
[vlcm] Quản trị:  http://localhost:3100/admin/  (không cần mã trên máy này)
[vlcm] Nhấn Ctrl+C để dừng.
```

| Địa chỉ | Dùng để |
|---|---|
| `http://localhost:3100/dang-ky/` | Đăng ký tài khoản (tên 4–32 ký tự `a-z 0-9 _`, mật khẩu từ 6 ký tự) |
| `http://localhost:3100/` | Đăng nhập, chọn server rồi vào game |
| `http://localhost:3100/admin/` | Trang quản trị nhân vật: cấp, tiền, điểm tiềm năng, ngoại hình, vật phẩm và vật phẩm nâng cấp, mặc nguyên bộ trang bị, kỹ năng (phái / Giang Hồ / khác), thú cưỡi kèm trang bị và ảo hóa, kinh mạch, rèn luyện, 14 danh hiệu, **thành tựu** (mở khóa tất cả / trao từng mã), nhiệm vụ (giao, hoàn thành, **hoàn thành tất cả / hoàn thành chuỗi**), bang hội, buff, tài khoản (khoá, tạo/xoá nhân vật), gói VIP. Không cần mã khi chạy bằng `run` trên máy mình |

Dừng server bằng **Ctrl+C**. Lần chạy sau dùng lại đúng lệnh `run.bat` / `./run.sh`, nhân vật vẫn còn.

### Script làm những gì

1. **Node.js:** dùng Node.js có sẵn nếu từ bản 20 trở lên. Nếu không có, tải Node.js 24.x mới nhất từ nodejs.org vào `.runtime/`, kiểm tra SHA-256 rồi dùng. Không cần quyền admin và không đổi gì trên hệ thống.
2. **Thư viện:** chạy `npm ci` ở lần đầu, và chỉ chạy lại khi `package-lock.json` thay đổi.
3. **Dữ liệu:** lưu nhân vật vào `.local/state.json`. Không dùng MySQL hay Redis và không đụng tới `server/storage/state.json` trong repo. Không cần cấu hình database, Redis hay nginx.
4. **Trình duyệt:** tự mở khi server đã sẵn sàng.
5. **Admin:** bật trang `/admin/` không cần mã (`ADMIN_LOCAL=1`). Trang chỉ nhận truy cập từ chính máy này. Chi tiết ở [Admin panel](docs/SETUP.md#admin-panel).

Bản client trong repo đã có đủ file đồ hoạ cho cả hai bản (khoảng 1,7 GB: bản đồ, nhân vật, hiệu ứng, nhạc, giao diện). Lần chạy đầu chỉ cần internet để tải Node.js và các gói npm; sau đó game chạy hoàn toàn offline. Thêm `-Offline` / `--offline` nếu muốn chắc chắn server không bao giờ gọi ra CDN gốc.

### Tuỳ chọn

Thêm vào sau lệnh chạy, ví dụ `.\run.bat -Port 3200 -OpenLogin` hoặc `./run.sh --port 3200 --open-login`.

| Windows | Linux / macOS | Tác dụng |
|---|---|---|
| `-Port 3200` | `--port 3200` | Chạy ở cổng khác (khi cổng 3100 đã bị dùng) |
| `-OpenLogin` | `--open-login` | Bỏ qua tài khoản: vào thẳng `/choi/`, gõ tên bất kỳ là chơi |
| `-NoBrowser` | `--no-browser` | Không tự mở trình duyệt |
| `-Reset` | `--reset` | Xoá dữ liệu game local rồi chạy lại từ đầu |
| `-Test` | `--test` | Chạy bộ test thay vì chạy server |
| `-PortableNode` | `--portable-node` | Dùng Node.js tải về kể cả khi máy đã có Node.js |
| `-Offline` | `--offline` | Không tải gì từ CDN gốc; file thiếu trả 404 (`OFFLINE=1`) |

### Gặp lỗi

- **`Cổng 3100 đang bị chiếm`:** cổng đang bị chương trình khác dùng, có thể là một server cũ chưa tắt. Tắt nó đi, hoặc chạy với `-Port 3200` / `--port 3200`.
- **`./run.sh: Permission denied`:** chạy `bash run.sh`, hoặc `chmod +x run.sh` một lần.
- **Linux báo `Cần curl hoặc wget để tải Node.js`:** máy chưa có Node.js và cũng không có công cụ để tải. Cài một trong hai, ví dụ `sudo apt install curl`.
- **Muốn làm lại từ đầu:** xoá thư mục `.local/` (dữ liệu game) và `.runtime/` (Node.js tải về). Cả hai đã nằm trong `.gitignore`.

## Gameplay đã có

- Di chuyển (server kiểm tra va chạm từng bước), nhiều người cùng thấy nhau, cổng dịch chuyển, chat.
- Đánh quái với kỹ năng và buff/debuff, AI quái, chết và hồi sinh, lên cấp tới 200, treo máy.
- **PK** theo chế độ Hòa bình / Tổ đội / Bang hội / Toàn thể, chỉ ở bản đồ cho phép PK; danh sách kẻ thù.
- **Quái rơi đồ** xuống đất: bảo vệ 30 giây cho người hạ quái và tổ đội, tự nhặt theo cấu hình treo máy.
- **Giao dịch** giữa người chơi, **thư** (Phi Cáp Truyền Thư), **quầy bày bán** và chợ.
- **PK nâng cao:** báo thù, ám sát, tỷ võ 1v1, bùa bang mở PK, chế độ PK khoá theo map; độc trừ máu theo thời gian cả trên người chơi.
- **16 phó bản** riêng cho từng người hoặc tổ đội: Thiên Quan 13 tầng, 12 phó bản boss, Doanh Trại 20 tầng, Mê Cung 16 tầng, Tàng Kinh Các 10 tầng. Tầng thiếu dữ liệu quái được lấp bằng quái thật mượn từ tầng trước (đánh dấu local); cổng chỉ mở khi diệt hết quái. Vào qua NPC Truyền Tống ở Tương Dương; có bảng boss thế giới.
- **Nhiệm vụ:** trọn bộ **507 nhiệm vụ gốc** của nhà phát hành (bảng chính thức) — 438 nhiệm vụ gắn quái sinh ngoài field, 69 nhiệm vụ còn lại nhắm quái elite/phó bản được sinh riêng khi nhận nhiệm vụ (model/HP thật, chỉ vị trí là local) nên **cả 507 đều hoàn thành được**. Kèm 28 nhiệm vụ chính + 6 nhiệm vụ hằng ngày tự viết (`source: "local"`).
- **Thành tựu & danh hiệu:** hệ Thành tựu 5 nhóm (đăng nhập/online, hướng dẫn, cấp & tu luyện, nâng cấp trang bị/thú, PvP) — cộng điểm thành tựu, trao danh hiệu và vật phẩm thưởng; dùng chung bảng với hệ danh hiệu trên đầu.
- **Công pháp** đủ 3 tab (Độc Cô Cửu Kiếm, Dịch Cân Kinh, Giáng Long Thập Bát Chưởng); **Binh khí** (Ám khí, Cung, Ống Tiêu); **Hộ Phù**, **Yến tiệc**, **Bùa May Mắn**.
- **Rèn trang bị:** cường hóa (+15), khảm ngọc, tẩy luyện dòng thuộc tính, thiên sinh, thăng cấp — chỉ số cộng thật vào chiến đấu; cấp càng cao càng khó.
- **Chơi một mình:** đấu trường có bot, kết hôn/sư đồ/kết bạn với nhân vật offline hoặc nhân vật thay thế.
- **Lời thoại quái** trên mọi map (`server/data/mobtalk-extra.json` chỉnh được).
- **Bản H5 `29ee050459b0`:** thêm 15 bản đồ và 7 chức năng (Hiệu ứng bay, Đổi phái, Hồn Hoàn, Lục Long, Thiên Phú, Bàn Quay, Vạn Bảo). Các chức năng này không đổi giao thức nên chạy trên cả hai bản client.
- **Bản client mới `c4e0fb041d42`** (`CLIENT_BUILD=c4e0fb041d42`; chi tiết ở [`docs/BUILD-c4e0fb041d42.md`](docs/BUILD-c4e0fb041d42.md) và [`docs/FEATURE-BACKLOG.md`](docs/FEATURE-BACKLOG.md)): nút "Sự kiện", Tiềm năng, Gói Đặc Quyền Ví, giải Tỷ Võ Liên Mạng, rèn Thần Khí, Tinh Linh, Ảo hoá chiêu thức, Ủy thác phó bản, hồi chiêu buff và chú thích buff, PK mục tiêu, báo cáo Tử trận, đồng hồ hồi sinh cho người xung quanh, cửa hàng điểm Chiến Hồn, Công bố tỷ lệ rơi đồ, tuỳ chọn bắt cặp đấu trường 3vs3. Một số bảng chỉ mở ở trạng thái trống hoặc báo "chưa mở" vì thiếu bảng dữ liệu gốc: 12 Con Giáp, Tiệm Đổi Bảo, Hoàng Đạo, Bàn Quay, Vương Gia và họ Công pháp mới của bản này.
- Mọi chức năng từng khoá sau nhiệm vụ (Ám khí, Công pháp, ...) đều đã mở; chỉ còn giới hạn theo cấp.
- Túi đồ, trang bị (hiện cung/tiêu lên lưng), cửa hàng, mall, thú cưỡi, kinh mạch, bang hội, tổ đội, bạn bè, xếp hạng, danh hiệu, ngồi thiền, khinh công, liên trảm, Đan Điền, Cảnh giới, Hoa Sơn Luận Kiếm, kết hôn, danh vọng, Đồ Đằng.

Còn thiếu (cần bảng dữ liệu của server gốc, không có trong client): mã hình cho phần lớn trang bị và thú cưỡi, bảng rơi đồ và cân bằng kỹ năng gốc. Danh mục 4.526 vật phẩm/trang bị và trọn bộ 507 nhiệm vụ đã có (dữ liệu nhà phát hành). Phần tự đặt đều ghi rõ là local.

Trên bản `c4e0fb041d42` còn bốn gói đã giải mã nhưng chưa làm, vì muốn ghi lại từ game gốc thì phải tốn tiền thật: hiệu ứng kết hôn (S899), cửa sổ hạt thông vàng (S1305) và tiệc cưới (C1163 / C1164).

## Cấu trúc repo

Mã nằm ngay ở gốc repo:

| Đường dẫn | Nội dung |
|---|---|
| [`server/`](server/) | Backend Node.js (CommonJS, không cần build): HTTP + WebSocket, gameplay, đăng nhập, lưu trữ, test |
| [`client/`](client/) | Client web gốc và file CDN, phục vụ nguyên trạng (không sửa) |
| [`resolved-data/`](resolved-data/) | Dữ liệu thế giới lấy từ game gốc: bản đồ, địa hình, quái, điểm xuất hiện, nhiệm vụ, cửa hàng, thú cưỡi |
| [`deploy/`](deploy/) | Triển khai production: systemd unit, cấu hình MySQL / Redis / nginx, `setup-stack.sh`; `deploy/k8s/` cho Kubernetes |
| [`docs/`](docs/) | Tài liệu: cài đặt, kiến trúc, giao thức từng chức năng, triển khai |
| `Dockerfile` | Image chạy server trong container (Kubernetes) |
| `run.bat`, `run.ps1`, `run.sh` | Chạy nhanh trên máy cá nhân |

`run.bat` / `run.sh` chỉ dùng để chạy trên máy cá nhân. Chúng **không** chạy `deploy/setup-stack.sh` và không cài MySQL, Redis hay nginx. Có hai cách dựng server cho người khác chơi:

- Một máy Ubuntu với systemd, MySQL, Redis và nginx: [`docs/SETUP.md`](docs/SETUP.md#hệ-thống-production).
- Kubernetes (Rancher), kèm MySQL và Redis trong cluster: [`docs/DEPLOY-K8S.md`](docs/DEPLOY-K8S.md). Image có thể build tự động trên GitHub Actions rồi đẩy lên Docker Hub (`.github/workflows/docker-image.yml`; repo Docker Hub phải để private).

Client, hình ảnh và dữ liệu game là tài sản của nhà phát hành gốc. Nếu mở server cho người khác, hãy giữ kín (không bật `OPEN_LOGIN`, chỉ gửi địa chỉ cho người quen).

## Chạy thủ công (không dùng script)

Cần Node.js 20 trở lên:

```bash
npm ci
OPEN_LOGIN=1 npm start        # http://127.0.0.1:3100/choi/  (vào bằng tên, không cần tài khoản)
npm test                      # khoảng 960 test (node:test)
CLIENT_BUILD=c4e0fb041d42 npm test   # cùng bộ test, cho bản client mới
```

Không có `OPEN_LOGIN=1` thì người chơi đăng ký ở `/dang-ky/` và đăng nhập bằng mật khẩu ở `/`. Khi chạy thủ công như trên, dữ liệu được ghi vào `server/storage/state.json` của repo. Muốn tách riêng thì đặt `STATE_FILE`, giống cách script làm.

## Tài liệu

- [`docs/SETUP.md`](docs/SETUP.md): cài đặt, hệ thống production, tài khoản và đăng nhập, trang admin, các script, lưu ý bảo mật, changelog (tiếng Việt).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): tầng HTTP, giao thức, mã gói tin, gameplay, lưu trữ.
- [`docs/DEPLOY-K8S.md`](docs/DEPLOY-K8S.md): triển khai lên Kubernetes với Rancher, cả MySQL và Redis (tiếng Anh).
- [`docs/BUILD-c4e0fb041d42.md`](docs/BUILD-c4e0fb041d42.md) và [`docs/FEATURE-BACKLOG.md`](docs/FEATURE-BACKLOG.md): khác biệt của bản client mới và nhật ký từng chức năng đã làm (tiếng Anh).
- [`docs/LOGO-REPLACEMENT.md`](docs/LOGO-REPLACEMENT.md): logo "Mặc Long" thay logo nhà phát hành, tắt bằng `BRAND=0` (tiếng Anh).
- [`docs/CAPTURE.md`](docs/CAPTURE.md): ghi gói tin từ game gốc để đối chiếu (tiếng Anh).
- [`server/README.md`](server/README.md): bố cục server và quy tắc dữ liệu quái.
- [`CLAUDE.md`](CLAUDE.md): quy ước khi sửa code (tiếng Anh).

## Ghi chú

- **Repo này công khai.** Repo có chứa khoá tài nguyên của client (`server/config/resources.json`), vì server cần nó lúc đăng nhập. Bản lưu nhân vật trong `server/storage/` không còn được đưa vào git từ 2026-12-04, nhưng các bản cũ vẫn nằm trong lịch sử git. Mật khẩu MySQL/Redis của production chỉ nằm trong `/etc/mongchiton.env` trên server, không có trong git.
- `node_modules/`, `.runtime/`, `.local/`, mọi file trong `server/storage/` và `.claude/worktrees/` không được đưa vào git.
- Đã thử từ máy trắng trên Windows 11 (`run.bat`) và Ubuntu 24.04 chưa cài Node.js (`run.sh`). Trên cả hai: đăng ký → đăng nhập portal → vào game → tạo nhân vật đều chạy và được lưu vào `.local/state.json`.
