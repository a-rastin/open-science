# Open Science

Open Science (اوپن ساینس) is a Persian-language shop that sells academic research services to university students through a Telegram bot.

## Language

**Customer**:
The student who buys a Service from the shop, identified by the verified mobile phone number linked to their Telegram account.
_Avoid_: `User`, `Account`, `Client`, `Buyer`
_Persian equivalent term_: **مشتری**
دانشجویی که از فروشگاه خدمت می‌خرد و با شماره موبایل تأییدشدهٔ حساب تلگرامش شناخته می‌شود.
_Avoid_: `کاربر`, `اکانت`, `خریدار`

**Order**:
The single engagement that binds one customer to one service, carrying one price, one deadline, and one lifecycle.
_Avoid_: `Purchase`, `Transaction`, `Item`, `Product`, `Cart item`
_Persian equivalent term_: **سفارش**
تعهد به انجام یک خدمت برای یک مشتری که یک قیمت، یک مهلت و یک چرخهٔ حیات دارد.
_Avoid_: `خرید`, `تراکنش`, `آیتم`, `محصول`

**Active Order**:
An Order that occupies the Customer's single allowed slot, that is, any Order in Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment, or Awaiting Delivery; a Delivered, In Revision, or Cancelled Order does not occupy the slot.
_Avoid_: `Open order`, `Running order`, `Current order`
_Persian equivalent term_: **سفارش فعال**
سفارشی که جایگاه تکِ مجاز مشتری را اشغال می‌کند؛ یعنی هر سفارشی که در یکی از حالت‌های پیش‌نویس، در انتظار تأیید مدیر، در حال نگارش، در انتظار تسویه یا در انتظار تحویل است. سفارش تحویل‌شده، در حال بازنگری یا لغوشده جایگاه را اشغال نمی‌کند.
_Avoid_: `سفارش باز`, `سفارش جاری`

**Service**:
A sellable unit of work the shop offers.
_Avoid_: `Product`, `Plan`, `Package`, `Goods`
_Persian equivalent term_: **خدمت**
واحد کاری که فروشگاه می‌فروشد.
_Avoid_: `محصول`, `پلن`, `بسته`

**Thesis Proposal Writing**:
The only Service in version 1: preparing a proposal for the Customer’s thesis.
_Avoid_: `Proposal Writing`, `Thesis Writing`
_Persian equivalent term_: **نگارش پروپوزال پایان‌نامه**
تنها خدمت نسخهٔ ۱، تهیهٔ پروپوزال پایان‌نامه برای مشتری است.
_Avoid_: `نگارش پروپوزال`, `نگارش پایان‌نامه`

**Degree**:
The Customer’s academic level, which determines the base price of Thesis Proposal Writing. The Manager can independently enable or disable each of the five choices: `دکتری فوق تخصصی بالینی`, `دکتری تخصصی بالینی`, `دکتری حرفه‌ای`, `PhD`, and `کارشناسی ارشد`.
_Avoid_: `Level`, `Grade`
_Persian equivalent term_: **مقطع تحصیلی**
مقطع تحصیلی مشتری مبنای تعیین قیمت پایهٔ نگارش پروپوزال پایان‌نامه است. مدیر می‌تواند هر یک از این پنج گزینه را جداگانه فعال یا غیرفعال کند: «دکتری فوق تخصصی بالینی»، «دکتری تخصصی بالینی»، «دکتری حرفه‌ای»، «PhD» و «کارشناسی ارشد».
_Avoid_: `سطح`, `پایه`

**Major**:
The Customer’s field of study, entered as free text for any Degree.
_Avoid_: `Field`, `Course`, `Specialty`
_Persian equivalent term_: **رشتهٔ تحصیلی**
نام رشته‌ای که مشتری در آن تحصیل می‌کند و در هر مقطع تحصیلی آن را به‌صورت متن آزاد وارد می‌کند.
_Avoid_: `گرایش`, `دیسیپلین`

**University**:
The name of the institution the customer studies at, entered as free text.
_Avoid_: `College`, `Institute`, `Faculty`
_Persian equivalent term_: **دانشگاه**
نام مؤسسهٔ محل تحصیل مشتری که به‌صورت متن آزاد نوشته می‌شود.
_Avoid_: `دانشکده`, `مؤسسه`

**Title**:
The tentative title of the customer's proposal, editable until the Manager accepts the Order.
_Avoid_: `Subject`, `Topic`
_Persian equivalent term_: **عنوان**
عنوان موقت پروپوزال مشتری که تا پذیرش سفارش توسط مدیر قابل ویرایش است.
_Avoid_: `موضوع`

