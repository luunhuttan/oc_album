# Ốc Photography · Client Gallery (album.ocphotography.vn)

Next.js 14 (App Router) + TypeScript + Tailwind + Google Drive API v3 (Service Account).

## Chạy
```bash
npm install
cp .env.example .env.local   # điền GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, REFRESH_SECRET
npm run dev
```
1. Tạo Service Account, bật Drive API, chia sẻ thư mục gốc từng album (quyền Viewer) cho email Service Account.
2. Khai báo album trong `src/config/albums.ts` (slug → rootFolderId, title...). Truy cập `/<slug>`.
3. Cấu trúc Drive: `cover.jpg` (hoặc `00-cover.jpg`) ở gốc; thư mục con `01_May 1`, `02_May 2`, `03_Video` (có thể lồng thêm 1 cấp).

## Làm mới cache ngay sau khi up ảnh
```bash
curl -X POST "https://album.ocphotography.vn/api/refresh?slug=ti-thu" -H "x-refresh-secret: $REFRESH_SECRET"
```

## Deploy subdomain
Deploy (ví dụ Vercel), thêm domain `album.ocphotography.vn`, tạo bản ghi CNAME `album` trỏ tới nhà cung cấp hosting.
Domain gốc `ocphotography.vn` giữ nguyên cho Adobe Portfolio.
