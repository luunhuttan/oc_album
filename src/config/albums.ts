export type AlbumConfig = {
  rootFolderId: string; // ID thư mục gốc trên Google Drive (đã share cho Service Account)
  title: string;
  subtitle: string;
  date: string;
  location: string;
  note: string;
  password?: string; // bỏ trống = công khai (ai có link đều xem được)
};

// slug -> cấu hình. Truy cập: https://album.ocphotography.vn/<slug>
export const albums: Record<string, AlbumConfig> = {
  "khai-anh": {
    rootFolderId: "1CLtQDvNaXfZGo-p4Mb3vXuemyfOrt76g",
    title: "Mai Anh - Van Khai",
    subtitle: "album ngày cưới của hai bạn",
    date: "2026",
    location: "Sài Gòn",
    note: "Album lưu trữ trên Drive — tải sớm để giữ bản gốc đầy đủ.",
    // password: "123456",
  },
};