**Student Name**:
The Customer’s full name, required as free text for the Order. The name is not verified.
_Avoid_: `Account name`, `Telegram display name`
_Persian equivalent term_: **نام و نام خانوادگی دانشجو**
نام و نام خانوادگی مشتری که درج آن به‌صورت متن آزاد در سفارش الزامی است. صحت این نام بررسی نمی‌شود.
_Avoid_: `نام کاربری`, `نام نمایشی تلگرام`

**Supervisor Names**:
A single required free-text entry naming one or more thesis supervisors for the Order.
_Avoid_: `Advisor Names`, `Faculty names`
_Persian equivalent term_: **نام استادان راهنما**
نام یک یا چند استاد راهنمای پایان‌نامه که مشتری باید در یک پاسخ متنی وارد کند.
_Avoid_: `نام استادان مشاور`, `نام استادان`

**Advisor Names**:
A single optional free-text entry naming one or more thesis advisors for the Order. If omitted, the Order has no Advisor Names.
_Avoid_: `Supervisor Names`, `Faculty names`
_Persian equivalent term_: **نام استادان مشاور**
نام یک یا چند استاد مشاور پایان‌نامه که مشتری می‌تواند در یک پاسخ متنی وارد کند. اگر مشتری پاسخی ندهد، نامی برای این بخش ثبت نمی‌شود.
_Avoid_: `نام استادان راهنما`, `نام استادان`

**Base Price**:
The price in Stars for a standard Order before any Rush surcharge. The Manager sets it independently for each Degree.
_Avoid_: `Order total`, `Deposit`
_Persian equivalent term_: **قیمت پایه**
قیمت سفارش عادی به ستاره، بدون هزینهٔ سفارش فوری، که مدیر برای هر مقطع تحصیلی جداگانه تعیین می‌کند.
_Avoid_: `مبلغ کل سفارش`, `پیش‌پرداخت`

**Price Offer**:
The standard and Rush totals shown to the Customer before selection. An offer is not binding and must reflect current prices when the Customer chooses.
_Avoid_: `Quote`, `Invoice`
_Persian equivalent term_: **پیشنهاد قیمت**
مبلغ سفارش عادی و فوری که پیش از انتخاب به مشتری نمایش داده می‌شود. این مبالغ قطعی نیستند و هنگام انتخاب مشتری باید با قیمت‌های روز مطابقت داشته باشند.
_Avoid_: `قیمت قطعی`, `فاکتور`

**Quote**:
The Order total fixed when the Customer selects a current standard or Rush price. Later price changes leave both halves unchanged, even before the Deposit is paid.
_Avoid_: `Price Offer`, `Estimate`
_Persian equivalent term_: **قیمت قطعی**
مبلغ کل سفارش که با انتخاب قیمت معتبر عادی یا فوری از سوی مشتری قطعی می‌شود. تغییرات بعدی قیمت، حتی پیش از پرداخت پیش‌پرداخت، اثری بر مبلغ پیش‌پرداخت و تسویه ندارد.
_Avoid_: `پیشنهاد قیمت`, `برآورد هزینه`

**Deposit**:
The first half of the Order total, paid to start the Order.
_Avoid_: `Advance`, `Prepayment`, `Down payment`
_Persian equivalent term_: **پیش‌پرداخت**
نیمی از مبلغ کل سفارش که برای شروع سفارش پرداخت می‌شود.
_Avoid_: `بیعانه`, `ودیعه`, `علی‌الحساب`

**Final Payment**:
The remaining half of the Order total, paid before the Deliverable is released.
_Avoid_: `Second payment`, `Balance`, `Settlement`
_Persian equivalent term_: **تسویه**
نیمهٔ باقی‌ماندهٔ مبلغ سفارش که پیش از تحویل بستهٔ تحویل پرداخت می‌شود.
_Avoid_: `پرداخت دوم`, `مانده`, `تسویه‌حساب`

**Payment**:
A successful transfer of Stars toward an Order, labelled with the purpose it settles; a refund is recorded on the same Payment.
_Avoid_: `Transaction`, `Receipt`, `Invoice`, `Charge`, `Refund` (as a separate thing)
_Persian equivalent term_: **پرداخت**
انتقال موفق ستاره به‌سوی یک سفارش که با هدفی که تسویه می‌کند برچسب می‌خورد؛ بازپرداخت روی همان پرداخت ثبت می‌شود.
_Avoid_: `تراکنش`, `فیش`, `صورت‌حساب`

**Rush Order**:
An Order that is delivered in three days instead of seven and carries a surcharge on its total.
_Avoid_: `Express`, `Fast`, `Urgent`
_Persian equivalent term_: **سفارش فوری**
سفارشی که در سه روز به‌جای هفت روز انجام می‌شود و بار مالی اضافه دارد.
_Avoid_: `اکسپرس`, `فوری`

