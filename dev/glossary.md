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
One Customer’s engagement for one Service fixed at Draft creation, with its own price, Deadline and lifecycle.
_Avoid_: `Purchase`, `Transaction`, `Item`, `Product`, `Cart item`
_Persian equivalent term_: **سفارش**
سفارش یک مشتری برای یک خدمت با قیمت، مهلت و چرخهٔ مستقل که نوع خدمت آن از زمان ایجاد پیش‌نویس ثابت است.
_Avoid_: `خرید`, `تراکنش`, `آیتم`, `محصول`

**Active Order**:
A Draft, Awaiting Acceptance, In Progress, Awaiting Final Payment or Awaiting Delivery Order. A Customer may have one such Order per Service, excluding Delivered, In Revision and Cancelled Orders.
_Avoid_: `Open order`, `Running order`, `Current order`
_Persian equivalent term_: **سفارش فعال**
سفارشی در وضعیت پیش‌نویس، در انتظار تأیید مدیر، در حال نگارش، در انتظار تسویه یا در انتظار تحویل. هر مشتری برای هر خدمت حداکثر یک سفارش فعال دارد؛ سفارش‌های تحویل‌شده، در حال بازنگری و لغوشده در این شمارش نمی‌آیند.
_Avoid_: `سفارش باز`, `سفارش جاری`

**Service**:
A sellable unit of work the shop offers.
_Avoid_: `Product`, `Plan`, `Package`, `Goods`
_Persian equivalent term_: **خدمت**
واحد کاری که فروشگاه می‌فروشد.
_Avoid_: `محصول`, `پلن`, `بسته`

**Thesis Proposal Writing**:
The Service of preparing a proposal for the Customer’s thesis. Orders predating the second Service remain thesis Orders with existing Quotes and Payments intact and no new information required.
_Avoid_: `Proposal Writing`, `Thesis Writing`
_Persian equivalent term_: **نگارش پروپوزال پایان‌نامه**
خدمت تهیهٔ پروپوزال پایان‌نامهٔ مشتری. سفارش‌های پیش از عرضهٔ خدمت دوم همچنان سفارش پایان‌نامه‌اند و بدون نیاز به اطلاعات تازه، با حفظ قیمت قطعی و پرداخت‌های قبلی ادامه می‌یابند.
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
The free-text name of the institution where the Customer studies for a thesis or where the research project takes place.
_Avoid_: `College`, `Institute`, `Faculty`
_Persian equivalent term_: **دانشگاه**
نام دانشگاه محل تحصیل مشتری در سفارش پایان‌نامه یا محل انجام مطالعه در سفارش طرح تحقیقاتی، به‌صورت متن آزاد.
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
The standard price in Stars before discounts, Wallet credit or Rush surcharge. The Manager sets price and availability independently for each thesis Degree and for Research Project Proposal Writing (initially 800 Stars).
_Avoid_: `Order total`, `Deposit`
_Persian equivalent term_: **قیمت پایه**
قیمت عادی به ستاره پیش از تخفیف، کسر اعتبار و هزینهٔ فوریت. مدیر قیمت و امکان سفارش را برای هر مقطع پایان‌نامه و برای نگارش پروپوزال طرح تحقیقاتی (در ابتدا ۸۰۰ ستاره) جداگانه تعیین می‌کند.
_Avoid_: `مبلغ کل سفارش`, `پیش‌پرداخت`

**Price Offer**:
The non-binding standard and Rush totals after any discount and optional Wallet use. A change to either total or loss of the selected code or credit requires a fresh choice.
_Avoid_: `Quote`, `Invoice`
_Persian equivalent term_: **پیشنهاد قیمت**
مبالغ غیرقطعی سفارش عادی و فوری پس از اعمال تخفیف و اعتبار انتخابی. تغییر هر یک از دو مبلغ یا از دست رفتن کد یا اعتبار انتخابی مستلزم انتخاب دوباره است.
_Avoid_: `قیمت قطعی`, `فاکتور`

**Quote**:
The net Stars due for the selected current Price Offer, possibly zero. The discount, Wallet contribution and both amounts due are fixed at selection, even before the Deposit.
_Avoid_: `Price Offer`, `Estimate`
_Persian equivalent term_: **قیمت قطعی**
مبلغ خالص قابل پرداخت به ستاره برای گزینهٔ معتبر انتخاب‌شده که می‌تواند صفر باشد. تخفیف، سهم کیف پول و مبالغ پیش‌پرداخت و تسویه از لحظهٔ انتخاب، حتی پیش از پیش‌پرداخت، ثابت‌اند.
_Avoid_: `پیشنهاد قیمت`, `برآورد هزینه`

