# Agent Courtside: spec chức năng v0.2

Mục 1–7 nói về chức năng, mục 8 về giao diện của trang đầu.
Chỗ nào bản này không nhắc thì vẫn theo [spec v0.1](../SPEC.md).

## 1. Vì sao phải đổi

v0.1 chỉ thấy task có trên GitHub. Người dùng thật thì mở nhiều phiên chat ở nhiều dự án, phần lớn không gắn với task nào. Nên v0.1 không trả lời được câu hỏi quan trọng nhất: **phiên nào đang chờ tôi?**

| Chỗ chưa ổn | v0.2 sửa thành | Mục |
|---|---|---|
| Không thấy phiên người dùng tự mở | Thấy mọi phiên trên máy, có task hay không | 3 |
| Coi như mỗi dự án chỉ chạy một việc | Nhiều phiên mỗi dự án, cảnh báo khi giẫm chân nhau | 3.4 |
| Chuỗi bốn vai tốn token, vai nào cũng đọc lại từ đầu | Một phiên làm từ đầu tới cuối; phiên review riêng chỉ khi rủi ro | 4.3, 5.3 |
| Review chỉ có chữ "Đạt" | Gói review cho mỗi PR | 4 |
| Việc nhỏ cũng phải viết đủ bốn mục | Việc nhỏ chỉ cần một câu, phiếu tự điền phần còn lại | 5.2 |
| Không xử lý: chờ cấp quyền, hết lượt AI, phiên chết | Đưa vào "Cần bạn", kèm cách mở lại | 3.3 |
| Không báo cho người dùng | Thông báo khi có phiên bắt đầu chờ | 3.5 |

## 2. Nguyên tắc

1. **Courtside không làm lại thứ Claude Code đã có** (danh sách phiên, worktree, phiên chạy nền). Nó nối phiên với task và dự án, chuẩn bị phiếu, chuẩn bị review, giữ giới hạn chung.
2. **Người duyệt rồi mới chạy.** Không phiên nào tự mở. Không PR nào tự merge.
3. **Theo dõi không tốn token** và không đọc nội dung chat.
4. **Đọc ít nhất có thể từ máy.** Mục 7 liệt kê đủ, và tắt được.
5. **Không gắn với một công cụ quản lý dự án nào.** Mỗi người tự nối công cụ của mình.
6. **Biết tới đâu nói tới đó.** Điều Courtside chỉ đoán thì ghi là đoán.

## 3. Phiên (bước 1)

### 3.1 Nguồn

`claude agents --json`, có trong tài liệu của Claude Code, chạy khoảng 0,1 giây, không gọi AI. Tìm lệnh theo thứ tự:

1. `sessions.command` trong config;
2. `claude` trong `PATH`;
3. bản đi kèm app Claude trên macOS, lấy phiên bản mới nhất. Chỗ này không có trong tài liệu nên chỉ là đường dự phòng.

Không tìm thấy thì báo một dòng, mọi thứ khác vẫn chạy.

**Đã kiểm trên máy thật:** lệnh trả về cả phiên mở trong app desktop, và chạy được khi CLI chưa đăng nhập. **Chưa chắc:** tài liệu không cam kết phiên trong app hay trong editor luôn có mặt.

### 3.2 Hiển thị

Mỗi phiên có: tên, dự án, trạng thái, mở từ lúc nào, nhánh git, task (nếu nối được).

| Trạng thái | Khi |
|---|---|
| Chờ bạn | `status: waiting`, hoặc phiên nền `state: blocked` |
| Đang làm | `status: busy`, hoặc `state: working` |
| Rảnh | Còn lại |

- **Dự án:** theo thư mục của phiên, kể cả thư mục con và worktree. Phiên ngoài danh sách dự án vẫn hiện, dùng tên thư mục.
- **Task:** nhánh của phiên trùng nhánh PR, hoặc tên phiên có `#12`. Không chắc thì không nối.

### 3.3 Khi có chuyện

Các việc này vào đầu "Cần bạn":

| Chuyện | Nhận ra bằng | Việc để làm |
|---|---|---|
| Phiên chờ: cấp quyền, trả lời, hộp thoại | `waitingFor` | Tìm phiên theo tên. Phiên nền: chép `claude attach <id>` |
| Dừng vì lỗi: hết lượt AI, cần đăng nhập, máy chủ lỗi | Hook `StopFailure` của plugin | Như trên |
| Phiên nền hỏng | `state: failed` | Chép lệnh `attach` |
| Phiên mất khi đang làm | Lần trước còn `busy`/`waiting`, rồi vắng hai lần liền, quá 30 giây | Chép `claude --resume <id>` |