**Star**:
The Telegram payment unit; every price in the shop is a whole number of Stars.
_Avoid_: `Coin`, `Credit`, `Token`, `Toman`, `Rial`
_Persian equivalent term_: **ستاره**
واحد پرداخت تلگرام؛ همهٔ قیمت‌ها در فروشگاه عدد صحیحی از ستاره‌اند.
_Avoid_: `سکه`, `اعتبار`, `تومان`, `ریال`

**Deadline**:
The moment by which the Deliverable is due, fixed as the Manager's acceptance plus a whole number of twenty-four hour periods.
_Avoid_: `Duration`, `Turnaround`, `Due date`
_Persian equivalent term_: **مهلت**
لحظه‌ای که بستهٔ تحویل باید تا آن آماده باشد؛ برابر با لحظهٔ پذیرش مدیر به‌اضافهٔ تعدادی دورهٔ بیست‌وچهارساعته.
_Avoid_: `ددلاین`, `زمان انجام`

**Deliverable**:
A versioned package of the four output files handed to the Customer for an Order; a Revision produces a new version and older versions are kept.
_Avoid_: `Output`, `Final product`, `Files`, `Attachment`
_Persian equivalent term_: **بستهٔ تحویل**
بستهٔ نسخه‌دار چهار فایل خروجی که برای یک سفارش به مشتری تحویل داده می‌شود؛ هر بازنگری نسخهٔ تازه می‌سازد و نسخه‌های پیشین نگه داشته می‌شوند.
_Avoid_: `خروجی`, `محصول نهایی`, `فایل‌ها`

**Revision**:
A formal request to change a delivered Deliverable, with a fixed turnaround and either a free entitlement or a charge.
_Avoid_: `Edit`, `Correction`, `Modification`
_Persian equivalent term_: **بازنگری**
درخواست رسمی تغییر در بستهٔ تحویل‌شده که زمان انجام ثابت دارد و یا رایگان است یا هزینه دارد.
_Avoid_: `ویرایش`, `اصلاح`

**Revision Request**:
The content a Customer submits for a Revision: free text and/or a single `.docx` file, at least one of the two, editable until the Manager confirms it.
_Avoid_: `Feedback`, `Comment`
_Persian equivalent term_: **درخواست بازنگری**
محتوایی که مشتری برای بازنگری می‌فرستد: متن آزاد و/یا یک فایل `.docx`، دست‌کم یکی از این دو، که تا تأیید آن توسط مدیر قابل ویرایش است.
_Avoid_: `کامنت`, `بازخورد`

**Revision Window**:
The one-month period for using the Free Revision Entitlement, starting when Telegram first confirms a successful send of the Deliverable to the Customer. Later Deliverables do not extend it.
_Avoid_: `Warranty`, `Grace period`, `Support period`
_Persian equivalent term_: **پنجرهٔ بازنگری**
دورهٔ یک‌ماههٔ استفاده از سهمیهٔ بازنگری رایگان که با تأیید نخستین ارسال موفق بستهٔ تحویل به مشتری در تلگرام آغاز می‌شود. تحویل‌های بعدی این دوره را تمدید نمی‌کنند.
_Avoid_: `گارانتی`, `دورهٔ پشتیبانی`

**Free Revision Entitlement**:
The single no-charge Revision an Order carries, usable only inside the Revision Window and spent when the Manager confirms a Revision Request.
_Avoid_: `Free edit`, `Coupon`, `Quota`
_Persian equivalent term_: **سهمیهٔ بازنگری رایگان**
تنها بازنگری بی‌هزینهٔ هر سفارش که فقط داخل پنجرهٔ بازنگری قابل استفاده است و با تأیید مدیر بر درخواست بازنگری مصرف می‌شود.
_Avoid_: `کوپن`, `سهمیه`

**Revision Fee**:
The fixed Stars amount charged for a Revision that the Free Revision Entitlement does not cover.
_Avoid_: `Penalty`, `Extra charge`
_Persian equivalent term_: **هزینهٔ بازنگری**
مبلغ ثابت ستاره برای بازنگری‌ای که سهمیهٔ بازنگری رایگان پوشش نمی‌دهد.
_Avoid_: `جریمه`, `هزینهٔ اضافه`

**Manager**:
The single operator role that accepts Orders, produces Deliverables, and confirms Revision Requests.
_Avoid_: `Admin`, `Operator`, `Expert`, `Writer`
_Persian equivalent term_: **مدیر**
تنها نقش اپراتوری که سفارش‌ها را می‌پذیرد، بستهٔ تحویل را تهیه می‌کند و درخواست‌های بازنگری را تأیید می‌کند.
_Avoid_: `ادمین`, `اپراتور`, `نویسنده`, `متخصص`

