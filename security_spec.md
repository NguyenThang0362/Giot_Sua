# Đặc Tả Bảo Mật Firestore — Giọt Sữa

## 1. Bất biến dữ liệu (Data Invariants)
- **Không liệt kê gia đình**: Không thiết bị nào được phép `list` collection `/families` để ngăn dò quét mã gia đình.
- **Không lưu thông tin cá nhân nhạy cảm (PII)**: Không lưu email, số điện thoại, địa chỉ, tên khai sinh đầy đủ.
- **Mã Gia Đình là khóa truy cập duy nhất** (theo lựa chọn của người dùng không dùng đăng nhập tài khoản): bắt buộc khớp `^[A-Z0-9_-]{8,32}$`.
- **Toàn vẹn schema & giới hạn giá trị**: Mọi thao tác tạo/sửa phải đi qua helper `isValidFamily`, `isValidCareLog`, `isValidStashBag` với `hasAll`, `hasOnly`, giới hạn kích thước chuỗi, khoảng số hợp lệ (`amountMl <= 2000`, `volumeMl <= 1000`, `durationMin <= 240`), không cho phép trường lạ (shadow fields).
- **Toàn vẹn thời gian & bất biến**: `createdAt` và `updatedAt` phải bằng `request.time`. `familyId` và `createdAt` không được thay đổi khi cập nhật.
- **Đồng bộ cha–con**: Tạo/đọc/ghi subcollection `logs` và `stash` bắt buộc `exists(/families/{familyId})`.

## 2. Các tình huống tấn công phải bị từ chối
1. `list /families` — Chặn tuyệt đối (`allow list: if false`).
2. Tạo gia đình với mã ngắn `"1234"` hoặc chứa ký tự đặc biệt — Từ chối bởi `isValidFamilyId`.
3. Chèn trường lạ `{ isAdmin: true }` khi tạo hoặc sửa bất kỳ tài liệu nào — Từ chối bởi `hasOnly` và `affectedKeys().hasOnly`.
4. Ghi đè `createdAt` hoặc `familyId` khi cập nhật — Từ chối bởi kiểm tra bất biến.
5. Giả mạo `createdAt`/`updatedAt` bằng giờ client — Từ chối bởi `== request.time`.
6. Ghi `amountMl: 999999` hoặc `amountMl: -50` — Từ chối bởi giới hạn khoảng số.
7. Ghi `note` hoặc `babyName` dài 50KB — Từ chối bởi `.size() <= MAX`.
8. Ghi `type: "malicious"` hoặc `storage: "desk"` — Từ chối bởi allowlist enum.
9. Mảng `caregivers` > 8 phần tử — Từ chối bởi `data.caregivers.size() <= 8`.
10. Ghi `logs`/`stash` vào `familyId` không tồn tại — Từ chối bởi `exists(...)`.
11. Sửa `happenedAt` thành chuỗi hoặc số âm — Từ chối bởi kiểm tra kiểu `int` và `> 0`.
12. `monthlyOverrides` > 36 tháng — Từ chối bởi `data.monthlyOverrides.size() <= 36`.