- `claude agents` không nói phiên dừng vì hết lượt. Muốn biết phải có hook, tức là **phải cài plugin**. Hook chỉ ghi mã phiên, loại lỗi và giờ.
- Phiên rảnh rồi đóng là bình thường, không báo. Máy ngủ hoặc ngắt quãng hơn hai phút thì cũng không kết luận gì.
- Chỉ nhận ra phiên mất khi `courtside ui` đang chạy, có mở trang hay không.
- Chỉ đưa lệnh `--resume` cho phiên đã mất. Phiên còn sống mà resume ở nơi khác thì thành hai bản cùng ghi.
- **Chưa làm: bấm một nút là mở đúng phiên trong app.** Link đó chưa có trong tài liệu. CLI có `claude --desktop --resume <id>`, cần đăng nhập và cần thử trước.

### 3.4 Giẫm chân nhau

| Cảnh báo | Khi |
|---|---|
| Cùng thư mục | Từ hai phiên trở lên đang làm hoặc đang chờ trong cùng một working tree |
| Cùng file | Hai working tree của một dự án có file đã sửa trùng nhau, tính cả commit chưa vào nhánh chính |

Courtside hỏi `git` tên file, chỉ ở dự án trong config, chỉ khi dự án có từ hai phiên. Không đọc nội dung file, không khóa index của agent.

### 3.5 Thông báo

- Người dùng tự bật bằng một nút, qua thông báo của trình duyệt.
- Báo một lần khi phiên **bắt đầu** chờ, dừng vì lỗi hoặc mất. Đang nhìn trang thì không báo.
- Cần để tab Courtside mở. Tab ẩn có thể báo trễ tới một phút, vì trình duyệt làm chậm tab ẩn.
- Tab ẩn chỉ hỏi về phiên trên máy, không gọi GitHub.

## 4. Gói review (bước 2)

Agent làm nhanh hơn người đọc, nên chỗ nghẽn là review. Gói review giúp trả lời: **PR này cần đọc kỹ tới đâu, và đọc chỗ nào trước?**

### 4.1 Cho PR nào

- PR của task: trong ngăn chi tiết của task.
- PR đang mở **không gắn task**: một danh sách riêng, vì người dùng chưa chuyển hết việc sang task.

### 4.2 Gồm gì

| Phần | Lấy từ |
|---|---|
| Cỡ: số file, số dòng thêm và xóa | GitHub |
| Nên đọc trước: file nhạy cảm, theo nhóm | Đường dẫn file |
| File ngoài phạm vi | So với `Files in scope` |
| Test: có file test nào đổi không, có xóa test không | Đường dẫn file |
| Bằng chứng: từng lệnh ở `Verify with` có được nhắc trong PR không | Mô tả PR |
| Cách tự thử: các ý ở `Done when`, lệnh lấy PR ra thư mục riêng | Task |
| Tóm tắt của người làm | Mô tả PR, hiện dưới dạng chữ |

Nhóm nhạy cảm: đăng nhập và quyền; tiền; dữ liệu và migration; bí mật; quyền của app; build và CI; thư viện.

Đây là gợi ý theo tên file, không phải kết luận. "PR có nhắc lệnh" không có nghĩa là lệnh đã chạy đúng, nên giao diện nói đúng như vậy.

### 4.3 Có cần phiên review riêng không

Mặc định người dùng tự xem. Đề nghị mở **một phiên review độc lập** khi có ít nhất một điều: chạm nhóm nhạy cảm (trừ riêng thư viện), có file ngoài phạm vi, xóa test, hoặc hơn 400 dòng (không tính file sinh tự động). Có nút chép phiếu review để dán vào phiên mới. Phiếu không chứa mô tả PR, vì đó là lời của bên làm.

## 5. Phiếu duyệt và mở phiên (bước 3)

### 5.1 Luồng

Có việc → Courtside soạn phiếu → **người dùng sửa và duyệt** → mở một phiên nền của Claude Code.

| Việc đến từ | Bấm ở đâu |
|---|---|
| Task GitHub (Backlog đủ điều kiện, Ready, Doing) | Ngăn chi tiết của task |
| Task từ bộ nối (mục 6) | Danh sách "Task từ công cụ khác" |
| Một câu tự gõ | Nút "Giao việc" |
| PR cần phiên review riêng | Gói review |

Phiếu gồm: dự án, loại việc, cỡ, phạm vi test, model, effort, lý do của lựa chọn, những gì phiếu tự điền, điều gì đang vướng, và **toàn văn chữ sẽ gửi cho agent**. Sửa được model, effort và toàn văn.