**Draft**:
The Order state before payment of the Deposit. Student Name, Supervisor Names and optional Advisor Names are editable until the Quote is fixed, after which only the Title remains editable.
_Avoid_: `Incomplete`, `Pending`
_Persian equivalent term_: **پیش‌نویس**
وضعیت سفارش پیش از پرداخت پیش‌پرداخت. مشتری تا قطعی شدن قیمت می‌تواند نام و نام خانوادگی دانشجو و نام استادان راهنما و مشاور را ویرایش کند و پس از آن فقط عنوان قابل ویرایش است.
_Avoid_: `ناتمام`, `در انتظار`

**Awaiting Acceptance**:
The Order state after the Deposit is paid and before the Manager accepts the Order; the Title is still editable.
_Avoid_: `Pending review`, `Submitted`
_Persian equivalent term_: **در انتظار تأیید مدیر**
حالت سفارش پس از پرداخت پیش‌پرداخت و پیش از پذیرش مدیر؛ عنوان هنوز قابل ویرایش است.
_Avoid_: `در انتظار بررسی`

**In Progress**:
The Order state in which the Manager is producing the Deliverable and the Deadline is running.
_Avoid_: `Working`, `Active`
_Persian equivalent term_: **در حال نگارش**
حالتی که مدیر مشغول تهیهٔ بستهٔ تحویل است و مهلت در جریان است.
_Avoid_: `در حال انجام`

**Awaiting Final Payment**:
The Order state in which the Deliverable is ready but the Final Payment is unpaid, so nothing is released to the Customer.
_Avoid_: `Ready`, `Awaiting settlement`
_Persian equivalent term_: **در انتظار تسویه**
حالتی که بستهٔ تحویل آماده است اما تسویه پرداخت نشده و چیزی به مشتری تحویل داده نمی‌شود.
_Avoid_: `آماده`

**Awaiting Delivery**:
The Active Order state after Final Payment and before Telegram confirms the first successful send of the Deliverable to the Customer.
_Avoid_: `Paid`, `Delivered`, `Sending`
_Persian equivalent term_: **در انتظار تحویل**
وضعیت سفارش فعال پس از تسویه و پیش از آنکه تلگرام نخستین ارسال موفق بستهٔ تحویل به مشتری را تأیید کند.
_Avoid_: `تسویه‌شده`, `تحویل‌شده`, `در حال ارسال`

**Delivered**:
The Order state in which the Final Payment is paid and Telegram has confirmed successful sending of the current Deliverable to the Customer.
_Avoid_: `Finished`, `Completed`
_Persian equivalent term_: **تحویل‌شده**
حالتی که تسویه پرداخت شده و تلگرام ارسال موفق بستهٔ تحویل جاری به مشتری را تأیید کرده است.
_Avoid_: `تمام‌شده`, `تکمیل‌شده`

**In Revision**:
The Order state in which a confirmed Revision Request is being worked on.
_Avoid_: `Under revision`, `Reworking`
_Persian equivalent term_: **در حال بازنگری**
حالتی که درخواست بازنگری تأییدشده در حال انجام است.
_Avoid_: `در حال اصلاح`

**Cancelled**:
The terminal Order state in which the Order will not be fulfilled.
_Avoid_: `Aborted`, `Voided`, `Rejected`
_Persian equivalent term_: **لغوشده**
حالت پایانی سفارش که سفارش انجام نخواهد شد.
_Avoid_: `باطل‌شده`, `رد‌شده`

**Submitted**:
The Revision Request status in which it waits for the Manager's confirmation and the Customer may still change or withdraw it.
_Avoid_: `Pending`, `Open`
_Persian equivalent term_: **ثبت‌شده**
وضعیت درخواست بازنگری که منتظر تأیید مدیر است و مشتری هنوز می‌تواند آن را تغییر دهد یا پس بگیرد.
_Avoid_: `باز`, `در انتظار`

**Confirmed**:
The Revision Request status in which the Manager has accepted it, the free entitlement is spent if it applied, and the four day turnaround has started.
_Avoid_: `Accepted`, `Approved`
_Persian equivalent term_: **تأییدشده**
وضعیت درخواست بازنگری که مدیر آن را پذیرفته، سهمیهٔ رایگان در صورت وجود مصرف شده و مهلت چهارروزه آغاز شده است.
_Avoid_: `پذیرفته‌شده`

**Fulfilled**:
The Revision Request status in which its result has been delivered as a new Deliverable version.
_Avoid_: `Done`, `Closed`
_Persian equivalent term_: **انجام‌شده**
وضعیت درخواست بازنگری که نتیجه‌اش به‌صورت نسخهٔ تازهٔ بستهٔ تحویل تحویل داده شده است.
_Avoid_: `بسته‌شده`

**Withdrawn**:
The Revision Request status in which the Customer took it back before the Manager confirmed it.
_Avoid_: `Cancelled`, `Reverted`
_Persian equivalent term_: **پس‌گرفته‌شده**
وضعیت درخواست بازنگری که مشتری پیش از تأیید مدیر آن را پس گرفته است.
_Avoid_: `لغوشده`
