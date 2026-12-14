# MathTutor — Hệ sinh thái Ôn thi Toán THPT Quốc Gia

**Trang web chính thức:** https://mathtutor-thptnd.vercel.app/

**MathTutor** là nền tảng học tập và luyện thi Toán THPT (Lớp 9 – Lớp 12, trọng tâm cấu trúc đề thi tốt nghiệp THPT 2025) chạy đa nền tảng trên **Web, PWA, Android (`.apk`) và iOS (`.ipa` / Hồ sơ App Web + DNS `.mobileconfig`)**. Dự án kết hợp học lại từ mất gốc, phòng thi bấm giờ có giám sát, phân tích ma trận & chấm tự luận bằng AI, phòng học nhóm trực tuyến, nghe nhạc ôn thi đa nguồn, tùy biến giao diện cá nhân và thế giới voxel 3D ngay trên trình duyệt.

---

## Công nghệ sử dụng

- **Frontend Web**: HTML5, CSS3, JavaScript thuần, [KaTeX](https://katex.org/) (hiển thị công thức Toán), [sql.js](https://sql.js.org/) (SQLite WASM), [Three.js](https://threejs.org/) (mô hình hình học 3D & MathTutor World), [MediaPipe](https://developers.google.com/mediapipe) (nhận diện tư thế cục bộ trong trình duyệt).
- **Backend & Cloud**: Vercel Serverless Functions (`api/ai.js`, `api/music.js`, `api/app-download.js`, `api/cloud-delete.js`), Google Gemini API, Upstash Redis (hạn mức & mã truy cập AI), Firebase (Authentication, Firestore, Storage), Cloudinary (lưu ảnh đại diện, ảnh nền GIF/tĩnh, ảnh bài làm).
- **Di động (Android & iOS)**: React Native + Expo SDK 58 (`mobile/`), EAS Build (`.apk` / `.aab` / `.ipa`), PakePlus (`pakeplus/`), Apple Configuration Profile (`.mobileconfig` Web Clip + DoH DNS) và PWA (`manifest.webmanifest`, `sw.js`).

---

## Tổng quan các phân hệ tính năng

### 1. Học từ mất gốc & Công cụ học Toán
- **Học theo chương (`#/learn`, `#/lesson/:code`)**: Chia bài giảng Lớp 9–12 từng bước từ cơ bản, ví dụ minh họa KaTeX và bài kiểm tra nhanh sau mỗi phần.
- **Luyện tập theo dạng (`#/practice`, `#/practice/:code`)**: Sinh câu hỏi tham số hóa liên tục, tự kiểm chứng đáp án số, vẽ hình Oxy/Oxyz và tự lập bảng mẫu số liệu ghép nhóm.
- **Kho 55 công thức (`#/formulas`)**, **Đánh giá & lộ trình (`#/assess`, `#/plan`)**, **Vẽ đồ thị & mô phỏng Casio (`#/graph`, `#/casio`, `#/casio-sim`)**.

### 2. Phòng thi chuẩn THPT 2025 & Đề Trường THPT Nguyễn Du
- **Đề thi chuẩn 3 phần (`#/exams`, `#/exams/new`, `#/attempt/:id`, `#/result/:id`)**: 12 câu Trắc nghiệm, 4 câu Đúng/Sai (chấm lũy tiến `0,1 / 0,25 / 0,5 / 1,0` theo quy chế Bộ GD&ĐT), 6 câu Trả lời ngắn trong 90 phút; hỗ trợ tạo đề tùy chỉnh theo chuyên đề và 4 mức nhận thức.
- **Ôn thi Trường THPT Nguyễn Du (`#/exams/nguyen-du`)**: Tích hợp 210 câu đề cương gốc và đề chuẩn cấu trúc Toán 12 THPT Nguyễn Du.
- **Chế độ Thi nghiêm túc & Giám sát (`#/cheat`, `#/admin`)**: Ghi nhận sự kiện chuyển tab/thoát toàn màn hình theo chuỗi băm, tùy chọn camera nhận diện tư thế bằng MediaPipe chạy hoàn toàn cục bộ trên máy học sinh, hỗ trợ giáo viên kiểm tra video và xuất báo cáo CSV.

### 3. Tải đề cá nhân, Ma trận EduSkills-VN & Chấm tự luận bằng AI
- **Kho tài liệu cá nhân (`#/materials`)**: Nạp tệp `.docx` (tự động chuyển chuẩn PDF trước khi phân tích), `.pdf`, `.txt`, `.json`, ảnh đề thi hoặc dán văn bản LaTeX; tự tách câu hỏi, bảng đáp án và kiểm tra lỗi cú pháp KaTeX trước khi lưu (tự chia `chunks` khi vượt giới hạn 1 MB của Firestore).
- **Gia sư AI & Ma trận đề (`#/tutor`, `/api/ai`)**: Kết nối Google Gemini kèm khung sư phạm **EduSkills-VN** để hướng dẫn giải từng bước, tạo đề đẳng cấu từ ma trận và **chấm điểm bài tự luận qua ảnh chụp từng câu** ngay sau khi nộp bài.
- **Chia sẻ đề Công khai / Riêng tư (`#/shared-exam/:id`)**: Chia sẻ link phòng giải đề chung kèm bảng xếp hạng điểm cao và thời gian làm bài.

### 4. Khắc phục 10x, Lộ trình 6 bậc, Phần thưởng & Thế giới 3D
- **Vòng lặp khắc phục 10x (`#/remedial`)**: Mỗi câu sai tạo ra Điểm yếu; học sinh giải đúng 10 câu cùng dạng để xóa lỗi và kéo Tỷ lệ hoàn hảo về 100%.
- **Lộ trình 6 bậc (`#/roadmap`), Bảng xếp hạng (`#/leaderboards`, `#/arena`) & Cửa hàng thưởng (`#/rewards`)**: Gắn kết quả học tập thực chất với quyền mở khóa vật phẩm hiển thị và đặc quyền trong không gian 3D.
- **MathTutor World 3D (`#/world`, `world.html`)**: Thế giới voxel Three.js 4 chương gắn chương trình Toán 9–12, hỗ trợ đầy đủ chuột/bàn phím trên PC và bộ điều khiển cảm ứng chuẩn Bedrock PE trên điện thoại, đồng bộ bản đồ lên Firestore.

### 5. Cá nhân hóa giao diện, Ảnh nền hồ sơ & Cộng đồng
- **Tùy chỉnh giao diện toàn diện (`MTUserPalette`)**: Chỉnh màu nền, thẻ, chữ, nút bấm, viền, lưới vở, tự động cân bằng tương phản WCAG AA cho cả chế độ Sáng/Tối, hỗ trợ chia sẻ mã giao diện và cấu hình mặc định phổ biến nhất theo quản trị viên.
- **Ảnh nền cá nhân công khai**: Tải ảnh tĩnh hoặc `.gif` động làm nền trang cá nhân (ngay cạnh nút đổi avatar), tùy chỉnh độ mờ/làm mờ và 6 hiệu ứng chuyển động nền; bạn bè khi ghé `#/u/:uid` sẽ thấy nền trang cá nhân của chủ tài khoản.
- **Phòng học nhóm trực tuyến (`#/study-rooms`)**, **Diễn đàn (`#/forum`)** và **Trò chuyện thời gian thực (`#/chat`)**: Hỗ trợ mã phòng riêng tư, kết nối WebRTC, chia sẻ màn hình và bảng trắng trực tiếp.

### 6. Nghe nhạc ôn thi đa nguồn & Kho nhạc Offline
- Tích hợp **Spotify**, **Zing MP3** và **NhacCuaTui** qua cổng `/api/music` (`lib/music-core.mjs`): tìm bài hát, tìm/nạp playlist theo tên hoặc link chia sẻ.
- **Playlist cá nhân & Nghe ngoại tuyến (`js/mt-music-offline.js`)**: Tự tạo playlist, tải tệp âm thanh từ máy hoặc tải nhạc trực tuyến lưu trong IndexedDB (tách biệt theo từng tài khoản) để nghe khi không có mạng.
- **Tự động khóa nhạc** khi học sinh đang bật chế độ **Thi nghiêm túc**.

### 7. Đa nền tảng di động (Android `.apk` · iOS `.mobileconfig` / `.ipa`) & Tự động cập nhật
- **Trung tâm tải App (`#/download` / nút Tải App)**:
  - **Android**: Tải trực tiếp file `.apk` (`/downloads/mathtutor-android.apk`) hoặc cài nhanh PWA 1 chạm.
  - **iOS**: Tải Hồ sơ cấu hình Apple **`.mobileconfig`** cài biểu tượng MathTutor toàn màn hình ngoài Màn hình chính **kèm tùy chọn DNS mã hóa DoH** (`Cloudflare 1.1.1.1`, `Google 8.8.8.8`, `AdGuard DNS` hoặc DoH tùy chỉnh) không cần App Store; hỗ trợ cả manifest OTA `.ipa` (`/downloads/manifest.plist`) và công cụ sinh bản ghi DNS tên miền riêng (`A`/`CNAME`).
- **Tự động cập nhật khi `git commit` + `git push` (Zero-Reinstall Auto-Update)**:
  - Mỗi lần push lên GitHub, Vercel tự deploy và cập nhật mã `VERCEL_GIT_COMMIT_SHA` tại `/app-download?action=version`.
  - Service Worker (`sw.js`) chạy **Network-First** cho `index.html`, `js/*`, `css/*`; `MTMobileShell` cùng `AppState` trong `mobile/App.js` tự động phát hiện commit mới và làm mới ứng dụng trên điện thoại người dùng (tự trì hoãn an toàn nếu học sinh đang làm bài thi `#/attempt/...`).

---

## Cấu trúc thư mục chính

```text
├── index.html, 404.html, world.html   # Điểm vào web app (index.html & 404.html đồng bộ tuyệt đối)
├── config.js, cloud-config.js         # Cấu hình công khai, endpoint tải app & Firebase
├── manifest.webmanifest, sw.js        # Cấu hình PWA & Service Worker Network-First
├── vercel.json                        # Rewrites, serverless functions & headers MIME/Cache
├── api/                               # Vercel Serverless Functions (ai, music, app-download, cloud-delete)
├── lib/                               # Lõi backend (ai-core, music-core, mobile-download-core, redis-kv, server-secrets)
├── js/                                # Module giao diện (v-*.js) & lõi nghiệp vụ (mt-*.js)
├── css/                               # Giao diện hệ thống, mobile, palette, music, app-download
├── mobile/                            # Ứng dụng React Native + Expo SDK 58 (App.js, app.json, eas.json)
├── downloads/                         # Hồ sơ iOS .mobileconfig (Web Clip & DNS) và vị trí đặt file .apk cục bộ
├── pakeplus/                          # Cấu hình đóng gói PakePlus (icon, inject.js, pakeplus.config.json)
├── scripts/                           # Dev server, build web/mobile, sinh hồ sơ iOS, cài gói mobile sang ổ D:
├── tests/                             # Bộ kiểm thử tự động (node --test, eco-core, cloud-core, mobile, music)
├── .github/workflows/                 # Workflow GitHub Actions hỗ trợ OTA & build EAS Cloud
└── firestore.rules, storage.rules     # Quy tắc bảo mật Firebase
```

---

## Chạy cục bộ, Build & Kiểm thử

Yêu cầu **Node.js >= 20**.

### 1. Chạy máy chủ phát triển cục bộ (đầy đủ `/ai`, `/music`, `/app-download`, `/cloud-delete`)
```bash
npm run dev
```
Mở trình duyệt tại `http://127.0.0.1:3000`.

### 2. Build & Công cụ Mobile (Android / iOS)
```bash
# Build gói Three.js & bản web
npm run build

# Build bản tĩnh tối ưu cho PakePlus / WebView vào dist/
npm run build:mobile

# Cài đặt gói React Native + Expo (tự liên kết sang ổ D: khi ổ C: ít dung lượng)
npm run mobile:install

# Chạy thử app mobile qua Expo Go
npm run mobile:start

# Tạo sẵn bộ 5 file hồ sơ iOS (.mobileconfig Web Clip & DNS) vào downloads/
npm run mobile:ios-profile -- https://mathtutor-thptnd.vercel.app cloudflare
```

### 3. Chạy toàn bộ bộ kiểm thử tự động
```bash
node --test
npm run test:eco
node tests/cloud-core.js
```

---

## Tài liệu hướng dẫn chi tiết

| Tài liệu | Nội dung |
|---|---|
| [DEPLOY.md](DEPLOY.md) | Triển khai Vercel, biến môi trường AI (`GEMINI_API_KEY`, Redis, `ADMIN_TOKEN`) |
| [README-CLOUD.md](README-CLOUD.md) | Cấu hình Firebase Auth, Firestore Rules, Cloudinary |
| [README-ECO.md](README-ECO.md) | Hệ thống tiến trình học tập, điểm thưởng và MathTutor World 3D |
| [HUONG-DAN-XUAT-APK-IPA-AUTO-UPDATE.md](HUONG-DAN-XUAT-APK-IPA-AUTO-UPDATE.md) | Xuất file `.apk` / `.ipa` trên Expo EAS & cơ chế tự động cập nhật khi commit |
| [IOS-DNS-AND-APK-DEPLOY.md](IOS-DNS-AND-APK-DEPLOY.md) | Xuất bản `.apk`, cài hồ sơ DNS/Web Clip `.mobileconfig` & cấu hình DNS tên miền iOS |
| [EXPO-MOBILE.md](EXPO-MOBILE.md) | Chi tiết dự án React Native + Expo trong thư mục `mobile/` |
| [PAKEPLUS-MOBILE.md](PAKEPLUS-MOBILE.md) | Hướng dẫn đóng gói ứng dụng bằng PakePlus |
