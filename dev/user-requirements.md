# User Requirements

- A start-up and online shop.
- Language is Persian.
- Name: `Open Science` or in Persian `اوپن ساینس`.
- This start-up provides research services including thesis and proposal writing to university students.
- Goal for version 1 is a `Telegram Bot` + `Telegram Channel` + `Telegram Support Account` + `Email support` + `Backend on a VPS` + `Database` + `Manager Dashboard` + `Telegram native payments in Stars only`.
- Telegram bot has these features: `فروشگاه` + `سفارش‌های من` + `پشتیبانی` + `اطلاعات کاربری` + `کد دعوت` + `کیف پول`

- To use the bot, user must be a member of the public channel.

## Shop items

1. `نگارش پروپوزال پایان‌نامه`
2. `نگارش پروپوزال طرح تحقیقاتی`

## User flow for `نگارش پروپوزال پایان‌نامه`:

Step-1
- Goal: Reading the declaration and accepting it.
- A declaration appears with this sentence at the end: `متن را خوانده و مفاد آن را می‌پذیرم`. User should press `تایید` button to proceed to the next step.

Step-2
- Goal: User types the name of his university.
- Message: `نام دانشگاه محل تحصیل خود را وارد کنید`

Step-3
- Goal: User chooses his degree.
- Message: `مقطع تحصیلی خود را انتخاب کنید`
- Option-1: `دکتری فوق تخصصی بالینی`
- Option-2: `دکتری تخصصی بالینی`
- Option-3: `دکتری حرفه‌ای`
- Option-4: `PhD`
- Option-5: `کارشناسی ارشد`

Step-4
- Goal: The Customer types their Major as free text. All fields of study are eligible for every listed Degree.
- Message: `نام رشته تحصیلی خود را وارد کنید`

Step-5
- Goal: User types the title of his proposal.
- Message: `عنوان پروپوزال خود را وارد کنید`
- He can edit's it later until the manager accepts the order.

Step-6
- Goal: User chooses the type of the study.
- Message: `نوع مطالعه خود را انتخاب کنید`
- Option-1: `مشاهده‌ای`
- Option-2: `گزارش مورد (Case Report)`
- Option-3: `مجموعه موارد (Case Series)`
- Option-4: `مقطعی (Cross-sectional)`
- Option-5: `مورد-شاهدی (Case-control)`
- Option-6: `هم‌گروهی (Cohort)`
- Option-7: `آزمایشگاهی و پیش‌بالینی`
- Option-8: `مداخله‌ای`
- Option-9: `مروری`
- Option-10: `نوع مطالعه را نمی‌دانم`

Step-7
- Goal: User types the name of the student.
- Message: `نام و نام خانوادگی دانشجو را وارد کنید`

Step-8
- Goal: User types the name of the supervisor(s)
- Message: `نام استاد(ان) راهنما خود را وارد کنید`

Step-9
- Goal: User types the name of the advisor(s)
- Message: `نام استاد(ان) مشاور خود را وارد کنید`
- This one can be empty

Step-10
- Goal: User can types extra details up to 500 words.
- Message: `توضیحات اضافه خود را وارد کنید`
- No file or attachment is allowed.
- This one can be left empty.

Step-11
- User can write discount code.
- This item can be empty.

Step-12
- User sees the price.
- Initial Base Prices by Degree from step 3:
- Option-1: 1000 stars
- Option-2: 900 stars
- Option-3: 800 stars
- Option-4: 800 stars
- Option-5: 700 stars
- There is a `عجله دارم` option that reduces the timespan for proposal from 7 days to 3 days and adds +150 stars to the price.
- If either displayed total changes before selection, show the updated Price Offer and ask the Customer to choose again.
- Selecting a current standard or Rush price fixes the Quote. Later price changes do not affect either half, even before the Deposit is paid.

8. User pays half of the price.
9. After the timespan, user gets a notification `پروپوزال شما آماده است!` then pays the second half of the price.
10. After the payment, files (A `proposal.zip` file which includes `proposal.pdf`, `proposal.docx`, `slides.pdf`, `slides.html`) send to the user.
11. User has a single free revision right for 1 month after recieving the files.
12. If he wants to ask for revision, he can send .docx file or can paste text in the chat with bot. User can edit text or file until the manager confirms the request for revision.
13. Timespan for revision is fixed and is 4 days.
14. If user needs more revisions or if he asks after 1 month period, he will be charged 100 stars.

## User flow for `نگارش پروپوزال طرح تحقیقاتی` :

Step-1
- Goal: Reading the declaration and accepting it.
- A declaration appears with this sentence at the end: `متن را خوانده و مفاد آن را می‌پذیرم`. User should press `تایید` button to proceed to the next step.

Step-2
- Goal: User types the name of the university.
- Message: `نام دانشگاه محل انجام مطالعه را وارد کنید`

Step-3
- Goal: User types the title of the research.
- Message: `عنوان طرح تحقیقاتی را وارد کنید`

Step-4
- Goal: User chooses the type of the study.
- Message: `نوع مطالعه خود را انتخاب کنید`
- Option-1: `مشاهده‌ای`
- Option-2: `گزارش مورد (Case Report)`
- Option-3: `مجموعه موارد (Case Series)`
- Option-4: `مقطعی (Cross-sectional)`
- Option-5: `مورد-شاهدی (Case-control)`
- Option-6: `هم‌گروهی (Cohort)`
- Option-7: `آزمایشگاهی و پیش‌بالینی`
- Option-8: `مداخله‌ای`
- Option-9: `مروری`
- Option-10: `نوع مطالعه را نمی‌دانم`

Step-5
- Goal: User types the name of the main researcher.
- Message: `نام و نام خانوادگی پژوهشگر اصلی را وارد کنید`

Step-6
- Goal: User types the name of the other researcher(s).
- Message: `نام و نام خانوادگی سایر پژوهشگر(ان) را وارد کنید`
- This item can be empty.

Step-7
- Goal: User can types extra details up to 500 words.
- Message: `توضیحات اضافه خود را وارد کنید`
- No file or attachment is allowed.
- This one can be empty.

Step-8
- User can write discount code.
- This item can be empty.
-
Step-9
- User sees the price.Which is 800 stars
- There is a `عجله دارم` option that reduces the timespan for proposal from 7 days to 3 days and adds +150 stars to the price.
- If either displayed total changes before selection, show the updated Price Offer and ask the Customer to choose again.
- Selecting a current standard or Rush price fixes the Quote. Later price changes do not affect either half, even before the Deposit is paid.

8. User pays half of the price.
9. After the timespan, user gets a notification `پروپوزال شما آماده است!` then pays the second half of the price.
10. After the payment, files (A `proposal.zip` file which includes `proposal.pdf`, `proposal.docx`, `slides.pdf`, `slides.html`) send to the user.
11. User has a single free revision right for 1 month after recieving the files.
12. If he wants to ask for revision, he can send .docx file or can paste text in the chat with bot. User can edit text or file until the manager confirms the request for revision.
13. Timespan for revision is fixed and is 4 days.
14. If user needs more revisions or if he asks after 1 month period, he will be charged 100 stars.


- The Manager can view and change prices in the dashboard. Each Degree has an independent Base Price, even when two Degrees start at the same price.

## Discounts

- Manager can generate discount codes in the panel.
- Each code is `one time use` and can have expiration date or not.
- A code can be dedicated to all or some of the products.

## Invitation Code

- Each user gets a invitation code that can give it to his friends.
- For each successful use of his invitation code, he gets 200 stars in his wallet.