- **Chỉ duyệt được trên trang Courtside.** CLI không có lệnh mở phiên, để agent không tự mở phiên cho nhau.
- Phiếu lấy nội dung lúc mở phiếu và giữ nguyên. Có người sửa issue sau đó thì phiên vẫn nhận đúng chữ người dùng đã đọc.
- Issue do người ngoài dự án tạo thì không mở được phiên, vì nội dung đó có thể là lệnh lừa agent.
- Phiên chạy với quyền mà người dùng đã đặt trong Claude Code. Courtside không bao giờ nới quyền.

### 5.2 Việc nhỏ đi đường ngắn

Cỡ S chỉ cần mục `Goal`, hoặc một đoạn mô tả không có mục nào. Phần còn thiếu do phiếu đề xuất và ghi rõ là đề xuất; duyệt phiếu cũng là duyệt các phần đó. Cỡ M vẫn cần đủ bốn mục.

### 5.3 Một task, một phiên

Một phiên lên kế hoạch, viết code và test. Tách vai làm mỗi vai đọc lại dự án từ đầu, nên chỉ thêm phiên review độc lập theo mục 4.3.

### 5.4 Mở phiên

`claude --bg --name=… --model … --effort … -- <phiếu>` chạy trong thư mục dự án. Đã thử thật với Claude Code 2.1.358:

- Lệnh trả về ngay kèm mã phiên. Claude Code tự tách worktree trước khi sửa file.
- Thư mục chưa được tin cậy thì bị từ chối. Courtside đưa lệnh để người dùng tự mở và đồng ý một lần, không tự làm thay.

Với task GitHub: chuyển sang Doing **trước**, rồi mới mở phiên. Mở không được thì chuyển về chỗ cũ. Nếu hết giờ mà không biết đã mở hay chưa thì nói đúng như vậy, và không chuyển về.

### 5.5 Giới hạn

Đếm phiên **đang làm hoặc đang chờ** trên cả máy, có task hay không, so với `running_tasks`. Vượt thì báo và hỏi lại. Người dùng vẫn mở được, vì họ là người quyết định.

### 5.6 Gợi ý model và effort (bước 5)

| Việc | Model | Effort |
|---|---|---|
| Review | opus | high |
| Chạm nhóm nhạy cảm (trừ thư viện) | opus | high |
| Tài liệu hoặc dọn dẹp, cỡ S | sonnet | low |
| Cỡ S | sonnet | medium |
| Cỡ M | opus | medium |

Nền là hướng dẫn của Claude Code: Opus cho phần lớn việc code, Sonnet cho việc nhẹ và rõ phạm vi.

**Chỉnh theo kết quả thật:** với mỗi phiên mở từ phiếu, Courtside ghi cỡ, có rủi ro không, model, effort, và số lần PR bị CI fail hoặc bị yêu cầu sửa. Việc "đạt ngay" là việc đã xong với 0 lần.

- Từ 5 việc cùng loại trở lên mới dùng để đổi gợi ý.
- Dưới 60% đạt ngay: lên một nấc (sonnet → opus, hoặc effort high).
- Sonnet đạt ngay từ 80%: dùng sonnet cho loại việc đó, trừ việc nhạy cảm.
- Chỉ tính việc có task GitHub và PR, vì chỗ khác không đo được. **Không đo token**, vì muốn biết phải đọc lịch sử chat.

Không gợi ý Fable: tùy gói, Fable có thể tính tiền riêng.

## 6. Nguồn task (bước 4)

| Nguồn | Cách nối |
|---|---|
| GitHub Issues | Có sẵn |
| Giao thẳng | Gõ một câu |
| Công cụ quản lý dự án bất kỳ | **Bộ nối** do người dùng tự cấu hình |

Bộ nối là một chương trình nhỏ trên máy người dùng. Courtside chạy nó, nó in ra JSON:

```json
[{ "id": "AB-12", "title": "Sửa tổng tiền", "body": "…", "status": "Đang làm", "done": false, "url": "https://…", "project": "shop-app" }]
```

Chỉ `id` và `title` là bắt buộc.

- Khóa truy cập nằm trong bộ nối. Courtside không đọc, không lưu, không hỏi.
- Chỉ đọc, không ghi ngược về công cụ kia.
- Chạy lại mỗi 5 phút khi có người xem, và khi bấm "Cập nhật". Bộ nối hỏng thì chỉ mất phần của nó.
- Nội dung từ bộ nối hiện dưới dạng chữ. Không có gì tự chạy: vẫn phải qua phiếu.
- `courtside sources` để thử bộ nối. Hướng dẫn và file mẫu: [connectors.md](../connectors.md).

## 7. Đọc gì từ máy

Thêm so với v0.1:

| Đọc | Để làm gì | Tắt |
|---|---|---|
| Danh sách phiên: tên, thư mục, trạng thái, giờ mở, mã phiên | Mục 3 | `sessions.enabled: false` |
| `git`: thư mục gốc và nhánh của phiên; tên file đã sửa, chỉ trong dự án có từ hai phiên | Mục 3.2, 3.4 | Như trên |
| Ghi chú lỗi do hook của plugin để lại trong `~/.courtside/stops` | Mục 3.3 | Không cài plugin |
| Kết quả của bộ nối | Mục 6 | Không khai `sources` |
| Tên bộ vẽ đồ họa, chỉ trong trình duyệt, không lưu và không gửi | Mục 8.4 | Bấm "Ẩn cảnh" |

Ghi thêm trên máy: `~/.courtside/launches.json`, gồm giờ mở, dự án, mã task, cỡ, model, effort, mã phiên và số lần bị trả lại. Không có tiêu đề, không có nội dung phiếu.

Không đọc: nội dung chat, nội dung code, tài khoản AI, mật khẩu, token. Không gửi đi đâu.

```yaml
sessions:            # bỏ trống cả mục cũng được
  enabled: true
  command: /path/to/claude   # chỉ khi Courtside không tự tìm thấy
sources:             # bỏ trống cũng được
  - id: tracker
    name: Công cụ của nhóm
    command: ~/bin/my-connector
    project: shop-app        # dự án mặc định, có thể bỏ
```

## 8. Giao diện: khu phố quanh sân bóng

Hình mẫu: [mockup-street.html](mockup-street.html). Chủ dự án tạm chốt ngày 2026-12-25, sẽ cải tiến tiếp. Không có cảnh buổi tối.

### 8.1 Cảnh nói gì

| Trong cảnh | Nghĩa |
|---|---|
| Nhà có biển tên | Dự án. "Thư mục khác" là phiên ngoài mọi dự án |
| Người, màu áo, số áo | Một task hoặc một phiên, dự án, số issue |
| Ngồi bàn trước nhà | Đang làm |
| Đứng vẫy ở lề đường | Đang cần bạn: chờ cấp quyền, hỏi, dừng vì lỗi, mất, đủ số lỗi |
| Đứng trên sân | PR chờ review hoặc chờ merge |
| Thùng hàng trước nhà | Task Ready |
| Úp rổ hoặc ném ba điểm | Vừa merge |
| Quán trà, góc tập | Đã merge hoặc phiên đang rảnh |

Trọng tài, cô bán trà, người giao hàng và khán giả chỉ để cho vui, không mang số liệu.

### 8.2 Bố cục

Từ trên xuống: cảnh, một dòng "vừa xảy ra" (có nhật ký), bảng điểm, rồi các danh sách: Cần bạn, Phiên, Đang làm, Dự bị, PR chưa gắn task, nguồn khác. "Đang làm" có tối đa 8 dòng, việc gần merge nhất đứng đầu.

**Danh sách là nguồn chính, cảnh là phần minh họa.** Mọi điều cảnh nói đều có bằng chữ, nên cảnh được ẩn với trình đọc màn hình, và ẩn cảnh thì không mất thông tin nào. Rê chuột vào một dòng thì người tương ứng sáng lên, và ngược lại.

### 8.3 Sức chứa

Tối đa 6 nhà (nhà nhiều việc trước), mỗi nhà 2 người ngồi và 2 người đứng, sân 4 người, chỗ nghỉ 6 người. Người thừa hiện thành "+n người" và vẫn có trong danh sách.

### 8.4 Nhẹ máy

- Bấm tạm dừng hoặc ẩn cảnh được, và trang nhớ lựa chọn đó.
- Dừng vẽ khi tab bị ẩn hoặc cảnh ra khỏi màn hình. Lúc không có gì xảy ra, vẽ khoảng 30 hình mỗi giây.
- Hệ thống bật giảm chuyển động thì cảnh đứng yên.
- Máy vẽ chậm: giảm độ nét, rồi giảm bóng đổ, rồi đứng yên và nói rõ. Không có card đồ họa thì cảnh tắt sẵn, vẫn có nút dựng.
- Phần 3D tải riêng, sau khi danh sách đã hiện.

## 9. Thứ tự làm

| Bước | Nội dung |
|---|---|
| 1 | Thấy mọi phiên, thông báo, cách mở lại |
| 2 | Gói review |
| 3 | Phiếu duyệt, mở phiên, đường ngắn cho việc nhỏ |
| 4 | Bộ nối nguồn task |
| 5 | Gợi ý model, chỉnh theo kết quả thật |

Ban đầu định dùng thật một tuần rồi mới làm bước 3–5. Chủ dự án quyết định làm luôn cả năm bước, rồi tới giao diện (2026-12-25).

**Câu hỏi sau một tuần dùng:** có mở Courtside mỗi ngày không? Nó có báo đúng phiên đang chờ không? Gói review có làm đọc PR nhanh hơn không? Phiếu có phải sửa nhiều trước khi duyệt không?