**Deposit**:
The first half of the Quote rounded up to whole Stars. A zero Deposit is satisfied at selection without a Payment.
_Avoid_: `Advance`, `Prepayment`, `Down payment`
_Persian equivalent term_: **پیش‌پرداخت**
نصف قیمت قطعی با گرد کردن رو به بالا به ستارهٔ کامل. پیش‌پرداخت صفر در لحظهٔ انتخاب بدون ثبت پرداخت انجام‌شده محسوب می‌شود.
_Avoid_: `بیعانه`, `ودیعه`, `علی‌الحساب`

**Final Payment**:
The remainder of the Quote after the Deposit. A zero remainder needs no Payment and the Deliverable is sent as soon as ready.
_Avoid_: `Second payment`, `Balance`, `Settlement`
_Persian equivalent term_: **تسویه**
ماندهٔ قیمت قطعی پس از پیش‌پرداخت. ماندهٔ صفر نیازی به پرداخت ندارد و بستهٔ تحویل به‌محض آماده شدن ارسال می‌شود.
_Avoid_: `پرداخت دوم`, `مانده`, `تسویه‌حساب`

**Payment**:
An actual positive transfer of Telegram Stars for a Deposit, Final Payment or Revision Fee, including any refund recorded against that transfer. Wallet credit and zero amounts are not Payments.
_Avoid_: `Transaction`, `Receipt`, `Invoice`, `Charge`, `Refund` (as a separate thing)
_Persian equivalent term_: **پرداخت**
انتقال واقعی مبلغ مثبت به ستارهٔ تلگرام برای پیش‌پرداخت، تسویه یا هزینهٔ بازنگری که بازپرداخت احتمالی آن روی همان پرداخت ثبت می‌شود. اعتبار کیف پول و مبالغ صفر پرداخت نیستند.
_Avoid_: `تراکنش`, `فیش`, `صورت‌حساب`

**Rush Order**:
An Order with a three-day rather than seven-day preparation period and a surcharge common to both Services.
_Avoid_: `Express`, `Fast`, `Urgent`
_Persian equivalent term_: **سفارش فوری**
سفارشی با مهلت آماده‌سازی سه‌روزه به‌جای هفت‌روزه و هزینهٔ فوریت مشترک برای هر دو خدمت.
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
The Stars amount common to both Services for a Revision not covered by the Free Revision Entitlement. Neither a Discount Code nor Wallet credit applies.
_Avoid_: `Penalty`, `Extra charge`
_Persian equivalent term_: **هزینهٔ بازنگری**
مبلغ بازنگری خارج از سهمیهٔ رایگان که برای هر دو خدمت یکسان است. کد تخفیف و اعتبار کیف پول شامل این هزینه نمی‌شوند.
_Avoid_: `جریمه`, `هزینهٔ اضافه`

**Manager**:
The single operator role that accepts Orders, produces Deliverables, and confirms Revision Requests.
_Avoid_: `Admin`, `Operator`, `Expert`, `Writer`
_Persian equivalent term_: **مدیر**
تنها نقش اپراتوری که سفارش‌ها را می‌پذیرد، بستهٔ تحویل را تهیه می‌کند و درخواست‌های بازنگری را تأیید می‌کند.
_Avoid_: `ادمین`, `اپراتور`, `نویسنده`, `متخصص`

**Draft**:
An Order before its Deposit is satisfied. Names, Study Type and Additional Details are editable until the Quote is fixed; afterwards only the Title remains editable until Manager acceptance.
_Avoid_: `Incomplete`, `Pending`
_Persian equivalent term_: **پیش‌نویس**
سفارشی که مرحلهٔ پیش‌پرداخت آن هنوز تکمیل نشده است. نام‌ها، نوع مطالعه و توضیحات اضافه تا قطعی شدن قیمت و پس از آن فقط عنوان تا پذیرش مدیر قابل ویرایش‌اند.
_Avoid_: `ناتمام`, `در انتظار`

**Awaiting Acceptance**:
The Order state after the Deposit is satisfied, including automatically at zero, and before Manager acceptance; the Title is still editable.
_Avoid_: `Pending review`, `Submitted`
_Persian equivalent term_: **در انتظار تأیید مدیر**
وضعیت سفارش پس از تکمیل پیش‌پرداخت، حتی به‌صورت خودکار با مبلغ صفر، و پیش از پذیرش مدیر؛ عنوان همچنان قابل ویرایش است.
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
The Active Order state with a ready Deliverable and no outstanding Final Payment, before the first successful send confirmed by Telegram.
_Avoid_: `Paid`, `Delivered`, `Sending`
_Persian equivalent term_: **در انتظار تحویل**
وضعیت سفارش فعال با بستهٔ آماده و بدون بدهی تسویه، پیش از تأیید نخستین ارسال موفق توسط تلگرام.
_Avoid_: `تسویه‌شده`, `تحویل‌شده`, `در حال ارسال`

