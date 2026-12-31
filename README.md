# Ốc Photography · Client Gallery (album.ocphotography.vn)

Next.js 14 (App Router) + TypeScript + Tailwind + Google Drive API v3 (Service Account).

## Chạy local
```bash
npm install
cp .env.example .env.local   # điền GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, REFRESH_SECRET, ADMIN_PASSWORD
npm run dev
```
1. Tạo Google Service Account, bật Google Drive API, chia sẻ thư mục mẹ chứa album (quyền Viewer) cho email Service Account.
2. Trang khách: `/` (tìm album theo tên/ngày/địa điểm) và `/<slug>` (xem ảnh, chọn chỉnh & ghi chú từng ảnh).
3. Trang quản trị: `/admin` (hoặc `/albums`) để thêm/sửa/ẩn/xoá album bằng link Drive, chọn ảnh bìa và làm mới cache.
4. Cấu trúc thư mục Drive: `cover.jpg` (hoặc chọn trực tiếp trong `/admin`); thư mục con `01_May 1`, `02_May 2`, `03_Video` (lồng tối đa 2 cấp hiển thị).

## Làm mới cache ngay sau khi up ảnh
Bấm nút **↻** trên thẻ album trong `/admin`, hoặc gọi API:
```bash
curl -X POST "https://album.ocphotography.vn/api/refresh?slug=tram-tuan" -H "x-refresh-secret: $REFRESH_SECRET"
```

## Deploy Vercel & subdomain
1. Import repo lên Vercel, tạo **Upstash Redis (Free)** trong tab **Storage** để lưu danh sách album cho `/admin`.
2. Điền biến môi trường: `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `ADMIN_PASSWORD`, `REFRESH_SECRET`.
3. Thêm domain `album.ocphotography.vn` trong Vercel Domains và tạo bản ghi `CNAME` tên `album` trỏ về Vercel. Domain gốc `ocphotography.vn` giữ nguyên cho Adobe Portfolio.
