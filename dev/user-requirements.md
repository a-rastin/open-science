# User Requirements

- A start-up and online shop.
- Language is Persian.
- Name: `Open Science` or in Persian `اوپن ساینس`.
- This start-up provides research services including thesis and proposal writing to university students.
- Goal for version 1 is a `Telegram Bot` + `Telegram Channel` + `Telegram Support Account` + `Email support` + `Backend on a VPS` + `Database` + `Manager Dashboard` + `Telegram Native Payment gateway on Gram and Stars`.
- Telegram bot has these features for the version 1: `فروشگاه` + `سفارش‌های من` + `پشتیبانی` + `اطلاعات کاربری`.
- Shop items for the version 1: `نگارش پروپوزال`.
- User flow of `نگارش پروپوزال`:
1.َ. َA declaration appears that user should choose `متن را خوانده و مفاد آن را می‌پذیرم` to proceed to the next step.
2. User writes the name of his university with this message `نام دانشگاه محل تحصیل خود را بنویسید.` .
3. User chooses the degree with this message `لطفا مقطع تحصیلی خود را انتخاب کنید.` (for version 1 add only `دکتری حرفه ای` and `دکتری تخصصی بالینی`).
4. User chooses his major. For `دکتری حرفه‌ای` these options: `پزشکی` or `دندان پزشکی` or `داروسازی`. For `دکتری تخصصی بالینی` these options `بیماری‌های داخلی` or `جراحی عمومی` .
5. User writes the title of his proposal. He can edit's it later until the manager accepts the order.
6. User sees the price: `800` stars for `پروپوزال دکتری‌ حرفه‌ای` and 1000 stars for `پروپوزال تخصصی بالینی`.
7. There is a `عجله دارم` option that reduces the timespan for proposal from 7 days to 3 days and adds +150 stars to the price.
8. User pays half of the price.
9. After the timespan, user gets a notification `پروپوزال شما آماده است!` then pays the second half of the price.
10. After the payment, files (A `proposal.zip` file which includes `proposal.pdf`, `proposal.docx`, `slides.pdf`, `slides.html`) send to the user.
11. User has a single free revision right for 1 month after recieving the files.
12. If he wants to ask for revision, he can send .docx file or can paste text in the chat with bot. User can edit text or file until the manager confirms the request for revision.
13. Timespan for revision is fixed and is 4 days.
14. If user needs more revisions or if he asks after 1 month period, he will be charged 100 stars.
15. Manager can see and change the price of every item in the manger's panel.


