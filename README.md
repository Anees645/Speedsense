# SpendSense v2

**Intelligent Personal Finance Analytics and Decision Support System**

An Advanced Database Management Systems project for exploring personal spending in Pakistani rupees. The app uses manual entries and transparent calculations. You can compare months, try spending cuts and see how long a savings goal could take.

**First run** — open this folder in VS Code. The terminal must be in the folder containing `package.json`. A printable walkthrough is in `SpendSense-v2-Guide.pdf`.

## Upgrading from the first version

1. Keep the original folder. Press Ctrl+C in its terminal and extract the new ZIP into a separate folder.
2. Open the inner `SpendSense-v2` folder that contains `package.json`. Run `npm ci` there.
3. To explore the new sample data, run `npm run demo`. Open the address below. A fresh sample dashboard appears on each demo start.
4. If you already used Atlas, copy your private `.env` from the original folder to this folder and run `npm start` after stopping the demo. Use your existing login. Keep the original `.env` private. The app adds four collections and indexes on startup. The sample loader leaves accounts containing financial data alone.
5. Older manually entered payments remain ordinary expenses. When adding a schedule, choose its **first unpaid date** so you do not count the same expense twice. Mark optional categories under Budgets. You can set a daily minimum in Purchase advisor.

## 1. Try the demo

Use Node.js 24 LTS or another supported LTS version at least 22.13. Run the following commands one at a time.

```sh
node -v
npm -v
npm ci
npm run demo
```

On Windows, select **Command Prompt** from the VS Code terminal menu. If PowerShell blocks the npm script, use `npm.cmd` in place of `npm`. The first install and demo startup need internet. The demo downloads the MongoDB server binary for your computer and starts a local, temporary single-member replica set. Leave the terminal running.

