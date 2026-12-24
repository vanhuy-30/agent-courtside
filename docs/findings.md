# M0: Kết quả kiểm chứng

- **Ngày chạy:** 2026-12-24
- **Máy:** một máy macOS. Số đo bộ nhớ chỉ là ví dụ, không phải ngưỡng cho máy khác
- **Công cụ:** Node 22.15.0, git 2.54.0, gh 2.98.0, Claude Code 2.1.355 (bản đi kèm app desktop)
- **Dữ liệu GitHub:** chỉ đọc, từ các repo public lớn. Không tạo issue, PR hay nhãn nào.
- **AO:** chưa cài. Câu 3–6 được trả lời bằng cách đọc mã nguồn bản `v0.16.2`, chưa chạy thử.

Mỗi kết luận ghi rõ một trong hai mức: **đã chạy** (có đầu ra thật) hoặc **đọc mã nguồn** (chưa chạy).

## Tóm tắt

| # | Câu hỏi | Trả lời | Mức |
|---|---|---|---|
| 1a | `closedByPullRequestsReferences` có trả PR mở và PR draft không? | Có, cả hai. Nó cũng trả PR đã merge, nên phải lọc `state` | Đã chạy |
| 1b | Truy vấn 5 repo tốn bao nhiêu điểm? | Khoảng 20 điểm mỗi lượt nếu tách hai bước. Gộp tất cả vào một truy vấn thì không chạy được | Đã chạy |
| 2 | `memory_pressure -Q` có khớp Activity Monitor không? | **Không.** Nó báo 47% khi Activity Monitor chỉ còn 17% chưa dùng | Đã chạy |
| 3 | `ao session ls` có `--json` không? | Có | Đọc mã nguồn |
| 4 | Đặt ba file luật bằng cờ được không? | Được, và các cờ này giữ nguyên phần cấu hình còn lại | Đọc mã nguồn |
| 5 | Phiên do AO mở có nạp plugin và hook của người dùng không? | Có vẻ có: AO không truyền cờ nào để tắt | Đọc mã nguồn |
| 6 | Reviewer của AO có gọi được `courtside task review` không? | **Không** (với reviewer Claude Code). AO chặn mọi lệnh ngoài danh sách của nó | Đọc mã nguồn |

