# Tiến độ v0.1

Phiên sau đọc file này trước rồi làm tiếp, không làm lại từ đầu.

- **Nhánh:** `build/v0.1` (tách từ `m0-verification`, nên có sẵn commit của M0)
- **Mốc đang làm:** M1–M4 đã xong. PR sẵn sàng cho chủ repo review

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

## M2: Skill và cài đặt
Đã xong.

| Bước | Kết quả |
|---|---|
| `claude plugin validate` cho marketplace và plugin, có `--strict` | Pass, không cần đăng nhập, nên vẫn giữ trong CI |
| `marketplace add` + `install` từ thư mục, `CLAUDE_CONFIG_DIR` tạm | Cài được, thấy skill `courtside:plan`, `courtside:standup` |
| Đi theo `plan/SKILL.md` bằng một agent phụ | Dừng lại ở bước xin đồng ý. Đã xem trên GitHub: không có issue nào được tạo |
| `standup` trên repo thử | Đúng dữ liệu thật |

## M3: Giao diện
Đã xong.

- **Playwright** ở 1440 px và 390 px, sáng và tối: nội dung từng trang, axe (WCAG 2.2 AA) trên mọi trang, ngăn chi tiết và hộp thoại, mọi trạng thái ở mục 10.3, chỉ dùng bàn phím, kéo thả, chuyển động, tiếng Anh, nội dung issue độc hại. 16 cầu thủ không đè nhau ở 1440, 1200, 1081, 1080, 900, 721, 720, 390 và 320 px.
- **Ảnh chụp** ở `docs/screenshots/`, đã mở ra xem và so với mockup.
- **Dữ liệu thật của repo thử:** bảng hiện đủ hai task sau 2,4 giây. Trả lời task Blocked thiếu mục thì bị từ chối kèm 3 lý do, chữ đã gõ còn nguyên, GitHub không đổi. Đổi ưu tiên sang P0 được ghi lên GitHub.
- **CI** pass trên Ubuntu và macOS, gồm cả test trình duyệt.

## M4: Điều phối
Đã xong. **Chưa chạy với AO thật**: chỉ thử với `ao` giả viết theo mã nguồn `v0.16.2` (`cli/session.go`, `cli/review.go`).

| Bước | Kết quả |
|---|---|
| `next` trên dữ liệu mẫu | Đúng thứ tự và lý do theo mục 9 |
| `next` trên repo thử | Task Blocked ở "Xử lý trước đã", task Ready mới tạo (issue 5) ở "Nên chạy" |
| `sync` với `ao` giả, ghi lên GitHub thật (repo thử) | Lần 1 ghi `courtside/review=failure` lên đúng commit `b508fb6`. Lần 2: "Không có kết quả review mới", không thêm gì |
| AO tắt, không cài, không chạy, trả lời sai định dạng | Chỉ mất phần thông tin AO |

## Kiểm tra lần cuối
Đã xong.

- **Tự review:** hai agent phụ review độc lập theo `reviewer.md`, một cho lõi, CLI và server, một cho giao diện. Tìm ra 26 vấn đề khác nhau, tất cả đã sửa và hầu hết có test riêng. Đáng kể nhất:
  - UI đứng mãi ở "Đang tải" ngay sau `setup`, vì config mẫu chưa có dự án.
  - `next` bỏ qua `Depends on` viết dạng `project-id#12` hoặc không đọc được, và có thể đề xuất task đụng file khi `Files in scope` là một câu lẫn dấu backtick.
  - PR nháp fail nhiều lần không được nêu ở "Cần bạn".
  - Hai lần kéo thả gần nhau làm thẻ đầu tiên nhảy về chỗ cũ dù đã lưu.
  - Lý do Blocked cũ hiện lại khi task bị chặn lần nữa bằng tay.
  - Chạy `setup` từ bản đã cài làm mất giao diện khi thư mục home là liên kết.
- **Bản clone sạch từ GitHub:** `npm ci`, typecheck, lint, 298 test đơn vị, build (`plugin/dist` không đổi), `claude plugin validate --strict` cho cả hai, 57 test trình duyệt đều pass trên macOS. CI chạy đúng các lệnh này trên Ubuntu và macOS.

## Sau v0.1: giới hạn theo từng máy
Theo yêu cầu của chủ repo: repo không ghi cấu hình của một máy cụ thể.