Open [SpendSense](http://127.0.0.1:3000) in your browser. You should see a sample dashboard with your current month selected. The fictional data covers five calendar months including the current one. The figures vary with the date. Use the previous month arrow for a completed month.

**The demo resets on shutdown.** Press Ctrl+C in the terminal to stop it. It ignores the Atlas URI in `.env`, and only demo mode provides automatic access to the sample account. A new account created here is also temporary.

## 2. Keep your data with MongoDB Atlas

1. Stop the demo. From the same folder run `npm run setup` once. It creates a local `.env` with a random JWT signing key. Existing settings are preserved.
2. Open [Atlas](https://cloud.mongodb.com/). You can use an existing cluster. In Database Access, create or select a database user with read and write access to `spendsense`. A database user is separate from an Atlas sign-in and from an in-app user.
3. In Network Access, allow your current public IP. Check this again when moving to campus or using a hotspot.
4. Open the cluster’s **Connect → Drivers** flow and choose **Node.js**. Copy the driver connection string. Replace the username and password placeholders with the database credentials. Percent-encode reserved characters in credentials, for example `@` becomes `%40`. Keep the cluster hostname and options from Atlas.
5. In VS Code, open `.env` and paste the completed URI after `MONGODB_URI=`, all on one line. Leave the generated key in place. The server selects the database `spendsense` explicitly. Save the file.
6. Run `npm start` and open [the app](http://127.0.0.1:3000). Select **Create an account**. Use a dedicated class account for **Load sample data** and an empty account for your own expenses. Loading examples requires an account with no transactions, goals, budgets, bills, wishlist items, saved scenarios or challenges.
7. Add a purchase, stop the server, run `npm start` again, and sign in if needed. Confirm the purchase is still there. Look for the nine collections under `spendsense` in the Atlas data explorer.

An existing local MongoDB replica set also works with its own URI in `.env`. Transactions span multiple documents, so a standalone server is insufficient. The project is configured for local use at 127.0.0.1. It does not publish a website.

## 3. Find your way around

| Screen | What to try |
| --- | --- |
| Overview | Choose a month, switch between daily and cumulative spending, or select a category in the chart legend to see its transactions. |
| Transactions | Add income and expenses. Open a manual entry to edit or delete it. Open linked entries to undo both sides together. Search by shop, description, payment method, tag or category. |
| Insights | Compare categories and inspect unusual purchases. Under Spending habits, see why spending changed, the weekday and weekend averages, frequent merchants, cash and digital shares, purchase sizes and repeated optional purchases. |
| Budgets | Set a total, distribute part of it among categories and create custom categories. Individual limits cannot add up to more than the total. |
| Bills & subscriptions | Add a recurring payment, mark an occurrence paid, or skip it. Expand Payment history to undo the action. |
| Purchase advisor | Check one price at a time. Save a wishlist item with a priority and target date, edit the item if its price changes, then record the purchase. |
| Savings goals | Set a target and monthly plan. Record actual contributions separately. Open the corresponding transaction to reverse a contribution. |
| What-if simulator | Adjust category cuts and select a goal. Save two named scenarios for the same month. Compare them and apply their percentages to the current figures. |
| Challenges | Join a calendar challenge for this month or a previous month. Check badge progress after recording transactions. |

## 4. Explain the database

The browser uses HTML, CSS, JavaScript, Chart.js and Lucide. Express receives JSON requests in Node.js. Mongoose maps the nine schemas to MongoDB. Styles, icons, fonts and charts are served from the local installation. Passwords are hashed with bcrypt. An eight-hour signed JWT is stored in an HttpOnly, SameSite cookie. The server uses the signed user ID to scope reads and writes.

| Collection | Design choice |
| --- | --- |
| `users` | Unique normalized email, password hash, name, PKR currency and daily minimum. Income is summed from the ledger. |
| `categories` | Each account gets starter categories and can add its own. A flag identifies optional spending. A compound index prevents duplicate names per account, ignoring case. |
| `transactions` | Dated income, expense and saving entries with indexed references. Expenses reference a category. Savings reference a goal. A MongoDB JSON Schema validator is installed when the collection is created. |
| `budgets` | One document per user, year and month. Small category limits are embedded because they are edited together. |
| `savingsGoals` | Target, current amount, monthly plan and optional deadline. Completion follows from the saved amount reaching the target. |
| `recurringBills` | One schedule per bill. Paid and skipped dates are embedded in its history. Paid dates refer to an expense. |
| `wishlist` | Each planned item has a category and price. A purchase links it to one expense. |
| `scenarios` | A named month snapshot embeds the original category amounts, reductions and projections. The saved goal name and timeline remain available after later changes. |
| `challenges` | Rules, start and end dates, threshold and badge name. Progress is calculated from recorded activity so corrections take effect. |

A contribution increases the goal balance and inserts one ledger entry inside a MongoDB transaction. The update checks the remaining target in the database. Reversing it reduces the balance and removes the entry together. A savings transfer does not count as an expense. Income less expenses measures cash flow. The advisor uses the expense budget you set. It cannot see your bank balance.

Bill payments and wishlist purchases also use multi-document transactions. Two partial unique indexes prevent a second expense for the same bill occurrence or wishlist item. Removing a linked expense reopens the bill date or restores the planned item in the same transaction. Each update checks the owner. The day of a bill is anchored to its first date, so a monthly payment due on January 31 moves to the last day of February and returns to March 31.

`$setWindowFields` calculates running expense totals by month. `$bucket` groups purchases by price. For challenges, one aggregation groups records by date, category and type. The server evaluates all the user's rules against those groups and the monthly budgets.

The dashboard starts with an indexed `$match` for the user and date range. `$facet` feeds the same records to independent summaries. `$group`, `$sum` and `$lookup` build category totals. A separate branch calculates category averages and population standard deviations over the three preceding calendar months. A second query loads the selected month’s rows for browser filtering. That choice suits personal-scale data. Large datasets would need server-side search and pagination.

### Read-only mongosh demonstration

Leave the demo running. In a second terminal in this folder, run `mongosh "PASTE_THE_LOCAL_DEMO_URI_HERE"`. Replace the text inside the quotes with the complete local URI printed at startup. The port can change. At the mongosh prompt run the following command.

```js
load("database/demo-queries.js")
```

The 13 read-only examples include collections, validation, indexes, category totals, embedded budgets, reconciliation of goals and paid bills, wishlist groups, scenarios, savings badges, running totals and price buckets. Compare the reported amounts to the dashboard. Inspect `IXSCAN`, `totalKeysExamined` and `totalDocsExamined` in the plan. The planner may choose a different strategy for a different dataset. To inspect a dedicated Atlas sample account, connect to that cluster using mongosh and change the example email inside the script locally. Restore the fictional email before packaging.

### Calculation rules

- Amounts use whole PKR. Dates represent a calendar day in Pakistan stored at midnight UTC. Future transactions are rejected.
- Small purchases are expenses of Rs 300 or less. The estimate uses total spending divided by elapsed days, multiplied by the number of days in the month. It needs five expenses and five elapsed days.
- The current month compares against the previous month through the corresponding day, capped at that month’s last day. Historical comparisons use complete months. The trend chart shows the entire previous month for context.
- An unusual expense must exceed both twice its category’s earlier mean and the mean plus two population standard deviations. The baseline needs at least five purchases in that category.
- The simulator rounds each category cut to whole rupees. It divides the remaining goal by the proposed monthly contribution and rounds up to whole months. It assumes the user repeats the same reduction each month. It never records a payment.

### How to demonstrate the six additions

1. **Bills.** Add a monthly subscription for Rs 900 due today. The annual cost at this rate is Rs 10,800. The queue includes unpaid dates through the end of this month and any arrears. Mark paid to create one expense dated today. This action records a payment in the app only. Skipping a date creates no expense. Stopping a schedule prevents dates after this month. Changes to the price apply to open dates and future occurrences. Recorded history keeps its own amount and category.
2. **Purchase advisor.** Try an item price with a monthly budget set. A negative remainder gives **Over budget**. A nonnegative remainder that leaves less than the minimum per day gives **Consider postponing**. Otherwise the label is **Affordable**. The initial minimum is Rs 500. Each price is checked independently for today. Wishlist dates are reminders.
3. **Daily allowance.** Subtract expenses and unpaid bills from the monthly spending budget. Divide by the number of days remaining, including today, and round down. The display shows zero for a shortfall and states the gap separately. Paying an already reserved bill shifts that amount from unpaid to spent. Entering an expense manually for the same payment would duplicate it.
4. **Spending habits.** Under Insights, open Spending habits. The change in purchase count is valued at the previous average. The rest of the change is attributed to the average purchase amount. This is a mathematical breakdown. It cannot infer why the user decided to spend. Weekend averages include Saturday and Sunday, including days with zero expenses. Mark optional categories under Budgets to see descriptions that repeat within them.
5. **Scenarios.** Try 20% less on Rs 8,000 of dining. That saves Rs 1,600, or Rs 19,200 if repeated 12 times. A partial month uses spending recorded so far. Saving preserves the calculation. Reusing a plan applies its percentages to live totals. Neither operation moves money or changes the ledger.
6. **Challenges.** Try three completed no-spend days, a category cap, Rs 10,000 in goal contributions, three months within budget or 20% less spent on purchases up to Rs 300. A no-spend day counts from the first recorded day of that month through yesterday or the closed month-end. It assumes the ledger is complete. Savings and no-spend targets can be earned early. Monthly limits need a closed period, the small-purchase rule needs a positive prior total, and each of the three budget months needs records and a budget. Empty months cannot earn badges. Corrections update the result.

## 5. Check and package

```sh
npm test
npm run submit
```

The tests use an isolated MongoDB replica set, even if an Atlas URI exists. They cover calendar boundaries, estimate thresholds, native validation, login, permissions, budgets, contribution concurrency, reversals, duplicate payments, wishlist purchases, allowance math, spending patterns, saved scenarios, all five challenge types and sample totals. The packaging command creates `SpendSense-v2.zip` and replaces the previous generated ZIP in this folder. It includes the source, tests, lockfile, guide, sample configuration and demonstration queries. It excludes `.env`, `node_modules` and the database. Submit the ZIP plus any course-specific files requested by your teacher. Keep your actual URI and passwords private.

| If you see this | What to check |
| --- | --- |
| `node` or `npm` is not recognized | Install [Node.js LTS](https://nodejs.org/en/download) and reopen VS Code. |
| Cannot find `package.json` | Open the inner SpendSense-v2 folder containing that file. |
| Download fails on first demo run | Check your connection and retry. If MongoDB downloads are blocked, use Atlas with `npm start`. |
| Atlas connection fails | Check cluster availability, the allowed IP, database credentials, reserved characters and the URI. Restart the server after changing `.env`. |
| Port already in use | Stop the earlier server with Ctrl+C. For persistent mode you can change `PORT` in `.env`. |
| Blank charts or no flags | Check the selected month and whether enough transactions exist. Use a separate sample account for the presentation. |

## Source map and references

Start with `server.js`. Account setup is in `src/accounts.js`, schemas in `src/models.js`, routes in `src/routes.js`, and the dashboard pipeline in `src/analytics.js`. The browser entry point is `public/app.js`. The simulator is in `public/planning.js`. The new feature modules in `src` are `bills.js`, `wishlist.js`, `scenarios.js` and `challenges.js`. The browser uses `public/allowance.js` for both the dashboard and the purchase advisor.

[Atlas connection guide](https://www.mongodb.com/docs/atlas/driver-connection/) · [Database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/) · [IP access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/) · [Aggregation facets](https://www.mongodb.com/docs/manual/reference/operator/aggregation/facet/) · [Replica sets](https://www.mongodb.com/docs/manual/replication/)
