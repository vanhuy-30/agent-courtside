# Tiến độ v0.1

Phiên sau đọc file này trước rồi làm tiếp, không làm lại từ đầu.

- **Nhánh:** `build/v0.1` (tách từ `m0-verification`, nên có sẵn commit của M0)
- **Mốc đang làm:** M2

## M0: Kiểm chứng
Đã xong, xem `docs/findings.md`.

## M1: Lõi và CLI
Đã xong.

**Phương án ghi kết quả review (mục 0):** dùng **commit status**. Ở repo thử, đặt status `courtside/review` = success lên PR do chính tài khoản đang đăng nhập mở: GitHub nhận, và status hiện trong `statusCheckRollup` của PR.

**Chạy thật ở repo thử** (`COURTSIDE_HOME` tạm, bản đóng gói `plugin/dist/courtside.mjs`):

| Bước | Kết quả |
|---|---|
| `setup`, `doctor`, `init sandbox --yes` | Tạo config, 10 nhãn, mẫu issue, 3 file luật. Chạy `init` lần hai: "Không có gì để làm" |
| `task create` → `move ready` → `move doing` → mở PR #4 | `tasks` báo Review |
| Đặt status fail bằng `gh api` | `CI fail · 1 lỗi` |
| Thêm commit có status pass | `CI pass`, `fouledOut: false` dù `fouls_before_stop: 1` |
| `task review sandbox#2 pass` | `Review đạt`, vị trí `rim` |
| Merge PR #4 | `tasks` báo Done, không cảnh báo |
| Task thiếu mục → `move ready` | Mã 3, nêu đủ 3 mục thiếu |
| Hai lệnh `run` chạy đồng thời (tiến trình nền, không phải hai cửa sổ terminal) | Lệnh sau bắt đầu khi lệnh trước kết thúc; mã thoát 7 được giữ nguyên |
| `run` không có `--ignore-memory` | Chạy được sau khi bộ nhớ đủ hai lần đo liên tiếp |

**Lệnh kiểm tra:** `npm run typecheck`, `npm run lint`, `npm test` (207 test, khoảng 13 giây), `npm run build` đều pass trên macOS. Kết quả Linux: xem CI của PR.

## Quyết định đã tự đưa ra

- **Khóa việc nặng** là hàng đợi có đánh số, mỗi tiến trình một file. Không có bước "cướp khóa", nên hai người chờ cùng dọn một người giữ đã chết cũng không thể cùng chạy.
- **PID bị dùng lại** được nhận ra bằng giờ khởi động của tiến trình.
- **`courtside run` lồng nhau** chạy thẳng, không tự chờ chính mình.
- **`task move doing`** chạy lần lượt trên cùng máy, để nhiều agent bắt đầu cùng lúc không vượt giới hạn. Từ chối khi có repo không đọc được, vì không đếm được số task đang chạy.
- **Kết quả review** chỉ tính cho đúng commit mới nhất, và chỉ tính review của OWNER, MEMBER, COLLABORATOR. Lý do Blocked cũng chỉ đọc từ những người này.
- **"Chưa vào nhánh chính"** xét theo nhánh đích của PR đã đóng issue, đúng câu chữ trong spec.
- **Check bị hủy hoặc có kết quả lạ** tính là chưa xong, không tính là lỗi.
- **Config kiểm tra chặt:** trường lạ, thiếu hay trùng đều là lỗi kèm số dòng. Chỉ `ao` được bỏ trống.
- **`setup`** ghi sẵn đường dẫn `node` vào lệnh `courtside`, vì agent mở từ app có thể không có `node` trong `PATH`.
- **`init`** khi không chạy trong terminal thì cần `--yes`.
- **TypeScript 6** thay vì 7, vì `typescript-eslint` chưa hỗ trợ 7.

## Chưa kiểm chứng