**Delivered**:
The Order state with the Final Payment satisfied and successful sending of the current Deliverable confirmed by Telegram.
_Avoid_: `Finished`, `Completed`
_Persian equivalent term_: **تحویل‌شده**
وضعیت سفارش تسویه‌شده‌ای که تلگرام ارسال موفق نسخهٔ جاری بستهٔ تحویل آن را تأیید کرده است.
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

**Research Project Proposal Writing**:
The Service of preparing a research project proposal, with a Base Price independent of Degree.
_Avoid_: `Research Project Writing`
_Persian equivalent term_: **نگارش پروپوزال طرح تحقیقاتی**
خدمت تهیهٔ پروپوزال طرح تحقیقاتی با قیمت پایهٔ مستقل از مقطع تحصیلی.
_Avoid_: `نگارش طرح`

**Study Type**:
One required choice among ten study descriptions for new Orders, including a general observational category and explicit uncertainty, with no effect on price or Deadline. A missing answer on an older Order is distinct from choosing unknown.
_Avoid_: `Methodology`
_Persian equivalent term_: **نوع مطالعه**
پاسخ الزامی سفارش‌های جدید از میان ده گزینه، از جمله «مشاهده‌ای» و «نوع مطالعه را نمی‌دانم»، بدون اثر بر قیمت یا مهلت. ثبت نشدن پاسخ در سفارش قبلی با انتخاب «نمی‌دانم» تفاوت دارد.
_Avoid_: `روش تحقیق`

**Additional Details**:
Optional text of up to 500 words about an Order, without attachments.
_Avoid_: `Revision notes`
_Persian equivalent term_: **توضیحات اضافه**
متن اختیاری حداکثر ۵۰۰ کلمه‌ای دربارهٔ سفارش، بدون پیوست.
_Avoid_: `توضیحات بازنگری`

**Channel Membership**:
Membership of the public shop channel required for bot interaction except membership guidance and support contacts. Order notifications and paid deliveries continue after departure.
_Avoid_: `Subscription`
_Persian equivalent term_: **عضویت در کانال**
عضویت در کانال عمومی فروشگاه که برای کار با ربات، به‌جز دریافت راهنمای عضویت و اطلاعات تماس پشتیبانی، الزامی است. خروج از کانال مانع اعلان‌های سفارش و تحویل فایل‌های پرداخت‌شده نیست.
_Avoid_: `اشتراک`

**Discount Code**:
A shop-wide single-use code issued by the Manager for one or both Services, optionally expiring, worth an integer 1–99% of Base Price only. An Order can combine one code with Wallet credit, applied after the discount.
_Avoid_: `Voucher`
_Persian equivalent term_: **کد تخفیف**
کد یک‌بارمصرف در کل فروشگاه که مدیر برای یک یا هر دو خدمت، با یا بدون انقضا، صادر می‌کند و فقط از قیمت پایه درصد صحیحی بین ۱ تا ۹۹ می‌کاهد. در هر سفارش حداکثر یک کد و پس از آن اعتبار کیف پول قابل استفاده است.
_Avoid_: `کوپن`

**Wallet**:
The Customer’s non-transferable, non-withdrawable shop credit from invitations, not a Telegram Stars balance. Credit cannot be purchased and each unit offsets one Star.
_Avoid_: `Telegram balance`
_Persian equivalent term_: **کیف پول**
اعتبار داخلی مشتری از محل دعوت، جدا از موجودی ستارهٔ تلگرام و غیرقابل خرید، برداشت یا انتقال. هر واحد اعتبار معادل یک ستاره از مبلغ پرداختی می‌کاهد.
_Avoid_: `موجودی تلگرام`

**Invitation Code**:
A personal, reusable code identifying the direct inviter. A Customer may register one other Customer’s code once before creating any Order, including a legacy Draft; self-invitation and cycles are invalid.
_Avoid_: `Discount Code`
_Persian equivalent term_: **کد دعوت**
کد اختصاصی و چندبارمصرف معرف دعوت‌کنندهٔ مستقیم. هر مشتری فقط یک بار و پیش از ایجاد هرگونه سفارش می‌تواند کد مشتری دیگری را ثبت کند؛ حتی پیش‌نویس قبلی مانع ثبت است و دعوت از خود یا دعوت حلقه‌ای مجاز نیست.
_Avoid_: `کد تخفیف`