- `running_tasks`, `heavy_jobs`, `min_free_memory_percent` nhận `auto`, và đó là giá trị trong config mẫu.
- `ai_plan` do người dùng khai. Các mức 1, 3, 5 agent là ước lượng, chưa đo với từng gói thật.
- `doctor` in giới hạn đang dùng. README có thêm phần Courtside đọc gì từ máy.
- Sửa một lỗi có từ v0.1: nếu lần cập nhật đầu tiên xong đúng lúc server đang đọc bộ nhớ, trang đứng ở "Chưa có dữ liệu" tới một phút.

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

Giao diện:

- **Bộ lọc và ngăn chi tiết nằm trong URL**, nên nút Back và tải lại trang hoạt động. Điều hướng là liên kết, không phải tab.
- **Viền focus dùng màu mực.** Màu cam chỉ dành cho "Cần bạn" và giới hạn.
- **Việc nặng** hiện mã dự án theo thư mục đang chạy, vì `courtside run` không biết số task.
- **Mỗi thẻ "Cần bạn" có một nút.** Riêng thẻ bộ nhớ không có, vì việc cần làm nằm ngoài Courtside.
- **Ngăn chi tiết** cho kéo Doing về Backlog, Ready, Blocked; Review chỉ sang được Blocked.
- **Lần tải đầu** chờ mọi repo trả lời rồi mới hiện số liệu, vì số liệu thiếu repo là số liệu sai.
- **Đọc không cần token, ghi thì cần.** Cả hai đều kiểm tra `Host`.
- **Config được đọc lại ở mỗi lượt**, nên sửa file là giao diện đổi theo.
- **Playwright ghim ở 1.66.0**. Ảnh chụp chỉ được tạo lại khi có `UPDATE_SCREENSHOTS=1`, vì điểm ảnh khác nhau giữa các hệ điều hành.

- **`/board?zone=…`** chỉ hiện đúng một khu vực. Từ v0.2 không còn nút nào dẫn tới đó, vì sân 2D đã được thay.
- **Chưa đọc được repo nào** thì không hiện bảng điểm, vì số 0 sẽ bị hiểu là "không có gì chờ bạn".
- **Comment HTML trong issue hiện nguyên chữ** trong ngăn chi tiết, vì agent nhận phiếu giao việc cũng đọc chúng.
- **Chú thích khu vực sơn** là "CI pass/không CI", dài hơn mockup, vì spec tính cả PR không có CI.

Lõi, thêm sau khi review:

- **Dòng `Depends on` không đọc được** giữ task lại với lý do "Không đọc được …", thay vì bị bỏ qua. "Không có", "none" thì tính là không phụ thuộc.
- **`doctor` chạy từ bản đã cài** so với bản plugin mới nhất nằm cạnh bản mà `setup` đã chép. Không tìm thấy thì báo là không so được.
- **Một việc nặng thử lại nhiều lần** chỉ tính là một việc đang chờ bộ nhớ.

AO:

- **Chỉ dùng lượt review mới nhất (`latestRun`).** Khi một commit đang được review lại, kết quả cũ của nó không được ghi.
- **Ghép không chắc thì bỏ qua**, ví dụ hai PR trùng tên nhánh, hay số issue không kèm repo.
- **AO lỗi** thì UI hiện một dòng ở đầu trang, `standup` thì im lặng bỏ qua.

## Chưa kiểm chứng

- **AO thật:** xem M4.
- **Skill chạy trong một phiên Claude Code thật** (`claude -p`): máy này không có CLI đã đăng nhập. Đã thay bằng agent phụ đi theo `plan`. `standup` và `next` chỉ kiểm được các lệnh chúng gọi.
- **Cài từ GitHub bằng hai lệnh ở mục 8:** chỉ làm được sau khi merge vào `main`. Đã thử cài từ thư mục.
- **Hai cửa sổ terminal** chạy `courtside run`: đã thử bằng hai tiến trình nền.
- **Safari và Firefox:** test chỉ chạy trên Chromium.

# v0.2

Theo [spec v0.2](v0.2/SPEC.md). Nhánh `sessions-and-review`, tách từ `main`.

