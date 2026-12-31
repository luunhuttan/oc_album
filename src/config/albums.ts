export type AlbumConfig = {
  rootFolderId: string; // ID thư mục gốc trên Google Drive (đã share cho Service Account)
  title: string;
  subtitle: string;
  category?: string; // vd: "Ngày Cưới", "Tiệc Báo Hỷ", "Pre-wedding"
  date: string; // nên dùng "YYYY-MM-DD" để tự nhóm theo THÁNG MM/YYYY và sắp xếp
  location: string;
  note: string;
  password?: string; // bỏ trống = công khai (ai có link đều xem được)
  hidden?: boolean; // true = ẩn khỏi trang chủ, chỉ ai có link mới vào được
  coverId?: string; // fileId ảnh bìa tự chọn trong album (bỏ trống = tự lấy cover.jpg hoặc ảnh đầu)
};

// slug -> cấu hình mặc định ban đầu (sau khi deploy, thêm/sửa/xoá trực tiếp tại /admin).
export const albums: Record<string, AlbumConfig> = {
  "tram-tuan": {
    rootFolderId: "10dHI6J0sE_rL9jiCKqAgKMfGEpfFZwiN",
    title: "Trâm & Tuấn",
    subtitle: "album ngày cưới của hai bạn",
    category: "Ngày Cưới",
    date: "2026-12-31",
    location: "Sài Gòn",
    note: "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.",
    coverId: "1ucmPDQ6PmbA9lF8MGk433t72fkdtOwrh",
  },
  "khai-anh": {
    rootFolderId: "1CLtQDvNaXfZGo-p4Mb3vXuemyfOrt76g",
    title: "Mai Anh & Văn Khải",
    subtitle: "album ngày cưới của hai bạn",
    category: "Ngày Cưới",
    date: "2026-12-06",
    location: "Sài Gòn",
    note: "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.",
  },
};