**Invitation Reward**:
A permanent 200-unit Wallet credit to the inviter alone, once per distinct invitee without limit, for the first successful delivery of a settled Order with no prior refund, even at zero. Creation order and later refunds are irrelevant.
_Avoid_: `Cashback`
_Persian equivalent term_: **پاداش دعوت**
اعتبار بدون انقضای ۲۰۰ واحدی فقط برای دعوت‌کننده، یک بار به‌ازای هر مشتری دعوت‌شده و بدون سقف تعداد، با نخستین تحویل موفق سفارش تسویه‌شده و بدون بازپرداخت قبلی، حتی با قیمت قطعی صفر. ترتیب ایجاد سفارش‌ها و بازپرداخت بعدی اثری بر پاداش ندارد.
_Avoid_: `بازگشت وجه`

**Principal Researcher Name**:
The required full name of the lead researcher on a research project, who need not be the Customer. The Customer retains ownership, payment and Revision rights.
_Avoid_: `Student Name`
_Persian equivalent term_: **نام و نام خانوادگی پژوهشگر اصلی**
نام کامل و الزامی پژوهشگر اصلی طرح که لزوماً خود مشتری نیست. مالکیت سفارش، پرداخت و حق بازنگری همچنان با مشتری است.
_Avoid_: `نام دانشجو`

**Other Researcher Names**:
Optional full names of additional researchers on a research project, conferring no Order access.
_Avoid_: `Advisor Names`
_Persian equivalent term_: **نام سایر پژوهشگران**
نام و نام خانوادگی اختیاری سایر پژوهشگران طرح که برای آنان دسترسی به سفارش ایجاد نمی‌کند.
_Avoid_: `نام مشاوران`

**Declaration**:
The terms the Customer accepts separately before creating each Draft, not again when resuming it.
_Avoid_: `Registration`
_Persian equivalent term_: **اقرارنامه**
متنی که مشتری پیش از ایجاد هر پیش‌نویس جداگانه می‌پذیرد و برای ادامهٔ همان پیش‌نویس نیازی به پذیرش دوبارهٔ آن نیست.
_Avoid_: `ثبت‌نام`

**Discount Reservation**:
Exclusive claim on a Discount Code at Quote until Deposit satisfaction, even past expiry. Cancellation before that point releases the code; afterwards it remains spent.
_Avoid_: `Redemption`
_Persian equivalent term_: **رزرو کد تخفیف**
حق انحصاری سفارش بر کد از لحظهٔ قطعی شدن قیمت تا تکمیل پیش‌پرداخت، حتی پس از انقضای کد. لغو پیش از این مرحله کد را آزاد می‌کند؛ پس از آن کد مصرف‌شده باقی می‌ماند.
_Avoid_: `مصرف کد`

**Discount Amount**:
The code percentage of the Base Price rounded up to a whole Star, capped at the Base Price. The Rush surcharge is excluded.
_Avoid_: `Wallet credit`
_Persian equivalent term_: **مبلغ تخفیف**
حاصل اعمال درصد کد بر قیمت پایه با گرد کردن رو به بالا به ستارهٔ کامل، حداکثر تا سقف قیمت پایه. هزینهٔ فوریت مشمول تخفیف نیست.
_Avoid_: `اعتبار کیف پول`

**Discount Expiry**:
The optional instant from which a code cannot be newly reserved, in Tehran time. A date alone includes the entire specified day.
_Avoid_: `Reservation timeout`
_Persian equivalent term_: **انقضای کد تخفیف**
زمان اختیاری پایان امکان رزرو جدید کد به وقت تهران. در صورت تعیین تاریخ بدون ساعت، کد تا پایان همان روز معتبر است.
_Avoid_: `پایان رزرو`

**Wallet Reservation**:
If selected, the maximum available credit up to the discounted price including Rush, held exclusively at Quote and spent upon Deposit satisfaction. Cancellation releases reserved credit or restores spent credit once; a Payment refund alone does neither.
_Avoid_: `undefined`
_Persian equivalent term_: **رزرو اعتبار کیف پول**
در صورت انتخاب کیف پول، بیشترین اعتبار در دسترس تا سقف قیمت پس از تخفیف با احتساب فوریت که هنگام قطعی شدن قیمت برای همان سفارش کنار گذاشته می‌شود و با تکمیل پیش‌پرداخت به مصرف می‌رسد. لغو سفارش اعتبار رزروشده را آزاد یا اعتبار مصرف‌شده را یک بار برمی‌گرداند؛ بازپرداخت به‌تنهایی چنین اثری ندارد.
_Avoid_: `undefined`