**Đã xây:** theo dõi phiên (`courtside sessions`, trang đầu, "Cần bạn", thông báo, hook `StopFailure`), gói review (`courtside pr`, ngăn chi tiết, danh sách PR chưa gắn task), phiếu duyệt và mở phiên, bộ nối (`courtside sources`), gợi ý model theo kết quả, và giao diện khu phố 3D trên trang đầu (thay sân 2D của v0.1).

**Đã chạy thật:**

- `courtside sessions` trên máy có phiên mở trong app desktop: thấy đủ phiên mà `claude agents --json` trả về, nhận đúng dự án.
- `courtside pr` với PR đang mở của một repo công khai, chỉ đọc.
- Mở phiên từ trang, đủ đường: gõ một câu, sửa chữ, chọn haiku, bị hỏi lại vì vượt giới hạn, chọn vẫn mở. Phiên nền thật mở sau khoảng 2 giây và hiện trong danh sách. Repo không đổi, không có worktree thừa. Phiên thử đã xóa.
- Bộ nối: một script in JSON, qua `courtside sources`, `doctor` và trang.

- Giao diện khu phố với dữ liệu giả, trên Chromium có card đồ họa: merge, nhiều dự án, xoay, phóng, bấm vào người, tạm dừng. Trang vẫn giữ 60 hình mỗi giây khi cảnh đang chạy.
- Trình duyệt vẽ bằng bộ xử lý: cảnh tắt sẵn; bật lên thì tự đứng yên sau vài giây.
- Năm lượt đổi dữ liệu ngẫu nhiên, mỗi lượt 27–48 thay đổi: cuối lượt nào cảnh cũng đúng số người.

**Quyết định đã tự đưa ra:**

- Thêm `three` để vẽ 3D. Nó chỉ nằm trong bản build, tải riêng khoảng 650 KB từ máy của người dùng.
- Danh sách là nguồn chính, cảnh chỉ minh họa. Vì vậy cảnh ẩn với trình đọc màn hình.
- Đổi hơn 4 thứ cùng lúc thì người đứng thẳng vào chỗ mới, không diễn từng cảnh. Riêng merge vẫn được diễn.
- Phiên đang mở ở nơi khác thì không đưa lệnh `--resume`, chỉ đưa tên, để không tạo hai bản cùng ghi một lịch sử.
- PR chưa gắn task có danh sách riêng, không vào "Cần bạn", vì ở repo đông người đó có thể là PR của người khác.
- `tasks --json` không kèm gói review, để agent đọc đỡ tốn token.
- Lệnh thử PR tạo thư mục riêng bằng `git worktree`, để không đổi file dưới tay agent đang chạy.

- Chỉ duyệt được trên trang, không có lệnh CLI, để agent không tự mở phiên cho nhau.
- Phiếu không đọc lại issue lúc duyệt. Chữ người dùng đã đọc là chữ được gửi.
- Task đang có PR mở thì không soạn phiếu mới, vì sửa tiếp là việc của phiên cũ.
- Task cỡ S chỉ cần `Goal`. `task check --file` vẫn đòi đủ bốn mục, vì file chưa có cỡ.
- Kết quả chỉ tính việc có task GitHub và PR. Task được giao hai lần thì tính cho phiên sau.

**Chưa kiểm chứng:**

- **Hook `StopFailure` trong Claude Code thật:** chưa cài plugin và chưa có phiên nào hết lượt. Mới thử bằng dữ liệu theo tài liệu.
- **`waitingFor` của phiên nền thật:** phiên thử chỉ chạy tới xong, chưa có phiên nào dừng để hỏi.
- **Mở phiên cho một task GitHub thật** (chuyển sang Doing, code, mở PR): mới thử với GitHub giả.
- **Bộ nối với một công cụ thật.**
- **Gợi ý theo kết quả cũ:** cần ít nhất 5 việc xong mới có số liệu thật.
- **Mở đúng phiên trong app bằng một nút:** chưa làm, xem mục 3.3 của spec.
- **Thông báo thật của hệ điều hành:** test dùng bản giả.
- **Khu phố 3D trên điện thoại thật và trên máy yếu thật.** Mới thử bằng cửa sổ hẹp và bằng trình duyệt không có card đồ họa.
- **Khu phố 3D với phiên thật trong nhiều giờ.**
- **Safari và Firefox.**