**Chỗ spec cần sửa** (chi tiết ở [mục cuối](#đề-xuất-sửa-spec)): mục 4.2, 4.4, 7, 10.1, 10.5, 11 và phụ lục A.

---

## Câu 1: PR liên kết và giới hạn GitHub

### 1a. PR mở, PR draft

Lệnh (rút gọn, chạy trên `cli/cli` và `vitejs/vite`, với `draft:true` rồi `draft:false`):

```bash
gh api graphql -f q='repo:cli/cli is:pr is:open draft:true linked:issue' -f query='
query($q:String!){ search(type:ISSUE, first:40, query:$q){ nodes{ ... on PullRequest{
  number isDraft baseRefName
  closingIssuesReferences(first:3){ nodes{ number state
    closedByPullRequestsReferences(first:10){ nodes{ number isDraft state } }
    withClosed: closedByPullRequestsReferences(first:10, includeClosedPrs:true){ nodes{ number isDraft state } }
  } } } } } }'
```

Đầu ra thật (trích):

| Issue | Mặc định | Với `includeClosedPrs: true` |
|---|---|---|
| `cli/cli#15423` | `15432 OPEN draft=true` | như trên |
| `cli/cli#15394` | `15427 OPEN draft=false` | như trên |
| `cli/cli#13546` | `13758 OPEN`, `13788 OPEN` | thêm 3 PR `CLOSED` |
| `cli/cli#9789` | `14679 OPEN draft=true` | thêm 5 PR `CLOSED` |
| `vitejs/vite#19695` | `19722 OPEN draft=true`, **`20117 MERGED`** | như trên |

Kết luận:
- PR mở và PR draft đều có mặt. Một issue có thể có nhiều PR mở, đúng như spec dự đoán.
- Mặc định bỏ PR `CLOSED` nhưng **vẫn trả PR `MERGED`**. Code phải lọc `state == OPEN`, nếu không thì issue được mở lại sau khi merge sẽ bị tính sai.

### 1b. Nhánh mặc định

Tìm PR có `closes #…` trong nội dung nhưng không nhắm vào nhánh mặc định:

```
vitejs/vite    PR 23988 CLOSED base=v6                  keyword=Closes #23984   linked=[]
vitejs/vite    PR 23987 CLOSED base=v7                  keyword=Closes #23984   linked=[]
vitejs/vite    PR 23798 MERGED base=feat/bundled-dev-…  keyword=closes #23216   linked=[23216]
vercel/next.js PR 100511 OPEN  base=hl/use-cache-…      keyword=Fixes #100364   linked=[100364]
```

Quy tắc "phải nhắm vào nhánh mặc định" đúng với PR thường, nhưng có **ngoại lệ là PR xếp chồng (stack)**. Cả 5 PR có liên kết dù khác nhánh mặc định mà tôi kiểm tra đều có trường `stack`. PR 23798 khi merge vào nhánh tính năng đã đóng luôn issue 23216 với lý do `COMPLETED`.

Hệ quả: với PR xếp chồng, một task có thể thành Done khi code chưa vào nhánh chính.

### 1c. Điểm giới hạn (5.000 điểm mỗi giờ)

Đo trên 5 repo, tối đa 50 issue mỗi repo:

| Cách truy vấn | Kết quả |
|---|---|
| Một truy vấn, lấy hết: 5 PR mỗi issue, 20 commit mỗi PR, mọi check | Bị từ chối: `requests up to 2,568,000 possible nodes which exceeds the maximum limit of 500,000` |
| Một truy vấn, chỉ commit mới nhất | 50 điểm (tính trước bằng `dryRun`) |
| Một truy vấn, không có check | 13 điểm (`dryRun`); chạy thật một lần thì **lỗi HTTP 502 sau 11 giây** |
| **Mỗi repo một truy vấn, không có check, chạy song song** | 3 điểm mỗi repo, 0,9–6,6 giây |
| **Chi tiết PR: 3 PR, 20 commit mỗi PR, mọi check** | 1 điểm mỗi repo, 0,8–1,2 giây |

Lỗi 502 xảy ra với repo rất lớn; repo cá nhân nhỏ có thể không gặp. Nhưng tách theo repo vẫn tốt hơn: một repo lỗi không kéo theo các repo khác, đúng yêu cầu ở mục 10.3.

**Cách nên dùng:** hai bước. Bước 1 lấy issue, nhãn, lịch sử gắn nhãn và danh sách PR. Bước 2 chỉ lấy commit, check và review của các PR đang mở.

- Mỗi lượt cho 5 repo: 5 × 3 + 5 × 1 = 20 điểm.
- Cập nhật mỗi 60 giây: khoảng 1.200 điểm mỗi giờ, tức 24% giới hạn. Phần còn lại dùng chung với các agent gọi `gh` bằng cùng tài khoản.

### 1d. Điều khác đã xác nhận

- `issues(labels: [...])` lọc theo kiểu **hoặc**: 43 issue nhãn A, 3 issue nhãn B, hỏi cả hai trả 46. Vì vậy một truy vấn lấy được cả bốn nhãn trạng thái `cs:`.
- Commit status và check run nằm chung trong `statusCheckRollup.contexts`, phân biệt bằng `StatusContext` và `CheckRun`. Trường `state` gộp sẵn sẽ tính cả `courtside/review`, nên **phải tự tính CI từ `contexts`** sau khi bỏ `courtside/review`.
- `stateReason` có bốn giá trị: `COMPLETED`, `NOT_PLANNED`, `DUPLICATE`, `REOPENED`. Bảng 4.2 xử lý đúng.
- Commit nằm giữa một lần push thường không có check (`cli/cli` PR 15427: 5 commit, 3 commit trống). Số lỗi thực chất đếm theo lần push có chạy CI.

**Chưa kiểm chứng:** ghi status `courtside/review` lên PR của chính mình. Việc này phải ghi dữ liệu lên GitHub nên để tới M1, trên repo thử.

---

## Câu 2: RAM trống trên macOS

Lấy mẫu mỗi giây bằng các lệnh dưới, cùng lúc với ảnh chụp tab Memory của Activity Monitor:

```bash
memory_pressure -Q
sysctl -n kern.memorystatus_vm_pressure_level   # 1 bình thường, 2 cảnh báo, 4 nguy cấp
vm_stat
sysctl -n vm.swapusage
```

`memory_pressure -Q` in hai dòng, mã thoát 0:

```
The system has <tổng bộ nhớ> (<số trang> pages with a page size of 16384).
System-wide memory free percentage: 36%
```

| | Lúc máy nặng (trước 11:00) | Lúc 11:02:14–11:02:21 |
|---|---|---|
| `memory_pressure -Q` | 36% | 47–48% |
| `kern.memorystatus_vm_pressure_level` | **2 (cảnh báo)** | 1 (bình thường) |
| Swap đang dùng | cao | cao |
| Activity Monitor, Memory Used | không chụp | còn 17% |
| Tính từ `vm_stat` (app + wired + nén) | còn 20% | còn 21–22% |
| `os.freemem()` | 3,4% | không đo |

Kết luận:
- **Không khớp Activity Monitor**, lệch khoảng 30 điểm phần trăm. Con số của `-Q` khớp với (free + active + inactive + speculative) / tổng: 35,5% so với 36%, và 45,5–47,4% so với 47–48%. Nó tính cả bộ nhớ **đang được app dùng** là "trống", chỉ trừ phần wired và phần nén.
- **Ngưỡng 20% dựa trên `-Q` quá lỏng.** Khi macOS đã báo mức cảnh báo và swap đang dùng nhiều, `-Q` vẫn là 36%, nên Courtside sẽ cho build chạy.
- `os.freemem()` quá thấp để dùng, đúng như spec nói.
- `sysctl -n kern.memorystatus_level` trả cùng số với `-Q` (36 và 36 trong một lần đo).

**Giới hạn của phép đo:** một máy, một lần gặp mức cảnh báo. `MemAvailable` trên Linux chưa thử vì không có máy Linux.

---

## Câu 3–6: agent-orchestrator (AO)

Nguồn: mã nguồn `OrchestratorInc/agent-orchestrator` bản `v0.16.2` (2026-12-19), đường dẫn tính từ `backend/internal/`. **Chưa chạy**; cần chạy lại ở M4.

### Câu 3: `ao session ls --json`

Có `--json` (`cli/session.go`), thêm `--project`, `--all`, `--include-terminated`. Không cần tự gọi API, nhưng app AO phải đang chạy.

- **Trường hữu ích:** `id`, `projectId`, `issueId`, `kind`, `harness`, `status`, `displayStatus`, `branch`, `prs`, `activity.state`, `activity.lastActivityAt`, `isTerminated`, `createdAt`, `updatedAt`.
- **Giá trị `status`:** `working`, `pr_open`, `draft`, `ci_failed`, `review_pending`, `changes_requested`, `commented`, `approved`, `mergeable`, `merged`, `needs_input`, `exited`, `idle`, `terminated`, `no_signal`.
- **Nếu phải gọi API:** cổng mặc định là 3001 nhưng đổi được bằng `AO_PORT`; cổng thật ghi trong `~/.ao/running.json`. Không ghi cứng 3001.

### Câu 4: ba file luật

Đặt được bằng cờ:

```bash
ao project set-config <id> \
  --orchestrator-rules-file .courtside/rules/coordinator.md \
  --agent-rules-file .courtside/rules/worker.md \
  --reviewer-rules-file .courtside/rules/reviewer.md
```

- Các cờ này đọc cấu hình hiện tại rồi **chỉ sửa trường được nêu**. `--config-json` thay toàn bộ, đúng như spec cảnh báo.
- Đường dẫn phải nằm trong repo; `.courtside/rules/` hợp lệ.
- `reviewer.md` được đọc từ **nhánh mặc định**, nên chỉ có tác dụng sau khi đã merge. Hai file kia đọc từ thư mục dự án trên máy.
- Giới hạn 16 KB được kiểm tra với luật reviewer.

### Câu 5: plugin và hook của người dùng

AO chạy `claude` với `--session-id`, `--permission-mode`, `--settings`, `--append-system-prompt-file`, `--model`, `--effort`. Không có `--setting-sources` hay cờ nào tắt plugin, và AO dùng `~/.claude` trừ khi có `CLAUDE_CONFIG_DIR`. Hook của AO được thêm vào `.claude/settings.local.json` của worktree và giữ nguyên hook có sẵn.

Vì vậy plugin và hook của người dùng nhiều khả năng được nạp. Đây là **suy luận từ mã nguồn**, phải xác nhận bằng một phiên thật.

### Câu 6: reviewer của AO

- **Nơi ghi kết quả:** hai chỗ. Kết luận (`approved` hoặc `changes_requested`) nằm trong AO, đọc bằng `ao review ls <session> --json`, có `verdict`, `targetSha`, `prUrl`, `status`. Trên GitHub, AO chỉ đăng review loại `COMMENT`, vì GitHub không cho tự duyệt PR của mình.
- **Gọi `courtside task review`: không được** với reviewer Claude Code. AO chỉ cho phép đọc file, `gh pr view/diff/checks`, `git status`, `printf` và hai lệnh nộp kết quả của chính nó (`adapters/agent/claudecode/reviewer_policy.go`). Mọi lệnh khác bị từ chối tự động.

Hệ quả: nếu dùng spec như hiện tại, reviewer của AO không để lại dấu vết nào mà Courtside đọc được. PR do AO review sẽ vẫn hiện là "Chờ review".

---

## Phát hiện khác

- **`claude` không có trong terminal của máy này.** Chỉ có bản đi kèm app desktop. Lệnh `claude plugin validate` ở mục 11 sẽ không chạy được từ M2 nếu chưa cài CLI. CI cũng phải cài gói `@anthropic-ai/claude-code`; chưa thử lệnh này khi chưa đăng nhập.
- **Cấu trúc plugin ở mục 8 hợp lệ.** Tôi dựng một bản mẫu tối thiểu và chạy `validate --strict`: plugin pass, skill hiện tên `courtside:plan`. Marketplace **phải có `description`**, thiếu thì `--strict` báo lỗi; thêm vào thì pass.
- **macOS không có `flock`**, đúng như mục 7.

---

## Đề xuất sửa spec

`docs/SPEC.md` đang giữ nguyên bản gốc. Các sửa đổi dưới đây chờ chủ repo duyệt.

| # | Mục | Hiện tại | Đề xuất | Cần trước mốc |
|---|---|---|---|---|
| 1 | 7, 5 | Chờ khi `-Q` dưới 20% | Chờ khi mức áp lực của macOS **từ 2 trở lên**, *hoặc* `-Q` dưới `min_free_memory_percent`. Giữ 20% làm chốt phụ | M1 |
| 2 | 10.2 | "RAM 38%" | Hiện mức áp lực bằng chữ (Bình thường, Cảnh báo, Nguy cấp) cạnh số phần trăm, vì số này không khớp Activity Monitor | M3 |
| 3 | 4.2 | PR liên kết lấy từ `closedByPullRequestsReferences` | Thêm: chỉ tính PR có `state` là `OPEN` | M1 |
| 4 | 4.2 | PR phải nhắm vào nhánh mặc định | Thêm: PR xếp chồng vẫn liên kết được. Nếu PR không nhắm nhánh mặc định thì hiện cảnh báo | M1 |
| 5 | 4.4 | CI gộp mọi check trừ `courtside/review` | Thêm: tính từ `contexts`, không dùng `statusCheckRollup.state` | M1 |
| 6 | 10.5 | Lấy dữ liệu mỗi 60 giây | Thêm: mỗi repo một truy vấn, hai bước (issue trước, chi tiết PR đang mở sau) | M1 |
| 7 | 10.1 | Khu vực sơn: "CI pass" | "CI pass **hoặc không có CI**", cho khớp định nghĩa Chờ review ở 4.4 | M3 |
| 8 | 8, 11 | Không nhắc `description` và cách có `claude` | Marketplace có `description`; CI cài `@anthropic-ai/claude-code` | M2 |
| 9 | Phụ lục A, 12 (M4) | Reviewer kết thúc bằng `courtside task review` | Khi chạy trong AO, reviewer nộp kết quả theo cách của AO; Courtside đọc `ao review ls --json` rồi tự ghi status `courtside/review` lên đúng commit `targetSha`. Ngoài AO giữ nguyên | M2 (câu chữ), M4 (code) |
| 10 | 12 (M4) | Gọi API ở `127.0.0.1:3001` | Dùng `ao session ls --json`; nếu cần API thì đọc cổng từ `~/.ao/running.json` | M4 |

Không đề xuất nào đổi phạm vi sản phẩm. Đề xuất 1 và 9 quan trọng nhất: không sửa thì chốt RAM có thể vẫn cho build chạy khi máy đã quá tải, và kết quả review từ AO không tới được Courtside.

## Việc còn lại

- Câu 3–6 cần chạy thật với AO. Đề nghị để tới M4 như spec cho phép.
- Ghi commit status lên PR của chính mình: thử ở M1 trên repo thử.
- `MemAvailable` trên Linux: thử trong CI ở M1.
