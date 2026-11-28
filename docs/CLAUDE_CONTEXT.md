<!-- Extracted Claude Code Session History -->


## Session: 6e441256-f40f-4b0b-893e-2085b48da72b.jsonl

### USER
I have an Idea and I want us to build a robust platform for this. Now in my area, they do not have access to the MTN Fiber X 5G. I am thinking of getting it and then selling data to them. There would be the one they can purchase data in bits and the one of unlimited that can be capped. The platform should have a dashboard to monitor all the devices connected, a history of their connections, data usage and when their subscription will be exhausted. Basically the plan is 30k monthly but since I am not always at home, I am thinking of selling it to the cybercafe close to me that does not use data and my neighbours I could sell it to. They do not need to know it is MTN Fibre X. We could give it a name. 
What do you think and what is the robust way you believe we can go about it as a top 1% software engineer and architect

### ASSISTANT
I think the idea is workable. Before any code, though, two things could stop it: the legal position and how much the line can actually carry.

## 1. Check these before building

**Legal and terms risk.** MTN's home broadband plans (Fibre X and the 5G home plans) are almost certainly sold for personal use, and their terms usually forbid resale. In Nigeria, reselling internet access to the public also requires an NCC licence (an Internet Service / Value Added Service licence). Giving the service your own brand name is fine. The risk is MTN finding a residential line serving a cybercafe and suspending it, and your customers losing service with it. What I'd do:
- Ask MTN whether they have a business or SME plan that allows sharing. It costs more, but it protects you.
- Look into the NCC licence requirements before you take payment from more than a few neighbours.

**Capacity.** Many "unlimited" 5G plans have a fair-use limit. After a certain amount of data in a month, MTN slows the line down. One cybercafe can use hundreds of GB a month by itself. Find out the real fair-use limit on the ₦30k plan and do the sums:
- If the limit is around 1 TB, the cybercafe plus 10 neighbours each using about 50 GB could hit it by mid-month.
- Your "unlimited" plan has to be speed-capped and capped on volume behind the scenes. Otherwise one heavy user ruins it for everyone.

**Also confirm the product.** Fibre X is MTN's fibre-to-the-home service and is separate from their 5G broadband. If Fibre X isn't available in your area, you're probably looking at the 5G router plan.

## 2. Architecture: don't build the network part yourself

The common mistake is writing your own code to control who gets internet access. That problem is already solved, very reliably, by a standard protocol called RADIUS. Your software should be the business layer on top of it.

```
[MTN 5G router] → [MikroTik router: hotspot + captive portal]
                         │  (RADIUS login + usage records every 5 min)
                         ▼
              [FreeRADIUS] ⇄ [PostgreSQL] ⇄ [Your API + Dashboard]
                                                    │
                                     Paystack/Flutterwave, SMS, WhatsApp
```

- **Hardware:** a MikroTik router (for example the hAP ax² or hEX, about ₦60–120k) behind the MTN router. It shows customers the login page, applies speed limits and counts data per user.
- **Reaching customers:** for the cybercafe and neighbours more than about 30 m away, use a point-to-point wireless link (MikroTik Wireless Wire or Ubiquiti, about ₦80–150k) plus outdoor access points. Plain Wi-Fi through walls won't be reliable.
- **Logging in and enforcement:** FreeRADIUS handles this.
  - **Data bundles:** each customer gets a data allowance. When it runs out, the system disconnects them automatically.
  - **Unlimited plans:** a speed cap (say 5 Mbps) plus a hidden fair-use limit, with speed dropping further after X GB.
  - **Session history and data usage:** these come for free from RADIUS's built-in usage records.
- **Your platform**, which is where the real value is:
  - Plans, subscriptions, top-up vouchers and payment links.
  - An admin dashboard: devices online now, live speed per device, connection history, usage charts, expiry dates, revenue.
  - A customer page: data remaining, expiry date and a top-up button.
  - Automatic alerts at 80% used and 1 day before expiry, by SMS or WhatsApp.
- **Managing it remotely:** 5G connections usually can't accept incoming connections from the internet (the network hides you behind shared addresses, called CGNAT). So the MikroTik keeps a WireGuard VPN connection open to a cheap cloud server (about $5/month) that hosts the dashboard. You can then manage everything from anywhere.
- **Expect power and network outages:** the router keeps letting people in with their last known status if the cloud server is unreachable. Add an inverter or UPS for the equipment, because a NEPA outage would otherwise take your whole business down.

**One important detail:** identify customers by **username or voucher, not by device address (MAC)**. Modern phones change their MAC address on each network, so MAC-based billing breaks. Let each account register 1–3 devices.

## 3. Suggested stack

- **Backend:** Node (NestJS) or FastAPI, with PostgreSQL. FreeRADIUS reads the same database directly, which keeps things simple.
- **Frontend:** React + Vite + Tailwind for the admin dashboard and customer portal.
- **Live dashboard:** the MikroTik's built-in API polled every 30 seconds, with WebSocket updates to the browser.
- **Payments:** Paystack webhooks that activate a subscription automatically, and duplicate payment notifications must never activate it twice.
- **Deployment:** Docker Compose on one server, with backups.

## 4. Phased rollout

1. **Week 0, validation:** confirm MTN's terms and the fair-use limit. Set up the MikroTik hotspot with MikroTik's built-in User Manager, with no custom code yet. Run it with 3 or 4 neighbours for 2 weeks and measure real usage.
2. **MVP:** FreeRADIUS, the database, the admin dashboard, vouchers and manual payments.
3. **v1:** Paystack payments, the customer portal, alerts, and the cybercafe on its own plan with guaranteed bandwidth.
4. **v2:** multiple sites (in case you add a second line later), reports and fault alerts.

Phase 1 costs almost nothing and tells you whether the business works before you invest in software.

If you want, I can scaffold the project next: the database design (plans, subscriptions, devices, sessions, usage), the FreeRADIUS setup and the backend and dashboard structure in this folder. Do you have a brand name in mind?

### USER
I need you to do the research yourself. Also the plan is to sell it to the people in my apartment (it is a 1 story building). Only them. For now, I want them to make payments and then I will update it for them from my own end. For MVP

### ASSISTANT
I've finished the research. Here's what I found and the scaled-down MVP plan.

## What the research shows

### Which ₦30,000 plan to get

MTN has three plans at ₦30,000 a month, and they're very different:

| Plan | Speed | Data limit | Verdict for sharing |
|---|---|---|---|
| **ODU 50Mbps** (router plans page) | Up to 50 Mbps | **No fair-use limit** (MTN's page says "Unlimited data with no FUP") | **Best fit** |
| FibreX Basic | 50 Mbps | No fair-use limit | Great, but you said it isn't available in your area |
| Silver 150GB | Not stated | 150 GB, then 2 GB a day | **Avoid.** 5 flats would use it up in under a week |

The 5G Gold plan (₦40,000) slows to 5 Mbps after 400 GB. "ODU" most likely means an outdoor unit, the antenna-style 5G receiver mounted outside. A news report describes a similar MTN outdoor 5G service, FlyX, at ₦30,000 for 50 Mbps with professional installation, so ask MTN whether FlyX is what the ODU plan runs on.

### Terms and legal

- MTN's terms page for unlimited plans says: *"intended for personal and non-commercial use only"* and *"non-transferable and valid only for the registered device and subscriber."* That page names only the Gold and Diamond plans. I couldn't find any terms page for the ODU plan.
- **None of the MTN pages mention resale, a limit on connected devices, or connecting extra routers.**
- **NCC:** Nigerian law requires a licence to provide communications services. An ISP licence is listed at ₦500,000 for 5 years. NCC doesn't say whether sharing within one building counts as providing a service.

**My read:** sharing with a few flats in your own building is low-risk in practice. To MTN it looks like one busy household. It is still against the spirit of the personal-use terms, so:
- Present it as **cost-sharing among neighbours**, not as an ISP.
- Keep it small.
- Have a fallback plan if MTN ever objects.

When you subscribe, ask MTN directly whether the ODU plan allows connecting your own router. You can also ask whether a Business Broadband plan exists at a similar price.

## MVP scope for your building

Because it's one floor and payments are manual, the setup gets much simpler. **I'd drop FreeRADIUS for now** and have the app control the router directly.

```
MTN ODU / 5G router
        │
MikroTik hAP ax² (~₦80–100k)   ← login page + per-tenant speed caps + data counters
        │            └── 1–2 extra access points if the signal doesn't reach every flat
        │  (WireGuard VPN, so it works while you're away)
Small cloud server ($5/mo)
  └── Your admin dashboard (web app + PostgreSQL)
```

**How it works:**
1. A tenant pays you by bank transfer.
2. You open the dashboard on your phone, from anywhere, and click **"Record payment → Activate plan."**
3. The app tells the MikroTik to create or enable that tenant's login, with:
   - a speed cap for unlimited plans (e.g. 10 Mbps each), or
   - a data allowance for bundle plans (e.g. 20 GB).
4. When the plan expires or the data runs out, the router cuts access automatically, even if the server is offline.
5. Every few minutes the app saves usage and connection data, which feeds the dashboard.

**Dashboard screens:**
- **Overview:** who's online now, live speed per tenant, total line usage, and plans expiring in the next 3 days.
- **Tenants:** each tenant's flat, phone number, devices, current plan, data left and expiry date.
- **Tenant detail:** usage chart, connection history (devices, times, data used), payment history and buttons to activate or extend.
- **Plans:** set prices, speeds, data allowances and durations.
- **Payments log:** manual entries, for your records.

**Design choices that matter:**
- Tenants log in with a **username and password per tenant**, not by phone hardware address (MAC), because phones change those. Each account is limited to 2 or 3 devices.
- **Fair sharing of the line:** each tenant gets an equal share when the line is busy, so no single flat can slow everyone else down.
- **You keep about 30% of the line for yourself.**

**Rough numbers:** 5 flats paying ₦8,000 each for unlimited at 10 Mbps is ₦40,000 a month. That covers your ₦30,000 and gives you free internet plus some profit. The hardware pays for itself in about 3 months.

**Stack:** NestJS (Node) + PostgreSQL for the backend, React + Vite + Tailwind for the dashboard, and MikroTik's built-in REST API. Everything runs with Docker Compose.

Shall I start building it in this folder? I'd begin with:
- the database structure,
- the code that talks to the MikroTik, with a simulated router so you can test before buying hardware,
- the admin dashboard.

Do you have a brand name? If not, I'll use a placeholder you can change later.

**Sources:**
- [MTN Router Plans](https://www.mtn.ng/broadband/router-plans/)
- [MTN FibreX](https://www.mtn.ng/broadband/fibrex/)
- [MTN Unlimited Plans T&C](https://www.mtn.ng/legal/unlimited-plans/)
- [MTN FibreX T&C](https://www.mtn.ng/legal/fibrex-terms-and-conditions/)
- [Okay News: MTN router plans 2026](https://www.okaynews.com/mtn-router-mifi-plans-prices-nigeria/)
- [Legit.ng: MTN router plans](https://www.legit.ng/ask-legit/guides/1711543-all-mtn-broadband-router-plans-prices-how-subscribe-unsubscribe/)
- [NCC licence fees](https://ncc.gov.ng/licence-fees-pricing)
- [NCC Internet Service Provision Licence](https://ncc.gov.ng/sites/default/files/2026-05/Internet-Service-Provision-Licence.pdf)

### USER
We can name is PulseFibre. Why do I need to purchase Mikrotik? Why can't we make use of the MTN fibre directly?

### ASSISTANT
PulseFibre it is. You can use the MTN router directly, but it can't enforce payments by itself. Here's the trade-off.

## What the MTN router can and can't do

MTN's 5G/ODU routers are made for one household. Their settings page usually lets you:
- change the Wi-Fi password,
- see the devices connected right now,
- block or allow devices by their hardware ID (the "MAC address").

What it **can't** do, which is exactly what you asked for:

| You need | MTN router alone |
|---|---|
| Data usage per tenant | ❌ Usually only one total for the whole line |
| Connection history | ❌ Only who's connected *right now* |
| Cutting someone off when their plan ends | ❌ You block them by hand |
| Data bundles (e.g. 20GB then stop) | ❌ Not possible |
| Speed caps so one flat can't hog the line | ❌ Rarely, and unreliably |
| A login per tenant | ❌ One shared Wi-Fi password, which spreads to non-payers |
| Managing it while you're away | ❌ The settings page only works from inside the house. My software can't reach it from outside either, because MTN's network doesn't accept incoming connections (this is called CGNAT) |
| Software that can control it | ❌ No official way; changes happen by hand on its web page |

Blocking by device ID is also weak. Modern phones generate a new one per network, and anyone can change theirs to get round a block.

So the router hands out internet, but it can't measure, bill or enforce. That's the job the MikroTik does. The MTN unit stays as the connection to the internet, and the MikroTik sits behind it and controls who gets access.

## Your options

**Option A: no extra hardware (₦0)**
- PulseFibre becomes a record-keeper: tenants, payments, expiry dates, and WhatsApp/SMS reminders to you and the tenant.
- When someone doesn't renew, you block their phone on the MTN router yourself, and you have to be at home to do it.
- There's no usage data, no bundles and no fair sharing.
- It's fine for proving tenants will pay, but it's not the platform you described.

**Option B: a cheaper gateway router (roughly ₦40–60k)**
- An OpenWrt router (for example GL.iNet) with free login-page and usage-tracking software.
- It works, but it's harder to control from software and has fewer features.

**Option C: MikroTik hAP ax² (roughly ₦80–100k) (recommended)**
- Per-tenant logins, data bundles, speed caps, fair sharing, usage and history.
- Automatic cut-off at expiry, even if the internet or server is down.
- Full remote control through an official interface built for software.

At around ₦8,000 per flat, the MikroTik pays for itself in 2–3 months, so I'd go with it.

## Suggested path

1. Build the PulseFibre app so the router-control part is swappable: "Manual" mode (Option A) now, "MikroTik" mode later, with no rewrite.
2. Launch in manual mode and collect payments for a month.
3. Buy the MikroTik once the money is coming in, then switch modes in settings.

One more thing if you ever get actual FibreX: its terms (clause 5.1) say the MTN fibre box shouldn't be connected to third-party networks without MTN's written consent. Plugging your own router in behind it is normal home use, but it's one more reason to keep this low-key.

Shall I start building PulseFibre this way, manual mode first with MikroTik support built in? I've also saved the project details so I'll remember them next session.

### USER
Alright, let's go for your recommended plan. But when will I hit even and start making profit?

### ASSISTANT
How fast you break even depends on two numbers I don't have yet: **how many flats sign up** and **what you charge**. Here are the figures and scenarios so you can see where you'd land.

## Costs

**One-time setup (on top of the MTN router, which you'd buy for yourself anyway):**

| Item | Approx. cost |
|---|---|
| MikroTik hAP ax² | ₦90,000 |
| Extra access point, only if the Wi-Fi doesn't reach every flat | ₦35,000 |
| Cables and installation bits | ₦10,000 |
| **Total** | **₦100k–135k** (I'll use ₦125k below) |

**Monthly:**

| Item | Approx. cost |
|---|---|
| MTN ODU 50Mbps plan | ₦30,000 |
| Server hosting | ₦0 (Oracle Cloud has a free-forever server that's enough for this) |
| SMS/WhatsApp reminders, misc | ~₦2,000 |
| **Total** | **~₦32,000** |

Hardware prices are rough estimates. Check current Nigerian prices before you buy.

## Scenarios at ₦8,000 per flat (unlimited, capped at 10 Mbps)

| Flats paying | Monthly income | Monthly profit | Months to recover ₦125k | If you count your own ₦30k saved |
|---|---|---|---|---|
| 4 | ₦32,000 | ₦0 | Never | Free internet; ~4 months to recover setup |
| 5 | ₦40,000 | ₦8,000 | ~16 | ~3 months |
| 6 | ₦48,000 | ₦16,000 | ~8 | ~2.7 months |
| 8 | ₦64,000 | ₦32,000 | ~4 | ~2 months |
| 10 | ₦80,000 | ₦48,000 | ~2.6 | ~1.6 months |

A correction to what I said earlier: the "pays for itself in 2–3 months" figure only holds if you count the ₦30k you'd have paid for your own internet as money saved. For pure cash profit, you need **6 or more flats** for a sensible payback.

## What this means in practice

- **Break-even point: 4 flats at ₦8k.** At that point your own internet is free.
- **Real profit starts at 6+ flats.** Charging ₦10k instead moves break-even down to 3 flats, and ₦10k for unlimited is still cheaper than most phone data plans.
- **Limit: about 8–10 flats on 50 Mbps.** Past that, evenings get slow and people stop paying. If you grow beyond that, upgrade to the ₦45k 100 Mbps ODU plan.
- **The cheapest move:** launch in manual mode with no MikroTik and ₦0 setup cost. Collect a month of payments first and buy the MikroTik with tenants' money. You're profitable from month 1 as long as at least 4 flats pay.

I'll also put a **break-even card on the PulseFibre dashboard**. It will show this month's income against the ₦30k line cost, how much of the setup you've recovered, and the projected date you break even.

To set the default plans in the app:
1. How many flats are in the building, and how many do you think will sign up?
2. Are you happy with ₦8k–10k for unlimited? Do you also want a cheaper data bundle, say ₦4,000 for 15GB?

Once you answer, I'll start building.

### USER
Right now, I am looking at 5-6 users. Also, when purchasing the 5G router, I would need to get a powerbank that can carry the router when there is no light. 10k each for unlimited per month isn't bad. What about the subscription that are not unlimited (i.e limited subscription) what's the plan and what do you suggest?

### ASSISTANT
At ₦10k each with 5–6 users, PulseFibre profits from month 1. Below are the limited plans I'd suggest, the backup power you'll need, and the updated numbers.

## 1. Limited plans

Your MTN line has no fair-use limit, so a GB a tenant uses costs you nothing extra. Limited plans exist for two reasons:
- to bring in light users who won't pay ₦10k;
- to make unlimited look like the obvious upgrade for heavy users.

MTN phone data is currently about ₦4,500 for 10GB and ₦7,500 for 20GB a month, so PulseFibre should be clearly cheaper than that.

| Plan | Price | What they get | Who it's for |
|---|---|---|---|
| **Day Pass** | ₦500 | 24 hours unlimited, 5 Mbps, 1 device | Visitors, or someone whose data ran out |
| **Lite** | ₦3,500 | 10GB, 30 days, 5 Mbps, 2 devices | Light users: WhatsApp, browsing |
| **Plus** | ₦6,000 | 25GB, 30 days, 10 Mbps, 2 devices | Moderate users, some YouTube |
| **Unlimited** | ₦10,000 | No data limit, 30 days, 10 Mbps, 3 devices | Streamers, people who work from home |
| **Top-up** | ₦1,500 | +5GB added to Lite or Plus | Buying a bit more before expiry |

**Why these prices:**
- **Plus at ₦6k is a stepping stone to Unlimited.** A Plus user who tops up twice pays ₦9,000, and at that point ₦10k for Unlimited is the sensible choice. That moves people up.
- **Lite costs less than MTN's own 10GB (₦3,500 vs ₦4,500).** That gives tenants a clear reason to switch to you.
- **Lower plans get lower speeds,** which makes Unlimited the plan worth having and protects the line in the evenings.
- **When the data runs out, access stops.** No slow trickle afterwards, which encourages top-ups.

**Two rules to protect your income:**
1. **You need at least 3 Unlimited users to cover the ₦30k line.** If all 6 tenants picked Lite, you'd make only ₦21k and lose money. The app will warn you when income is below the line cost.
2. **Data plans need the MikroTik.** The MTN router can't count data per person, so in manual mode you can only sell **Unlimited and Day Pass**, which are time-based and easy to track by expiry date. Lite, Plus and Top-up switch on once the MikroTik arrives.

## 2. Backup power for the router

A "mini DC UPS" from Jiji or Jumia is the right kind of device. It stays plugged in and switches over instantly when NEPA takes the light. A normal phone power bank won't work, because the router needs 12V, not 5V USB.

| Option | Price (marketplace listings) | Notes |
|---|---|---|
| Kvron 10,400mAh / POE-430P | ₦23k–28k | Basic. Fine for the router alone for a few hours |
| **SKE POE-830P (20,000mAh)** | **₦43k–47k** | **Recommended:** 12V + PoE outputs, enough capacity |
| SKE POE-930P (24,000mAh, LiFePO4) | ₦49k–52k | Longest battery life; the seller claims 8–14 hours on a router |

Before you buy:
- **Read the label on the 5G router's power adapter** (e.g. "12V 2A"). If it's an outdoor unit powered through an ethernet cable (PoE), you need a UPS with **24V PoE** output. The SKE units have this.
- **Plan for the MikroTik too.** It also needs power when it arrives, so get a UPS with **two outputs** (12V + PoE), or both devices go down together.
- **The runtime claims are optimistic.** Roughly: router alone on the 20,000mAh unit is about 5–8 hours; router plus MikroTik is about 3–5 hours. For full-night outages, connect it to the house inverter if there is one.

## 3. Updated figures (5–6 users)

**Monthly costs:** ₦30k line + ~₦2k for reminders = **₦32k**

| Users | Income | Profit/month |
|---|---|---|
| 5 | ₦50k | **₦18k** |
| 6 | ₦60k | **₦28k** |

**Phase 1, manual mode.** The only purchase is the UPS (~₦45k), which you'd need for yourself anyway.
- It pays for itself in **1.5–2.5 months**.
- From then on your internet is free and you make ₦18–28k a month.

**Phase 2, adding the MikroTik.** Total setup reaches about ₦135k, recovered in **5–7.5 months**.
- With 6 users and a few on data plans, that drops to about 4–5 months.
- Counting the ₦30k you would otherwise spend on your own internet, you're ahead within **about 3 months**.

Do these plans and prices work for you? Once you confirm or adjust them, I'll start building PulseFibre in this folder. Prices and limits will be editable from the dashboard later.

**Sources:**
- [NaijaTechGuide: MTN data plans](https://www.naijatechguide.com/mtn-data-plans-in-nigeria-with-prices.html)
- [Finelib: data plan comparison](https://www.finelib.com/knowledge/compare/telecom/data-plans/)
- [Jumia: SKE POE-830P](https://www.jumia.com.ng/generic-ske-poe-830p-mini-dc-ups-poe-router-power-bank-20000mah-for-wifi-router-cctv-393860942.html)
- [Jumia: SKE POE-930P](https://www.jumia.com.ng/generic-ske-poe-930p-lfp-24000mah-18w-mini-dc-ups-420146920.html)
- [Jiji: Kvron mini UPS](https://jiji.ng/ikeja/networking-products/kvron-10-400mah-mini-dc-ups-for-router-5oImyxUjMSx1sADxkLbd7weI.html)
- [Jiji: POE-430P](https://jiji.ng/ikeja/computer-hardware/poe-430p-mini-dc-ups-s4IpcUCoACaYyUo9Uo11o3LW.html)

### USER
what do you think about this idea?

### ASSISTANT
I think it's a good idea, but mostly as a way to get your own internet free and learn the business. On its own it won't make you much money.

## What works in its favour

- **You'd be filling a real gap.** Your neighbours either can't get this service or don't know it exists, and they're paying ₦4,500+ for 10GB of phone data. Unlimited for ₦10k is better value, so it should be easy to sell.
- **Almost no risk to your money.** In phase 1 you spend only the ₦45k on a backup battery, which you'd want anyway. If nobody pays, you still have home internet.
- **The cost doesn't go up as people use more.** The line has no fair-use limit, so each extra tenant up to about 8 is nearly all profit.
- **Your customers are next door.** Selling, collecting payment and fixing problems are all easy.

## The honest downsides

1. **The profit is small.** ₦18–28k a month is pocket money. The real gains are free internet (₦30k a month saved), real customers and operating experience, and the software.
2. **You're often away, and the service only works if the router does.** When it freezes, someone has to restart it. Six paying neighbours with no internet and you out of town is how this kind of business fails.
   - **Fix:** a smart plug or timer that restarts the router every night. Also name one trusted tenant who can press the restart button for you, and give them free internet in return.
3. **Running a business with neighbours can strain relationships.** Late payments, "it's slow", someone sharing their password, a tenant who moves out owing you. It's awkward to cut off someone you greet every morning.
   - **Fix:** strict rules everyone agrees to before they join: pay first, access stops automatically at expiry, no credit. The software handles the cut-off so it isn't personal.
4. **MTN's terms.** Their unlimited-plan terms say "personal and non-commercial use only". Six flats in one building looks like a busy household, so the practical risk is low. The risk isn't zero, though. If MTN cuts you off, everyone loses service.
5. **The landlord.** Tell them. A landlord who finds out later may shut it down; one who's on board may even help (a power socket for the equipment, or mentioning it to new tenants).
6. **Signal and speed.** 5G quality depends on your exact spot. Test speeds at different times of day for a week before you sell to anyone. If evening speeds fall below about 20 Mbps, six users will notice.

## Where the bigger opportunity might be

The software could be worth more than the reselling. Many people across Nigeria share one connection informally: hostel students, compound landlords, small offices, estate WhatsApp groups. Most track it with WhatsApp and memory. A simple, reliable tool for them could become its own product. Build it well for your building first; don't try to make it a SaaS yet.

The catch is that a polished platform is a lot of work for ₦20k a month. It's only worth it if you value the learning, a portfolio piece, or the option to grow. If you just want the money, a spreadsheet and the MTN router's device list would do.

## What I'd do

1. **Week 1:** buy the line and the backup battery. Test signal and speed, and talk to the landlord.
2. **Week 2:** offer it to 2 or 3 neighbours on Unlimited only and collect payment in advance. Meanwhile I build the PulseFibre MVP: tenants, plans, manual payments, expiry tracking, reminders and the break-even card.
3. **Month 2:** if at least 4 people are paying and renewing, buy the MikroTik and switch on data plans, usage tracking and automatic cut-offs.
4. **Month 3+:** decide whether to stay small or turn the platform into a product.

Should I start building the MVP now with the plan list from my last message, or do you want to adjust the prices first?

### USER
Go ahead and start building the MVP. Let's work with all the prices stated. I would start making my research on mikrotik and powerbank sufficiently to carry it. Build a robust platform required. Also when I buy the Microtik, how would you connect it to the platform?

### ASSISTANT
I'm starting the build. First I'll check what's installed on this machine.

### USER
Base directory for this skill: C:\Users\ade.precious\.claude\skills\synced\67ffdab6-9626-4410-b95a-67e89184fa9c_fbeeec50-f028-4bab-8edf-79281f726f08\backend-scaffold

# Backend Scaffolding (Express / Django / FastAPI)

The point of a consistent structure is that any engineer on the team can open any module and know where the validation, the business rule, and the database query live. Every project and every feature module this skill produces follows the same request flow:

```
Node/Express:   route → middleware → controller → service (repository) → model
                                      ↑ Joi validation      ↑ utils/helpers

Django/FastAPI: route/url → middleware → view (or router handler) → service (repository) → model
                                          ↑ serializer/Pydantic       ↑ utils/helpers
```

Each layer has one job:
- **Route** — maps HTTP path + verb to a controller/view, attaches middleware and the validation schema. No logic.
- **Middleware** — cross-cutting: auth, request logging, rate limiting, error handling, validation runner. Reusable across modules.
- **Controller / View** — parses the validated request, calls a service, shapes the HTTP response. Knows HTTP; knows nothing about the database.
- **Service (repository)** — business rules and data access. Knows models; knows nothing about HTTP. Split `service.*` and `repository.*` when queries get non-trivial, otherwise one file is fine.
- **Model** — ORM definitions, associations, model-level validation.
- **Utils / helpers** — pure functions shared across modules (pagination, date, id generation, response envelope).

Keeping HTTP out of services is what makes them testable without a server and reusable from jobs, CLIs, and other services later.

## Workflow

1. **Identify the stack and the scale.** Read `package.json`, `requirements.txt`/`pyproject.toml`, or `manage.py` if the repo exists — match what's there (framework, test runner, package manager, async vs sync). For a new project, use the stack the user named; if they named none, ask once. Match the scale of the ask: a two-endpoint service doesn't need the full tree.
2. **Open the stack's reference file** before creating directories: `references/express.md`, `references/django.md`, or `references/fastapi.md`. Each has the canonical tree, a complete example module (all layers), middleware set, config, and test setup for that stack.
3. **Generate the files in full.** Every layer of at least one real module (`health` plus whatever the user asked for), with validation, an error handler, config loading, and one passing test per layer that has logic. No `// TODO` or `pass` in anything on the request path.
4. **Verify.** With a shell: install deps, run lint/typecheck, run tests, boot the server and hit `/health`. Fix failures before handing over. Without a shell, list the exact commands.
5. **Hand over briefly**: the tree, run/test commands, and the next 2–3 things to add (auth, first real model, migrations).

## Defaults that hold across stacks (and why)

- **Validate at the edge, trust inside.** Joi (Express), serializers (Django/DRF), or Pydantic (FastAPI) run on every request before the controller/view sees it. Services then receive clean, typed input and don't re-check.
- **One error type, one handler.** An `AppError`/`APIException` with `code` + `status`, thrown anywhere, caught once in error middleware/exception handler, rendered as a consistent JSON envelope `{ error: { code, message, details? } }`. Never let ORM or framework errors leak raw.
- **Config from environment, validated at startup.** Joi schema / `pydantic-settings` / `django-environ`; fail fast with a readable message. No `process.env.X` or `os.environ["X"]` scattered through modules.
- **Postgres from day one.** Migrations are part of the scaffold (Sequelize CLI, Django migrations, Alembic). Dev DB via `docker-compose.yml` with a `postgres:16` service.
- **Tests next to the thing they test**, with a DB strategy that's fast and isolated (see each reference file).
- **Modular by feature** (`modules/users/`, `apps/orders/`): adding a feature means adding a folder, not touching five layer directories.
- **Middleware is explicit and ordered.** Register globally in one place (`app.js` / `settings.MIDDLEWARE` / `main.py`) with a comment on why the order matters (e.g. request-id → logger → body parsing → auth → routes → 404 → error handler).

## Adding a module to an existing project

1. Read one existing module end-to-end and copy its shape exactly — naming, which layers it has, how routes are registered, how tests set up the DB.
2. Create the module folder with the same layer files; wire it where siblings are wired (route index, `INSTALLED_APPS` + `urls.py`, router `include`).
3. Generate the migration for any new model.
4. Run the whole suite; don't just test the new module.

## Things to avoid

- Sprawling trees for small asks; ORMs, auth libs, or caching the user didn't ask for (mention them in the handover instead).
- Business logic in controllers/views, or `req`/`request` objects passed into services.
- Raw SQL string interpolation anywhere; use parameterised queries if raw SQL is unavoidable.
- Hard-coded secrets. Ship `.env.example`; document every key.
- Forgetting `.gitignore`, `README.md`, and `docker-compose.yml`.

## Reference files

- `references/express.md` — Node/Express + Joi + Sequelize + Postgres: tree, full example module, middleware set, config, Jest + Supertest setup.
- `references/django.md` — Django + DRF: tree, app layout as route → view → service → model, middleware, settings, pytest-django setup.
- `references/fastapi.md` — FastAPI + SQLAlchemy 2 + Alembic + Pydantic: tree, example module, dependency-based middleware, settings, pytest setup.


ARGUMENTS: Node/Express + Joi + Sequelize + Postgres backend for PulseFibre (internet sharing billing platform)

### USER
Base directory for this skill: C:\Users\ade.precious\.claude\skills\synced\67ffdab6-9626-4410-b95a-67e89184fa9c_fbeeec50-f028-4bab-8edf-79281f726f08\react-vite-scaffold

# React + Vite + Tailwind Scaffolding

A frontend has the same problem a backend has: without a shared structure, every screen becomes a one-off and data fetching leaks into every component. This skill produces apps and features that follow one flow:

```
route → page → feature components → hooks → services (API client) → types
                       ↑ shared ui/ components        ↑ utils/helpers
```

- **Route** (`app/router.tsx`) — maps a path to a page, with layout and auth guards. No logic.
- **Page** (`pages/` or `features/<x>/pages/`) — composes feature components; owns URL params; nothing else.
- **Feature components** (`features/<x>/components/`) — the UI for one domain. May call feature hooks. Never call `fetch`/`axios` directly.
- **Hooks** (`features/<x>/hooks/`) — data fetching and mutations (React Query), derived state, side effects. Thin wrappers over services.
- **Services** (`features/<x>/api.ts`) — the only place that knows URLs and HTTP. Returns typed data; throws typed errors.
- **Types** (`features/<x>/types.ts`) — request/response/domain types, ideally mirroring the backend's validation schemas.
- **Shared** (`components/ui/`, `hooks/`, `lib/`, `utils/`) — domain-free building blocks: Button, Input, Modal, `useDebounce`, `cn()`, date formatting.

Keeping HTTP in `api.ts` and server state in hooks means a component can be tested with a mocked hook and a service can be swapped without touching UI.

## Workflow

1. **Identify scale and what exists.** Read `package.json`, `vite.config.ts`, `tailwind.config.*`, and one existing feature if the repo exists — mirror its conventions (JS vs TS, router, state library, component style, test runner). New project with nothing specified: TypeScript, React Router, React Query, Tailwind, Vitest + Testing Library. A single landing page doesn't need the full tree — match the ask.
2. **Open `references/structure.md`** before creating folders: canonical tree, a complete example feature (all layers), config files, and the API client with auth + error handling.
3. **Generate the files in full.** At least one real feature end-to-end (route → page → component → hook → api → types), the shared `ui/` primitives actually used by it, and a passing test per component with behaviour. No placeholder `<div>TODO</div>` pages on the route table.
4. **Verify.** With a shell: install, `tsc --noEmit`, lint, test, `vite build`. Fix before handing over; otherwise list the commands.
5. **Hand over**: tree, commands, env vars, and the next 2–3 things to add.

## Defaults (and why)

- **Vite + TypeScript** (`strict: true`). Path alias `@/` → `src/` in both `tsconfig` and `vite.config`, so imports don't break when files move.
- **Tailwind** with a small set of design tokens in `tailwind.config` (brand colours, spacing scale, font) rather than arbitrary values sprinkled through JSX. A `cn()` helper (`clsx` + `tailwind-merge`) for conditional classes. Component variants via `class-variance-authority` once a component has more than two visual states — this keeps class strings readable and prevents the "200-character className" problem.
- **React Query** for server state, **URL** for filter/pagination state, **`useState`/`useReducer`** for local UI state. Reach for a global store (Zustand) only for genuinely global client state like auth session or theme — most apps never need Redux.
- **Forms**: `react-hook-form` + `zod` resolver. Share zod schemas with the backend where the stack is TS; otherwise mirror the Joi/Pydantic rules so client and server reject the same inputs.
- **One API client** (`lib/api-client.ts`): base URL from `import.meta.env.VITE_API_URL`, auth header injection, 401 → logout, response envelope unwrapping, and a typed `ApiError` matching the backend's `{ error: { code, message, details } }` shape.
- **Routing** with layouts: a `RootLayout` (nav, toasts), an `AuthLayout` for login/register, and a `ProtectedRoute` wrapper. Lazy-load pages with `React.lazy` so the bundle splits per route.
- **Accessibility is not optional**: semantic elements, labels tied to inputs, focus management in modals, keyboard-operable interactive elements. Testing Library queries by role/label enforce this for free.
- **Tests** with Vitest + Testing Library + MSW for API mocking. Test behaviour (user clicks, sees result), not implementation (state values, hook internals).
- **ESLint** (`typescript-eslint`, `react-hooks`, `jsx-a11y`) + Prettier with the Tailwind class-sorting plugin.

## Adding a feature to an existing project

1. Read one existing feature folder and copy its file set and naming exactly.
2. Create `features/<name>/` with `api.ts`, `types.ts`, `hooks/`, `components/`, `pages/`, `index.ts` (public exports).
3. Register the route(s) in the router; add nav links if there's a nav.
4. Add MSW handlers for the new endpoints so tests and local dev work without the backend.
5. Run the full test suite and `tsc`.

## Things to avoid

- Fetching in `useEffect` with manual loading/error state when React Query is in the project.
- Prop-drilling server data three levels down; the child can call the hook itself (React Query caches it).
- Giant `components/` flat folder with 80 files — that's what `features/` is for.
- Inline arbitrary Tailwind values (`w-[437px]`) when a token exists; `@apply` for everything (defeats the point — reserve it for a handful of true primitives).
- `any` on API responses; `index.ts` barrels that re-export everything (kills tree-shaking); default exports for components (hurts refactoring and auto-import).

## Reference files

- `references/structure.md` — canonical tree, complete example feature (users list + create form), api client, router, Tailwind/Vite/Vitest configs, and MSW setup.


ARGUMENTS: Admin dashboard for PulseFibre (React + Vite + Tailwind + React Query)

### ASSISTANT
Next, configuration and core utilities.

### ASSISTANT
Now the database layer: connection, models and migrations.

### ASSISTANT
Now the network control layer, the part that makes "manual now, MikroTik later" work. Each mode (manual, MikroTik, simulated) has its own controller, and all three expose the same functions.

### ASSISTANT
Now the middleware (request IDs, logging, auth, validation, rate limits, errors):

### ASSISTANT
Now the core business logic, starting with the audit log, settings and notifications:

### ASSISTANT
Next, subscriptions: the rules for buying, scheduling, top-ups, expiry and data use.

### ASSISTANT
Next, the network service. It keeps the router in line with what the database says each tenant should have, and records live sessions and usage.

### ASSISTANT
Now the HTTP modules, starting with auth:

### ASSISTANT
Now plans, payments and subscriptions:

### ASSISTANT
Now the network, notifications, finance and dashboard endpoints:

### ASSISTANT
Now the app wiring, background jobs and server:

### ASSISTANT
Now the environment files, Docker setup and test configuration:

### ASSISTANT
Next, the tests. They cover the money and access rules most carefully, since those are what matter most.

### ASSISTANT
Starting the database and running the backend tests:

### ASSISTANT
Joi rejects `.local` email addresses. I'll relax the domain check, since this is a private admin login.

### ASSISTANT
All 37 backend tests pass. Now the linter and a real boot check:

### ASSISTANT
The API boots, migrates, seeds and runs its jobs with no errors. Now the dashboard. Before building its charts I'll load the charting guidance.

### USER
Base directory for this skill: C:\Users\ADE~1.PRE\AppData\Local\Temp\claude\bundled-skills\2.1.326\d5e79d2a10a85b6afe4a02592c964e70\dataviz

# Data Visualization

A chart is **read by people and executed by you**. This skill turns "make it look
good" into a procedure with checks, so the result is right by construction rather
than by taste.

**The method here is design-system-agnostic.** Nothing in the procedure, the form
heuristic, the six checks, or the mark specs is specific to one product. A design
system supplies a small set of *parameters* (its ramps, a categorical order, a
diverging pair, a status palette, a texture, its surfaces, its filter components);
the method consumes them unchanged. A **validated default palette** is the
reference instance, fully specified in `references/palette.md`. To target your
brand, read that file's structure and substitute its values - touch nothing else.

> The single most important habit: **the color part is computable, so compute it.**
> Never eyeball whether a palette is colorblind-safe - run `scripts/validate_palette.js`.

## The procedure - do these in order

Color comes LAST. Most bad charts pick colors first.

1. **Pick the form.** What is the data's job - magnitude, identity, polarity, a
   single headline, change-over-time? The job picks the chart type, and sometimes
   the answer is *not a chart* (a stat tile or hero number). -> `references/choosing-a-form.md`
2. **Assign color by the job it does.** Categorical (identity), sequential
   (magnitude), diverging (polarity), or status (state) - each has one rule.
   Assign categorical hues in fixed order, never cycled. -> `references/color-formula.md`
3. **VALIDATE the palette - run the script, don't reason about Delta E.**
   `node scripts/validate_palette.js "<hex,hex,...>" --mode light` (relative to
   this skill's base directory - or load it as `<script type="module">` in the
   chart's own page, where it reads
   `data-palette` off `<body>` and logs a `console.table` report). It returns
   pass/fail on the lightness band, chroma floor, adjacent-pair CVD separation,
   the normal-vision floor, and contrast. Fix anything that FAILs before continuing. Re-run for
   `--mode dark` with that mode's surface.
4. **Apply mark specs & spacers.** Thin marks, 4px rounded data-ends anchored to
   the baseline, 2px lines, >=8px markers, a 2px surface gap between fills (stacked
   segments and adjacent bars alike) and a 2px surface ring on overlapping marks,
   selective direct labels. -> `references/marks-and-anatomy.md`
5. **Add the hover layer - by default.** An HTML/SVG chart *is* interactive; ship
   a crosshair+tooltip on line/area and a per-mark hover tooltip on bar/dot/cell.
   The only form that skips it is a bare stat tile with no plot. Hit targets bigger
   than the mark; filters in one row above the charts. -> `references/interaction.md`
6. **Final accessibility pass.** For >= 2 series a legend is always present and <= 4
   are also direct-labeled (a single series needs no legend box - the title names
   it), so identity is never color-alone; a table view exists; dark mode is **selected** - its own
   steps from the same ramps, validated against the dark surface, not an automatic
   flip; texture is available for the CVD/print/forced-colors case.
   One exception to direct name labels: the tall segmented bar (*Figures* in `references/marks-and-anatomy.md`).
7. **Render it and look at it.** The validator checks color, not layout - open or
   screenshot the output and eyeball it for label collisions, geometry, and overflow
   before calling it done.

Then check the result against **`references/anti-patterns.md`** - it is the catalog
of what goes wrong. If your chart matches an entry, it's wrong.

## Non-negotiables (true in every design system)

- **Assign categorical hues in fixed order, never cycled.** A 9th series is never a
  generated hue - it folds into "Other," small multiples, or composite encoding.
- **One axis.** Never a dual-axis chart (two y-scales). Two measures of different
  scale -> two charts, small multiples, or indexed to a common base. *(This is the
  #1 chart mistake - see anti-patterns.)*
- **Color follows the entity, never its rank.** A filter that changes the series
  count must not repaint the survivors.
- **Sequential = one hue, light->dark. Diverging = two hues + a neutral gray
  midpoint.** Never a rainbow; never a hue at the diverging midpoint.
- **Run the validator before shipping any categorical palette.** CVD Delta E >= 8 is the
  target (OKLab ×100); 6-8 is a floor that is legal ONLY with secondary encoding. A
  normal-vision floor below 15 is a hard FAIL - full-color readers can't tell the
  pair apart; re-step it on the adjacent pairlist (secondary encoding does not excuse
  this one); under `--pairs all` cut series or facet instead - see check 4. A contrast WARN
  obligates visible labels or a table view - it is not dismissable.
- **Thin marks; a legend always present for >= 2 series (none for one), with
  selective direct labels (never a number on every point); recessive grid/axes.**
  One exception, legend kept: the tall segmented bar (*Figures* in `references/marks-and-anatomy.md`).
- **Text wears text tokens, never the series color** - values, labels, and legends
  stay in primary/secondary/muted ink; a colored mark beside them carries identity.
- **Status colors are reserved** (good/warning/serious/critical) and never reused
  for "series 4"; they ship with an icon + label, never color alone.

## Plugging in a design system

The method is invariant; only these parameters change per system. The reference
instance - every value filled in - is `references/palette.md`.

| Parameter | What the system provides |
|---|---|
| **Ramps** | the hue scales (named steps) the palette draws from |
| **Categorical theme** | the fixed hue order (a named theme); default + alternates |
| **Sequential hue** | the default single hue for magnitude |
| **Diverging pair** | two warm/cool poles + a neutral midpoint |
| **Status palette** | good / warning / serious / critical - steps distinct from categorical, except that dark-mode good is the series green |
| **Texture fill** | one directional hand-drawn fill, used at 45° / 135° |
| **Surfaces** | light & dark chart-surface colors (the validator needs these) |
| **Filter controls** | date-range & dimension controls (behavioral spec in `interaction.md`) |

To onboard a new system: fill those rows, feed its ramps to the validator, and let
it snap each slot to the nearest passing step. Structure and rules stay as written.

## Reference files

| File | What it answers |
|------|-----------------|
| `references/choosing-a-form.md` | Which chart type / is it even a chart? |
| `references/color-formula.md` | The four jobs, the six checks, snap-to-passing |
| `references/marks-and-anatomy.md` | Mark specs, spacers, labels, figures, hero number |
| `references/interaction.md` | Tooltips & hover, filters & time ranges |
| `references/components.md` | The pieces a chart is made of - build each in plain HTML |
| `references/anti-patterns.md` | **What goes wrong - check every chart against this** |
| `references/palette.md` | **The reference palette instance** - every parameter, filled in; swap for your brand's |
| `scripts/validate_palette.js` | Runnable six-checks validator (run it; don't eyeball) |


## User Request

Small React+Tailwind admin dashboard: daily data usage bar chart per tenant, revenue vs monthly cost bars for 6 months, stat tiles, usage meter (data used of cap). Light+dark.

### ASSISTANT
I'll scaffold the frontend now. Chart colours will come from a validated palette, with light and dark modes.

### ASSISTANT
Next, the frontend config, design tokens and shared building blocks:

### ASSISTANT
Now the shared UI components (buttons, form fields, cards, dialogs, status badges):

### ASSISTANT
Now the chart pieces: stat tiles, the data-used meter and a bar chart with hover tooltips and a table view.

### ASSISTANT
Now the features. Auth first:

### ASSISTANT
Now the data hooks for each feature:

### ASSISTANT
Now the app shell and navigation. It's built mobile-first, since you'll mostly manage this from your phone while you're away.

### ASSISTANT
Now the key screen, the "Record payment" form:

### ASSISTANT
Now the Overview page:

### ASSISTANT
Now the Tenants list and the Add tenant form:

### ASSISTANT
Now the tenant detail page:

### ASSISTANT
Now the Payments, Router tasks, Plans and Money pages:

### ASSISTANT
Now the router, app entry point and tests:

### ASSISTANT
Now the type-check and tests:

### ASSISTANT
Both apps build. Backend: 37 tests pass. Frontend: type-check clean, 5 tests pass. Now an end-to-end check through the dashboard's dev server, then the deployment files and the MikroTik guide.

### ASSISTANT
Next I'll build the production images in the background to check them, and write the docs meanwhile.

### ASSISTANT
I've cleared the demo data from the local database. Now I'm waiting for the Docker image build to finish.

### ASSISTANT
The PulseFibre MVP is built and working on this machine. Backend: 37 tests pass. Dashboard: 5 tests pass, type-check clean. Both production Docker images build. A full run-through also worked on the local servers: I added a tenant, recorded a payment, and the plan activated, the simulated router granted access, the dashboard figures updated and a WhatsApp receipt link was created.

It is not online yet. Deploying to a cloud server is the next step; the guide is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## What you can do with it

- **Tenants:** add each person with their flat, WhatsApp number and devices. Each tenant gets their own Wi-Fi login.
- **Record payment:** pick a plan (the price fills in automatically), record the transfer reference, then send a receipt on WhatsApp in one tap.
  - If someone renews early, the new plan queues after the current one, so they lose no days.
  - The same transfer reference can't be recorded twice.
- **Automatic expiry:** plans end on time and queued renewals start by themselves. Reminders are created for plans expiring within 24 hours, data that's 80% used, and plans that have expired, each with a WhatsApp message ready to send.
- **Router tasks (manual mode):** while you only have the MTN router, each payment or expiry gives you a step-by-step "Allow/Block these devices" checklist to tick off.
- **Monitoring:** online now, connection history, daily data use, and data used versus each plan's limit. This needs the MikroTik; in manual mode those panels show as unavailable.
- **Money page:** revenue against the ₦32,000 monthly running cost, setup costs paid back, and a break-even date projected from your average profit over the last three months.
- **Plans page:** all five plans at the prices we agreed. Lite, Plus and Top-up are locked in manual mode with a clear reason, because the MTN router can't count data per person.

## How the MikroTik connects

The app was built for this switch from the start, so nothing gets rebuilt:

1. Plug the MTN router into the MikroTik. The MikroTik broadcasts the PulseFibre Wi-Fi and shows tenants a login page.
2. MTN doesn't allow incoming connections, so the MikroTik opens an encrypted tunnel (WireGuard) **out** to your cloud server. The app then reaches the router back through that tunnel.
3. You change three settings on the server and restart. Within 5 minutes the app sets up every tenant on the router with the right speed, device limit and data cap.
4. The router then enforces data caps by itself, even if the server is down. A small backup script on the router also cuts people off at expiry if the server can't be reached.

The full copy-paste router setup and a checklist are in [docs/MIKROTIK.md](docs/MIKROTIK.md).

**One thing to check when the MikroTik arrives:** I wrote the data counting from my understanding of how MikroTik reports usage, and I couldn't test it without the hardware. In the first week, compare one tenant's usage in PulseFibre with what the router shows. If the numbers look doubled, it's a one-function fix.

## To try it locally

1. Run `docker compose up -d` in this folder.
2. Run `npm run dev` in both [backend/](backend/) and [frontend/](frontend/).
3. Open http://localhost:5173 and sign in with `admin@pulsefibre.local` / `ChangeMe-Pulse2026`.

It's currently in **simulated** mode so you can see live sessions and usage charts. Set `NETWORK_MODE=manual` for launch.

## Your next steps

1. Get a cloud server and a domain, then follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Oracle Cloud's free tier costs ₦0.
2. On the Money page, add your UPS as a setup expense and fill in how tenants pay you (bank, account number, name).
3. Add your tenants and start recording payments.

The folder isn't a git repository yet. I can set that up and push it to GitHub when you're ready to deploy.

### USER
<ide_opened_file>The user opened the file c:\Users\ade.precious\Documents\Internet Saas\frontend\index.html in the IDE. This may or may not be related to the current task.</ide_opened_file>
spin it up so I can see

### ASSISTANT
Both servers are up. The database is empty, so I'll add 5 demo tenants and payments so the screens have something to show. You can wipe them later.

### ASSISTANT
PulseFibre is running and I've opened it in your browser at **http://localhost:5173**.

**Sign in with:** `admin@pulsefibre.local` / `ChangeMe-Pulse2026`

It's in simulated mode, so a fake router generates traffic. The demo data I added:
- **5 tenants**, all named "Demo …", in Flats 1–5: three on Unlimited, one on Plus, one on Lite. All five payments are recorded, which makes ₦39,500 this month against the ₦32,000 running cost.
- **A ₦45,000 UPS** as a setup expense, so the break-even card has something to show.
- **A placeholder in "How tenants pay you"** on the Money page. Replace it with your real bank details.

Things to try:
- **Overview:** revenue against running cost, the break-even card, reminders with WhatsApp buttons, and who's connected right now. Live sessions and usage fill in over the next few minutes; press **Refresh from router** to update sooner.
- **Tenants → open one:** record a payment (try renewing someone on Unlimited, which queues after their current plan), show their Wi-Fi login, add a device, and see the usage chart and connection history.
- **Plans:** change a price or speed.
- **Money:** add expenses and change the monthly costs.
- **Theme:** switch light or dark at the bottom of the menu.

Both servers keep running in the background until you tell me to stop them. To wipe the demo data, ask me or run `node src/db/cli.js undo`, then `node src/db/cli.js migrate`, then `node src/db/cli.js seed`, all inside `backend`.

### USER
this is really good. Also I have this idea:  since the tenants know power isn't 24/7, we could configure the platform to also sell data-capped plans (e.g., 5GB, 10GB, 20GB) with generous expiry windows rather than strict 24-hour time passes only that way, they never feel cheated if the battery runs down before you turn on the generator.
Do you get?

### ASSISTANT
Yes, I get it. You'd sell **data, not time**. A tenant who buys 10GB keeps it until it's used up, so hours without power don't cost them anything. It's a good idea, and it matches how people in the building actually experience the service.

## Where it works

- **No one feels cheated.** With a 24-hour pass, 6 hours without light means 6 hours paid for and lost. With a data bundle, nothing is lost.
- **It suits light users.** Many tenants only need WhatsApp and some browsing. A 5GB bundle that lasts them 6 weeks is easier to say yes to than ₦10,000 a month.
- **It costs you nothing extra.** Your line has no fair-use limit, so data a tenant hasn't used yet doesn't cost you anything.

## Things to get right

1. **It needs the MikroTik.** The MTN router can't count data per person, so these bundles stay locked until the MikroTik is in, like Lite and Plus today. The platform already supports them; they unlock automatically.
2. **Expiry should be long but not endless.** I'd use 60 to 90 days. With no expiry at all, someone could buy 5GB once and use it for a year, which hurts your monthly income. Long expiries are generous, and you still get regular renewals.
3. **Keep Unlimited clearly the better deal for heavy users.** The 20GB price should make ₦10,000 Unlimited look attractive.

## Suggested bundles

They would replace Lite and Plus, which are currently 30 days:

| Bundle | Price | Validity | Per GB |
|---|---|---|---|
| 5GB | ₦2,000 | 60 days | ₦400 |
| 10GB | ₦3,500 | 60 days | ₦350 |
| 20GB | ₦6,000 | 90 days | ₦300 |
| Top-up 5GB | ₦1,500 | keeps current expiry | ₦300 |

For comparison, MTN phone data is about ₦450/GB, so every bundle is still cheaper.

## The same fairness for Unlimited and Day Pass: outage credit

Time-based plans have the same problem. An Unlimited user also loses days when the power is off. The fix is **outage credit**: when the internet is down, active time-based plans get that time added back.

- **Manual mode (now):** you log the outage on the dashboard, for example "No light 6pm–10pm". Everyone on Unlimited or Day Pass automatically gets 4 hours added, and you can send a WhatsApp message saying so.
- **MikroTik mode:** the platform notices when the router goes offline, either through its regular check-ins or by missing them, and adds the time back without you doing anything.

This works **today, without the MikroTik**, so it helps your launch tenants immediately.

## What I'd build

1. **Create and delete plans from the dashboard.** You can only edit the existing five today. Then I'd set up the 5/10/20GB bundles.
2. **Outage credit:** an outage log, automatic extension of time-based plans, and a WhatsApp notice to affected tenants.

Should I build both, or just the bundles for now?

### USER
you don't need to delete the existing ones. You can just categorize them and include this in it too. When the tenants want to purchase, they can choose whichever one they want to make use of. I would get the MikroTik and also a 1x SKE POE-930P-LFP (24,000mAh) alongside

### ASSISTANT
Got it: keep every plan, group them into categories, and add the long-expiry bundles as a new category. I'll check the power numbers on that UPS against the MikroTik at the same time.

### ASSISTANT
The MikroTik and UPS figures are useful, and there's one power issue to raise (below). First, the code changes.

### ASSISTANT
Now the API: a category on each plan, plus creating new plans from the dashboard:

### ASSISTANT
Now tests for the new bundles and creating plans:

### ASSISTANT
Backend: 39 tests pass. Now the dashboard: grouped plan picker, grouped Plans page and a "New plan" form.

### ASSISTANT
Now the Plans page, grouped by category with a "New plan" button:

### ASSISTANT
All tests pass. The running server reloaded itself when the files changed. Checking that the new plans are live in your dashboard:

### ASSISTANT
The plans are now grouped into four categories, and I kept all your existing ones. The three Flexi bundles are added and already live in your open dashboard; refresh the page to see them.

| Category | Plans |
|---|---|
| **Time passes** (no data limit for a set time) | Day Pass ₦500 · Unlimited ₦10,000 |
| **Monthly data** (allowance for 30 days) | Lite 10GB ₦3,500 · Plus 25GB ₦6,000 |
| **Flexi bundles** (long expiry, power cuts don't waste them) | 5GB ₦2,000 (60 days) · 10GB ₦3,500 (60 days) · 20GB ₦6,000 (90 days) |
| **Top-ups** | +5GB ₦1,500, works on any data plan or Flexi bundle |

- **Recording a payment:** the plan picker is grouped under these headings with a one-line explanation of each, so tenants can choose whatever suits them.
- **Plans page:** grouped the same way, and each data plan shows its price per GB. There's also a **New plan** button, so you can add something like "Flexi 50GB" or a weekly pass yourself.

Monthly data, Flexi bundles and top-ups are greyed out until the MikroTik is connected, because the MTN router can't count data per person. They switch on automatically when you change to MikroTik mode. All tests still pass (39 backend, 5 dashboard).

## One problem with the UPS

The SKE POE-930P-LFP is a good choice for the **MikroTik**, but it probably can't run the **MikroTik and the MTN unit together**.

- **Output limit:** I couldn't find an official spec sheet for the 930P. Its sibling, the 830P-LFP, has an **18W maximum output** in total, shared by all its ports. Expect about the same.
- **MikroTik hAP ax²:** draws up to **12W** with nothing plugged into its USB or PoE-out ports (27W only if it's powering other devices). It accepts **12–28V** on its power jack, so the UPS's 12V DC output works.
- **MTN 5G/ODU unit:** I don't know its power draw. Outdoor units often need 12–24W on their own, and some use a 48V PoE adapter, which this UPS can't supply.

Before you buy, read the label on the MTN unit's power adapter (e.g. "12V 2A" means up to 24W).
- **If it says 12V and 1A or less:** one 930P might just carry both, at roughly 3 hours of runtime.
- **If it's higher, or 48V:** get a second UPS just for the MTN unit, or connect the MTN unit to the house inverter. If the MTN unit loses power, the MikroTik staying up doesn't help.

Rough runtime for the MikroTik alone on the 930P: **6–10 hours**. I'm assuming about 65Wh usable from the battery and a real draw of 6–10W.

When you buy both, add them on the **Money** page as *Setup* expenses so the break-even card counts them.

Earlier I suggested **outage credit**: automatically adding back time to Unlimited and Day Pass users after a power cut. It would make the time passes as fair as the Flexi bundles, and it works without the MikroTik. Should I build it next?

**Sources:**
- [MikroTik hAP ax² manual](https://help.mikrotik.com/docs/spaces/UM/pages/141197388/hAP+ax2)
- [MikroTik product comparison](https://mikrotik.com/products/compare/C52iG-5HaxD2HaxD-TC+C53UiGplus5HPaxD2HPaxD+L41G-2axD)
- [SKE POE-830P-LFP listing](https://www.alibaba.com/product-introduction/SKE-UPS-POE-830P-LFP-DC_1601002364662.html)
- [SKE POE-830P-LFP manual](https://manuals.plus/ae/1005009776111096)

### USER
at 6 users, when will i get into profit?

### ASSISTANT
With 6 users, you make money from the first month in every likely scenario. When you've paid back the equipment depends on how many of the 6 choose Unlimited over the cheaper Flexi bundles.

**Assumptions** (hardware prices are estimates):
- Running cost: **₦32,000/month** (₦30,000 line + ~₦2,000 for reminders and extras)
- Equipment: SKE POE-930P-LFP about ₦50,000, plus MikroTik hAP ax² about ₦90,000, so **₦140,000**

## The three likely scenarios

| Plan mix of the 6 | Income/month | Profit/month | Equipment paid back | In profit from |
|---|---|---|---|---|
| **A. All 6 on Unlimited** | ₦60,000 | ₦28,000 | 5 months | **Month 6** |
| **B. 3 Unlimited, 1 Plus, 2 light Flexi users** (~₦3,500/month each) | ₦43,000 | ₦11,000 | 13 months | **Month 14** |
| **C. 2 Unlimited, 4 light Flexi/Lite users** | ₦34,000 | ₦2,000 | 70 months | Effectively never |

If you also count the ₦30,000/month you'd otherwise pay for your own internet, all three pay back fast: **A ~2.5 months, B ~3.5 months, C ~4.5 months**.

## What this means for you

1. **Unlimited users pay for everything.** Each one adds ₦10,000 a month, while a light Flexi user adds about ₦2,000–3,500. Aim for **at least 4 of the 6 on Unlimited**.
2. **Before the MikroTik, everyone is in scenario A.** In manual mode only Unlimited and Day Pass can be sold. That gives you about ₦28,000 a month from the start:
   - the UPS is paid for in **about 2 months**,
   - then buy the MikroTik with tenants' money. Total payback is about **5 months, so you're in pure profit from month 6**.
3. **Present Flexi bundles as the option for light users,** not as a cheaper alternative to Unlimited. Anyone using more than about 20GB a month is better off on Unlimited at ₦10,000, so make that point when you sell it.
4. **If you need a second UPS for the MTN unit** (about ₦45,000), add about 1.5 months to scenario A and about 4 months to scenario B.

You don't need to work this out by hand once you start: the dashboard tracks it live. Record your UPS and MikroTik on the **Money** page as Setup expenses. The **Break-even** card then shows how much is paid back and the projected profit month from your real payments, so you'll know whether you're nearer scenario A or B within the first month.

### USER
let me see what the login portal and user dashboard looks like.

### ASSISTANT
You can see two of the three right now. The **admin login and dashboard** are what you've been using. The **tenant side doesn't exist yet**:

- **Wi-Fi login page:** the screen a phone shows when it joins PulseFibre Wi-Fi.
- **Tenant dashboard:** where tenants check their own data left and expiry date.

I'll build both now and open them for you.

### ASSISTANT
First, a security boundary: tenant logins must never be able to use admin endpoints.

### ASSISTANT
Now the tenant portal API:

### ASSISTANT
A test of the security rules: a tenant's token must not open admin pages, and resetting a password signs the tenant out.

### ASSISTANT
43 backend tests pass. Now the tenant dashboard screens:

### ASSISTANT
Now the tenant dashboard itself:

### ASSISTANT
Now a field on the Money page for your WhatsApp number, which the tenants' "Buy" buttons message:

### ASSISTANT
Now the Wi-Fi login page. This is a set of small HTML files that live on the MikroTik and use its built-in placeholders, so they work even before a tenant is logged in.

### ASSISTANT
Now a preview script, so you can see the router pages without a router:

### ASSISTANT
The pages render correctly. Next I'll set your demo WhatsApp number and get a demo tenant's login so you can sign in as them:

### ASSISTANT
Everything works. I'll add the router upload steps to the MikroTik guide, then open both sets of pages for you.

### ASSISTANT
The tenant side didn't exist before, so I built it, and two new browser tabs are open showing it. Backend tests (43) and dashboard tests (5) pass, including new security checks.

## 1. Wi-Fi login page (the screen a phone shows when it joins PulseFibre Wi-Fi)

Opened as a local preview file, since the real page lives on the MikroTik. Other states to look at in the same folder, [hotspot/.preview/](hotspot/.preview/):

| File | What it shows |
|---|---|
| `login-error.html` | Wrong password |
| `alogin.html` | "You're connected" |
| `status-data.html` | A Flexi 20GB user: **13.6 GB left**, a usage bar, and a "My account" button |
| `status-unlimited.html` | The same screen for an Unlimited user |
| `logout.html` | Signed out |

The page carries the PulseFibre branding, follows the phone's light or dark setting, and lists your plans for people who aren't connected yet. It contains nothing that mentions MTN.

## 2. Tenant dashboard: http://localhost:5173/my/login

Sign in as a demo tenant: username **`flat-3-demo`**, password **`zucrt4pj`**. This is the Plus plan tenant, so you'll see data left, a usage chart and recent connections. Tenants can see:
- **Their plan at a glance:** data left (or time left for Unlimited), the expiry date, and any renewal already queued.
- **Their data use over 14 days**, their recent connections and their payment history.
- **All plans, grouped by category, each with a "Buy on WhatsApp" button.** It opens WhatsApp to your number with a message already filled in, for example *"I'd like to buy PulseFibre Flexi 10GB (₦3,500). I'm sending the transfer now."* You then record the payment as usual.
- **Your payment instructions** and a "Need help?" WhatsApp button.

Tenants use the same username and password as on the Wi-Fi login page. They can only view their own account and can't change anything. If you reset a tenant's password, they're signed out of the portal.

## What changed on your side

- **Money page:** a new **"Your WhatsApp number"** field. The tenants' Buy and Help buttons message this number. I set it to `08000000000` as a placeholder, so put your real number in.
- **Admin login:** your admin session in the browser will ask you to sign in again once, because admin logins are now marked so a tenant's login can never open admin pages.
- **Router setup:** [docs/MIKROTIK.md](docs/MIKROTIK.md) now covers uploading these pages to the MikroTik. It also lets tenants reach the portal and WhatsApp when their plan has run out, so they can renew.

### USER
<ide_opened_file>The user opened the file c:\Users\ade.precious\Documents\Internet Saas\docs\MIKROTIK.md in the IDE. This may or may not be related to the current task.</ide_opened_file>
So they make transfer to the account on their portal right?

### ASSISTANT
Not quite. Tenants don't pay inside the portal; the money moves in their own banking app. Here's how it works today:

1. **The tenant opens their portal**, picks a plan and sees **your bank details** under "How to pay" (from the Money page).
2. **They transfer from their bank app** (GTBank, Opay, Moniepoint and so on) to your account, like any normal transfer.
3. **They tap "Buy on WhatsApp"**, which sends you *"I'd like to buy Flexi 10GB (₦3,500). I'm sending the transfer now."* They attach the receipt.
4. **You check your bank alert**, open their page on the dashboard and choose **Record payment**. Their plan switches on and you send the WhatsApp receipt.

So PulseFibre never touches the money. It shows them where to pay, and you confirm it. That's the manual setup you asked for in the MVP, and it's safe: no payment provider and no fees.

**The catch is that nothing happens until you confirm.** If you're busy or travelling, a tenant who paid at 9pm might wait until morning.

## Automatic option for later

A payment provider such as **Paystack** or **Flutterwave** can give each tenant their own **dedicated account number**:
- When the tenant transfers to it, the provider tells PulseFibre instantly.
- The app matches the payment to that tenant, activates the plan and sends the receipt. You do nothing.
- Your money settles into your normal bank account.

Trade-offs:
- **Fees:** the provider takes a small fee on each payment, so check their current pricing.
- **Registration:** you need a registered business, at least a business name with the CAC, to open the account.
- **Building it:** about a day of work. The platform is already structured for it, since it would record the payment and activate the plan just as you do by hand.

I'd stay manual while you have 5–6 tenants and switch to automatic once you're away often or the building grows. Want me to add it to the plan?

### USER
yes i get but the account to send the money to is not listed. Should I give you the bank details?

### ASSISTANT
No need to send them to me. It's better that you enter them yourself, so your account details stay in your own system and not in our chat.

1. Open the admin dashboard → **Money** → the **"How tenants pay you"** card.
2. Replace the placeholder text I put there with your real details, for example:
   *Transfer to GTBank 0123456789 (Your Name), then send the receipt on WhatsApp.*
3. Put your real WhatsApp number in the field below it, replacing the `08000000000` placeholder.
4. Click **Save**.

Refresh the tenant portal and your details appear under **"How to pay"**. They're also added automatically to every renewal reminder sent on WhatsApp.

I can also replace the single text box with separate **Bank**, **Account number** and **Account name** fields. The portal would then show them as a clean payment card with a **"Copy account number"** button, so tenants can paste it straight into their bank app with no typing mistakes. It's a small change. Want me to do it?

### USER
so with this architecture, explain how it works from tenant perspective, guest/visitor perspective and pulsefibre admin perspective

### ASSISTANT
Here's how PulseFibre works for each of the three, as built today. Where it matters, I've split it into **now** (manual mode, MTN router only) and **after the MikroTik**.

## 1. Tenant (someone living in the building)

**Joining**
1. They tell you they want PulseFibre. You add them on the dashboard, and PulseFibre creates their **username and password** (for example `flat-2-ada` / `zucrt4pj`).
2. You send them those details on WhatsApp.

**Buying a plan**
1. They open the **tenant portal** (`/my`) on their phone and sign in.
2. They browse the plans by category: Time passes, Monthly data, Flexi bundles, Top-ups.
3. They transfer the money **from their own bank app** to the account shown under "How to pay".
4. They tap **"Buy on WhatsApp"**, which messages you which plan they paid for, and they attach the receipt.
5. You confirm and record it. They get a **WhatsApp receipt** saying they're connected until a given date.

**Getting online**

| | Now (manual mode) | After the MikroTik |
|---|---|---|
| How they connect | Join the Wi-Fi with the shared password. Only devices whose MAC address you've allowed on the MTN router can join | Join *PulseFibre* Wi-Fi; a **branded login page** appears and they sign in once per device |
| Number of devices | However many you allow | Limited by their plan (1–3 at once) |
| Speed | Whatever the line gives | Capped by their plan (5 or 10 Mbps) |

**Day to day**
- **Status page (MikroTik):** data left, time online, download and upload.
- **Portal:** plan, data left or days left, a 14-day usage chart, recent connections and payments.
- **Reminders:** WhatsApp messages when the plan has about 24 hours left, when 80% of the data is used, and when it expires or the data runs out.
- **Renewing early** queues the new plan after the current one, so they lose no days.
- **When the plan ends,** access stops automatically. They can still open the portal and WhatsApp to renew.

## 2. Guest or visitor

**This isn't fully built yet.** There's no separate guest flow; a visitor is handled like a short-term tenant:

1. The visitor, or their host, asks you for access.
2. You add them as a tenant (for example, flat "Flat 3 – Guest") and record a **Day Pass** (₦500, 24 hours, 1 device).
3. You send them the login; they connect and are cut off after 24 hours.

It works, but it's clumsy: you have to create an account for every visitor.

**What I'd build for guests (after the MikroTik): vouchers.**
- You print or WhatsApp a batch of **one-time codes**, such as `PF-7K3M`, each worth a Day Pass.
- A host buys a few codes and hands them to visitors.
- The visitor enters the code on the Wi-Fi login page and gets 24 hours on one device. No account or registration is needed.
- Each code works once. The dashboard shows which codes were used, when, and how much data they used.

## 3. You (PulseFibre admin)

**One-time setup**
1. On **Money**: your bank details, your WhatsApp number, and equipment costs (UPS, MikroTik).
2. On **Plans**: adjust prices, or create new plans if you want.
3. On **Tenants**: add each tenant, plus their devices while in manual mode.

**When a tenant pays**
1. Your bank alert arrives, and their WhatsApp message arrives with the receipt.
2. On the dashboard, open their page → **Record payment** → pick the plan and enter the transfer reference.
3. PulseFibre then:
   - activates the plan, or queues it after the current one;
   - **now:** creates an **"Allow these devices" task**, which you do on the MTN router and tick off;
   - **with the MikroTik:** configures the router itself, with no task for you;
   - offers a **"Send receipt on WhatsApp"** button.

**Automatic in the background**
- **Every minute:** expires finished plans and starts queued renewals.
- **Every 2 minutes (MikroTik):** reads each tenant's data use and cuts them off when their data runs out.
- **Every 5 minutes:** re-checks the router against the records, retrying anything that failed earlier.
- **Every 15 minutes:** creates reminders, each with a WhatsApp message ready for you to send.
- **Nightly (once deployed):** backs up the database.

**What you check, from anywhere**
- **Overview:** revenue this month against the ₦32k running cost, who's online, plans expiring in the next 3 days (and whether they've renewed), reminders to send, and whether the router is healthy.
- **Tenant page:** their plan, data used, devices, connection history and payments. You can also suspend, reactivate, cancel a plan or reset their password.
- **Money:** monthly revenue, and the break-even card showing what's paid back and when you'll be in profit.
- **Router tasks (manual mode):** your allow/block checklist.

## Gaps today

1. **Guests:** vouchers aren't built yet.
2. **Payments:** they need you to confirm before a plan starts. Automatic payments (Paystack or Flutterwave) are the fix.
3. **Fairness for time passes:** the outage credit we discussed isn't built yet.

Would you like me to build vouchers for guests next, or one of the other two?

### USER
So my concern now is that when they initially try to connect to the PulseFibre network which will be opened for all to connect but will not have internet accessibility until you have paid for subscription. How does the connection work for them?

### ASSISTANT
Yes, that's exactly what the MikroTik hotspot is for. It's how hotel and airport Wi-Fi works: anyone can join the network, but nothing loads until they sign in. **It only works once the MikroTik is in.** The MTN router can't do it, so in manual mode the network has to stay password-protected, with only allowed devices.

## What a person experiences (MikroTik mode)

**1. They join the network.** Their phone shows **"PulseFibre"** as an open network, with no password needed. They tap it, and the MikroTik gives the phone an address on the network.

**2. The sign-in page pops up by itself.** Every phone checks for internet the moment it joins Wi-Fi: Android contacts a Google address, iPhone contacts an Apple one. The MikroTik intercepts that check and answers with the **PulseFibre login page**. The phone shows **"Sign in to network"** and opens the page automatically. If someone ignores the pop-up and opens a browser, any website they try sends them to the same login page.

**3. Before signing in, everything is blocked** except a short allowed list (the walled garden):
- the PulseFibre tenant portal, so they can see plans and prices;
- WhatsApp, so they can message you to buy.

Everything else is blocked: YouTube, Google, Instagram, all of it.

**4. What happens next depends on who they are:**

| Who | What they do | Result |
|---|---|---|
| **New person, no account** | Taps "New here? Message us on WhatsApp", pays, waits for you | You add them, record the payment, and send their username and password |
| **Tenant with an active plan** | Enters username and password, taps Connect | Internet works immediately at their plan's speed. The phone is remembered for 3 days, so they rarely see the page again |
| **Tenant whose plan expired or data ran out** | Tries to sign in | Refused with a message, plus a link to renew |
| **Neighbour from outside the building** | Joins and sees the page | Can't get online. It's free advertising if you want them as customers |

**5. When a plan ends during use,** PulseFibre (or the router's backup script) disconnects them. The next page they open shows the login page again, with renew options.

## What needs adjusting for this setup

What I've built so far assumed a password-protected network, so before we go live:

1. **Make the Wi-Fi open in the MikroTik setup.** The guide in [docs/MIKROTIK.md](docs/MIKROTIK.md) currently puts a password on it.
2. **Turn on client isolation.** On an open network, strangers' phones shouldn't be able to see or reach tenants' phones and laptops. It's a single router setting.
3. **Add a "New to PulseFibre?" section to the login page,** with the plans and a WhatsApp button, for people with no account yet.
4. **Replace the router's error messages with friendly ones.** The router's raw messages look like "user disabled" or "traffic limit reached"; the page should say *"Your plan has ended. Renew here"* or *"Your data is used up. Top up here"*.

## One thing to know about open Wi-Fi

On an open network, traffic between the phone and the router isn't encrypted over the air. That's normally fine, because almost every app and website (WhatsApp, banking, Instagram) encrypts its own traffic anyway. The hAP ax² may also support **"Enhanced Open"** (OWE), which encrypts the connection without anyone needing a password. If it does and tenants' phones handle it, that's the best of both, but test it with real phones before relying on it.

Shall I make these four changes now?

### USER
yes. Also, I have spoken to 3 tenants and they are excited about this and said I should let them know when it is ready. I would be switching the device access to 3 because I am considering the fact that if 6 tenants purchase internet connection which means each of them are bringing 3 more with them leading to total of 18 people which would further dissipate the battery of the router, mikrotik and also the mini ups.

### ASSISTANT
Good news about the 3 tenants. I'll make the four changes, and I have a quick note on devices and battery after.

### ASSISTANT
Now the public "Join PulseFibre" page in the dashboard app:

### ASSISTANT
Now the Wi-Fi login page: a "New to PulseFibre?" section and friendly error messages.

### ASSISTANT
I've made all four changes and opened three new tabs for you. Backend tests (44) and dashboard tests (5) still pass.

1. **Open Wi-Fi.** The router setup in [docs/MIKROTIK.md](docs/MIKROTIK.md) now makes *PulseFibre* an open network: anyone can join, nothing loads until they sign in. It also includes the optional "Enhanced Open" setting to test.
2. **Client isolation.** Strangers on the open Wi-Fi can't see or reach tenants' phones and laptops. That's two router settings, now in the setup steps.
3. **"New to PulseFibre?" section** on the Wi-Fi login page (tab 1), with:
   - the prices;
   - a **Join on WhatsApp** button that messages you;
   - **See all plans & prices**, which opens a new public page, **`/join`** (tab 3). It shows every plan, a 3-step "how to join", and a WhatsApp button per plan. It works before payment and shows no bank details or tenant information.
4. **Friendly error messages.** Instead of the router's "user disabled", tenants see *"Your plan isn't active right now… Renew your plan"* (tab 2). There are also messages for a wrong password, data used up, and too many devices.

Before uploading the pages to the router, you'll set your real WhatsApp number and dashboard address at the top of [hotspot/login.html](hotspot/login.html).

## On 3 devices and the battery

Keeping plans at **a maximum of 3 devices** makes sense. Today Unlimited and Flexi 20GB allow 3, Lite, Plus, Flexi 5GB and Flexi 10GB allow 2, and Day Pass allows 1.

But the number of connected phones **barely affects battery life.** The MikroTik's Wi-Fi radios draw about the same power whether 2 or 18 devices are connected; heavy use adds maybe a watt or two. What drains the UPS is the routers being switched on at all, not how many people use them.

What 18 devices really affects is **speed**. Your 50 Mbps line gets shared among them in the evening. The per-plan speed caps (5–10 Mbps) and the device limit are what keep that fair. So the 3-device limit is the right call, for bandwidth rather than battery.

If you want everyone on exactly 3, edit each plan on the **Plans** page and change "Devices at once". It takes a few seconds and only affects new purchases.

## For your 3 interested tenants

You don't need to wait for the MikroTik. You can start them in manual mode now:
- they connect to the MTN Wi-Fi with its password;
- you allow their phones on the MTN router from the Router tasks checklist;
- they buy **Unlimited** or **Day Pass**.

When the MikroTik arrives, they move to the open PulseFibre Wi-Fi and login page automatically, with nothing to redo. The only thing missing for launch is putting the platform online ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)) so you can manage it from anywhere. Want me to walk you through that next?

### USER
I am still in the process of acquiring the MTN fibre x, I am making sure it is fast in my current location. How do we ensure that these tenants do not share their hotspots when they have connected because my android phone can do that.

### ASSISTANT
You can't block it 100%, but with the MikroTik you can **detect most hotspot sharing automatically** and make it pointless for everyone else.

## 1. Detect it with the TTL trick (MikroTik)

This is the same method MTN and Airtel use to catch tethering on "phone-only" plans.

- Every internet packet carries a counter called **TTL**. Phones and laptops start it at **64** (Android, iPhone, Mac) or **128** (Windows).
- Each time a packet passes **through** a device, the counter drops by 1.
- A tenant's own phone reaches the MikroTik with **64**. A friend's phone connected to that tenant's hotspot reaches the MikroTik with **63**, because it passed through the tenant's phone first.

So the MikroTik can spot traffic arriving with 63 or 127, which is almost always someone sharing.

**How I'd roll it out:**
1. **Weeks 1–2, watch only.** The router notes which devices send 63/127 traffic. PulseFibre shows a **"Possible hotspot sharing"** flag on that tenant's page and on the Overview, so you can check before acting.
2. **After that, block.** The router drops 63/127 traffic. The tenant's own phone keeps working; the devices connected through it simply get no internet.

**Limits:**
- A rooted Android phone with a special app can fake the counter. Most people won't know how or bother.
- Rare false alarms, such as a tenant with a Wi-Fi extender. That's why you watch first.

**It only works with the MikroTik.** The MTN router can't see this. In manual mode, sharing is undetectable, so the other measures below matter more.

## 2. Build plans so sharing costs the sharer

- **Data plans and Flexi bundles limit themselves.** If Ada shares her 10GB with three friends, she runs out in days and has to buy more. That's money to you either way.
- **Speed caps limit what a sharer can give away.** On a 10 Mbps plan, Ada and her friends are splitting 10 Mbps, which gets slow quickly.
- **Unlimited is the real risk.** If one Unlimited tenant shares widely, the TTL rule is your main protection.

## 3. Spot unusual usage on the dashboard

In a building of 6, a tenant using **3–4 times more than everyone else** stands out. I can add an **"unusually high usage"** flag next to the sharing detection, for example over twice the building average this week. You can then have a quiet word before acting.

## 4. A simple rule they agree to before joining

Make it part of signing up: *"Your plan is for your household's devices only. Sharing your connection through a phone hotspot isn't allowed. First time: a warning. Second time: suspension without refund."*

In a building where everyone knows each other, this does a lot of the work. The TTL detection gives you evidence if you ever need it. I can show this rule on the Wi-Fi login page and the `/join` page so nobody can say they didn't know.

## About the Fibre X speed test

Good idea to test first. Fibre is usually more consistent than 5G because it doesn't depend on signal. Still test at **8–10pm**, when everyone is online, not just in the afternoon. If you can, ask MTN which speed you'd get on the ₦30k Basic plan (50 Mbps) at your address.

Want me to build the sharing detection (watch mode, then block) plus the high-usage flag, and add the no-sharing rule to the join and login pages?

### USER
okay so for limited data plans, we can up the amount of people they can share it with. The more she shares, the faster it finishes but for unlimited, we can stick to 2 users and set measures in place to curb it. Add  a terms and condition they would have to agree to when they hop/connect to the network for the first time. Yes implement it

### ASSISTANT
Understood. Here's the rule set I'll build:

- **Data plans** (Monthly data and Flexi): more devices, sharing allowed. Everything used comes out of the tenant's own data.
- **Time passes** (Unlimited and Day Pass): Unlimited drops to 2 devices, and hotspot sharing is detected and can be blocked.
- **Terms and conditions** tenants agree to before connecting.

Database changes first:

### ASSISTANT
Now the router side: sharing detection on time passes only.

### ASSISTANT
Now the service that turns the router's sharing reports into alerts on your dashboard:

### ASSISTANT
Now the terms and conditions. The backend records when and which version each tenant accepted:

### ASSISTANT
Now the existing tests need updating for the new device limits, plus new tests for sharing detection:

### ASSISTANT
49 backend tests pass. Now the terms text itself, written once and used by the portal, the join page and the Wi-Fi login page:

### ASSISTANT
Now the "accept the terms" step in the tenant portal, and the admin-side indicators:

### ASSISTANT
Now the Wi-Fi login page. Tenants must tick "I agree" before connecting, and the terms page is stored on the router itself so it opens before payment:

### ASSISTANT
Now a test that fails if the three copies of the terms version ever drift apart:

### ASSISTANT
All suites pass (50 backend, 5 dashboard). I'll update the router guide, then check the running app picked up the changes:

### ASSISTANT
I've built all of it, and two tabs are open to try. Backend tests (50) and dashboard tests (5) pass.

## Device and sharing rules

| Plan | Devices | Hotspot sharing |
|---|---|---|
| Lite, Plus, Flexi 5/10/20GB | **5** | **Allowed.** Everything used comes out of their own data |
| **Unlimited** | **2** | **Not allowed.** Detected, then blocked |
| Day Pass | 1 | Not allowed |

Your demo tenants who already bought Unlimited keep 3 devices until they renew, because existing plans keep what was paid for. New purchases get 2.

## Hotspot detection on time passes (MikroTik)

It uses the TTL check I described. The router spots traffic that has passed through a tenant's phone or laptop hotspot, **but only on Unlimited and Day Pass**. Data-plan users aren't checked.

- **Watch only (the default):** the tenant's page shows a **"Hotspot sharing detected"** warning, and you get a reminder with a ready-made WhatsApp message. The message is polite, points to the terms, and suggests Flexi bundles if they want to share.
- **Block:** devices connected through the hotspot get no internet, while the tenant's own devices keep working.
- **Switching modes:** use the new control on **Overview → Network card**. Watch for a week or two first, then switch to Block.
- **Router setup:** the app creates the router rules itself, so there's nothing to configure by hand.
- **High-usage flag:** if a time-pass tenant uses more than twice the building's weekly average (and over 15GB), you get a quiet "worth a friendly check" note.

## Terms of Use

They cover the service and outages, payment and refunds, the device and sharing rules, account safety, acceptable use, enforcement (warning → suspension → account closed) and privacy. They're shown in three places:

1. **Wi-Fi login page (tab 1):** an **"I agree to the Terms of Use"** checkbox that must be ticked before Connect works. The terms page is stored on the router, so it opens before anyone has paid. The phone remembers the agreement, so it's asked once per device.
2. **Tenant portal (tab 2):** on first sign-in, tenants must read and accept before they see their dashboard. The time and version are recorded, and the tenant's admin page shows **"✓ Accepted terms on …"**. That record is your evidence if there's ever a dispute.
3. **Public pages:** `/join` shows the sharing rules with a link to the full terms at `/terms`.

Sign in as `flat-3-demo` / `zucrt4pj` to see the accept-terms screen.

Please read the terms yourself before launch, since they're your rules. They're plain language rather than legal advice. To change the wording, edit [frontend/src/features/portal/terms.json](frontend/src/features/portal/terms.json); the steps for updating the router copy are in [docs/MIKROTIK.md](docs/MIKROTIK.md).

## Two honest limits

1. **Manual mode can't detect sharing.** The MTN router can't see it. Until the MikroTik is in, the terms and the device limit on the MTN router's allow list are your protection.
2. **The TTL check can be bypassed** by someone with a rooted phone and a special app. It stops most people, and the high-usage flag catches some of the rest.

Good luck with the Fibre X speed test. Test at 8–10pm if you can.

### USER
I will get the mikrotik and the mtn fibre x. For the Fibre X, I am considering weather to go for the Fibre X or the Fibre X 5G wireless router.

### ASSISTANT
Go with **Fibre X**, as long as MTN can install it at your exact address. For what you're building, it beats the 5G router on almost every point that matters.

## Side by side (₦30k-ish tier)

| | **Fibre X (Basic)** | **5G wireless router** |
|---|---|---|
| Price | ₦30,000/month for 50 Mbps | ₦30,000 (ODU 50 Mbps) or ₦40,000 (Gold 50 Mbps) |
| Data limit | **None:** "no fair usage policy", no peak-hour slowdown | ODU: none. **Gold: slows to 5 Mbps after 400GB** |
| Speed consistency | **Steady**, because it's a cable rather than a radio signal | Varies with signal, weather and how busy the local mast is, especially in the evening |
| Upload speed | **Same as download** (50/50) | Much lower than download |
| Equipment | **Router and installation free** | You buy the router (one guide says ~₦80,000; there are promo bundles) |
| Power draw on your UPS | Fibre box + router: usually lower | 5G router: usually higher |
| Setup | Technician installs; you wait for an appointment | Plug in and go |
| If you move | Stays at the address | You take it with you |
| Main risk | A cut cable takes you offline until MTN repairs it | Signal congestion as more people in the area use 5G |

## Why Fibre X fits PulseFibre

1. **Heavy shared use needs no limit.** Six tenants, several on Unlimited, can easily use **400–800GB a month** together. On the 5G Gold plan you'd hit the 400GB slowdown mid-month and everyone would crawl at 5 Mbps. Fibre X has no limit at all.
2. **It's steadier in the evening.** When all six flats are streaming at 9pm, fibre holds its speed; a 5G signal shared with the whole neighbourhood often doesn't. Steady evenings decide whether tenants renew.
3. **Equal upload helps video calls and work-from-home tenants**, and the dashboard's remote management benefits too.
4. **Free equipment means a smaller setup cost.** Your startup costs are just the MikroTik and the UPS, so you break even sooner.
5. **Lower power draw** should give you more battery time on the SKE UPS. Check the wattage on both adapter labels once installed.

## What to check before you sign

- **Confirm coverage at your exact address,** not just your area. Fibre X is only in selected streets.
- **Test the speed at 8–10pm** on a neighbour's line if anyone nearby has Fibre X.
- **Ask about installation time** and any one-off fees. MTN advertises free installation in covered areas, but confirm it.
- **The terms point from earlier:** the Fibre X terms say MTN's fibre box shouldn't be connected to a third-party network without MTN's written consent. Plugging your own MikroTik into MTN's router is ordinary home use, but keep PulseFibre low-key and use the MTN router as supplied.

## If Fibre X isn't available at your address

Get the 5G router on the **ODU 50 Mbps plan (₦30,000, no data limit)**, **not Gold**. Gold's 400GB slowdown would hurt you with 6 tenants. The terms MTN publishes for Gold and Diamond also say "personal and non-commercial use only".

## How each option connects

Either way, PulseFibre connects the same way:

> MTN router (LAN port) → cable → **MikroTik ether1** → *PulseFibre* Wi-Fi + login page

Nothing changes on the platform. If you outgrow 50 Mbps (around 8–10 tenants), Fibre X **Standard (100 Mbps, ₦45,000)** is a simple upgrade; change the line cost on the **Money** page and the break-even figures update.

**Sources:**
- [MTN FibreX (official)](https://www.mtn.ng/broadband/fibrex/)
- [MTN Router Plans (official)](https://www.mtn.ng/broadband/router-plans/)
- [MTN Unlimited Plans T&C](https://www.mtn.ng/legal/unlimited-plans/)
- [MTN FibreX T&C](https://www.mtn.ng/legal/fibrex-terms-and-conditions/)
- [TheCondia: MTN 5G vs FibreX](https://thecondia.com/mtn-5g-router-vs-fibrex-nigeria/)
- [GoSub: FibreX plans](https://blog.gosub.ng/mtn-fibrex-plans-prices-nigeria)
- [ABS Vendor: FibreX price list](https://absvendor.com/blog/mtn-fibrex-price-list-in-nigeria-2026-every-plan-and-which-one-you-actually-need)
- [NetworkPalava: FibreX in Nigeria](https://networkpalava.com/mtn-fibrex-nigeria/)

### USER
I am considering a way we can send a notification to them whwnever the mikrotik is running low alerting the current users that it is going down and would shut down in a bit due to network issues. I believe it will be best if we could include that in our SLA, what do you think and how can we go about it?

### ASSISTANT
It's a good idea, and it fits the SLA well. Tenants accept outages far more easily when they're warned ("about 30 minutes of battery left") than when the internet just dies. There's one technical problem to solve first.

## The problem: the UPS can't report its battery level

The SKE POE-930P is a simple battery box with no data connection, so neither the MikroTik nor PulseFibre can read how much charge is left. While it's on battery it outputs the same steady 12V until the moment it cuts out.

The fix is to detect **when the mains power goes off** and **estimate the remaining time** from a runtime you've measured.

## How it would work

**1. Detect the outage with a cheap mains sensor.**
- Plug a cheap Wi-Fi smart plug (about ₦8–15k) into an ordinary wall socket that is *not* on the UPS, and connect it to the MikroTik.
- When NEPA takes the light, the plug loses power and drops off the network. The MikroTik notices within a minute, using a built-in feature called Netwatch, and tells PulseFibre.
- When the light returns, the plug comes back and the outage is marked as over.

**2. Estimate the time left.**
- During your first week you do one test: unplug the mains and time how long the UPS keeps the MTN router and the MikroTik running. You enter that on the dashboard, for example "5 hours".
- From then on, PulseFibre knows that if power went off at 7:00pm, the battery runs out around 12:00am.

**3. Warn people at three points:**

| When | Message |
|---|---|
| Power goes off | "⚡ Power is out. PulseFibre is running on battery, about 5 hours left." |
| ~30 minutes left | "🔋 Battery is low. PulseFibre will switch off in about 30 minutes. Save your work." |
| Power returns | "✅ Power is back. PulseFibre is running normally." |

You'd also see each outage on the dashboard: start, end and duration. That outage log is exactly what the **outage credit** feature needs, so building this also does most of the groundwork for automatically extending Unlimited and Day Pass after long cuts.

## How the messages reach tenants

Phones can't be sent a pop-up just because they're connected to the Wi-Fi, so these are the realistic channels:

| Channel | Reaches | Cost | Notes |
|---|---|---|---|
| **SMS** through a Nigerian provider (Termii, Africa's Talking) | Everyone with a phone number, even on mobile data | A few naira per SMS (check current prices) | **Most reliable.** About ₦100–300 per outage for 6 tenants. Needs a sender name registered with the provider |
| **Phone notifications** from the tenant portal | Tenants who've opened the portal and tapped "Allow notifications" | Free | Works well on Android. iPhone users must add the portal to their home screen first |
| **Banner** on the portal and Wi-Fi status page | Anyone who opens those pages | Free | Passive: they only see it if they look |
| **WhatsApp text for you to forward** to a tenants' group | Everyone in the group | Free | You tap once and paste. Automated WhatsApp needs Meta business approval and paid message templates, which is overkill for now |

My recommendation: **SMS plus the portal banner**, with the WhatsApp text as a free backup. SMS is the only channel that reliably reaches everyone within seconds.

## The SLA: what to promise, and what not to

Yes, put it in, but promise **communication, not uptime**. You can't control NEPA or MTN, but you can control how well you keep people informed. A new section in the terms could say:

> **9. Power and service notices**
> - PulseFibre runs on backup battery during power cuts, for about [X] hours.
> - When the power goes off, we'll tell you it's running on battery and roughly how long is left.
> - We'll warn you about 30 minutes before the battery runs out, and tell you when service is back.
> - Planned maintenance will be announced at least 24 hours in advance.
> - Notices are sent by SMS and shown in your portal. If our internet line itself fails, notices may be delayed.
> - *(Once outage credit is live:)* Unlimited and Day Pass plans are extended for outages longer than 2 hours.

Updating the terms bumps the version, so every tenant is asked to accept again. That's the right behaviour, since it's a change to what they agreed to.

## Before I build it

1. **SMS provider:** do you want automatic SMS? You'd open an account with Termii (or similar), register "PulseFibre" as the sender name and buy some credit. I'll make the system work without it too, using the banner and WhatsApp text only, until you're ready.
2. **Smart plug:** are you OK buying one cheap Wi-Fi smart plug to act as the power sensor? Any brand that joins Wi-Fi works.
3. **Outage credit:** should I build it at the same time, since it uses the same outage log? It would also let the SLA promise compensation.

### USER
<task-notification>
<task-id>bctcuhf7m</task-id>
<tool-use-id>toolu_01A9NZXkbvgaDVJmJW1j4vaf</tool-use-id>
<output-file>C:\Users\ADE~1.PRE\AppData\Local\Temp\claude\902afc58b13b73d8\6e441256-f40f-4b0b-893e-2085b48da72b\tasks\bctcuhf7m.output</output-file>
<status>failed</status>
<summary>Background command "Start the dashboard dev server" failed with exit code 4</summary>
</task-notification>

### USER
<task-notification>
<task-id>b5rrzr292</task-id>
<tool-use-id>toolu_015aNcssQyfggVggCWMq6FjC</tool-use-id>
<output-file>C:\Users\ADE~1.PRE\AppData\Local\Temp\claude\902afc58b13b73d8\6e441256-f40f-4b0b-893e-2085b48da72b\tasks\b5rrzr292.output</output-file>
<status>failed</status>
<summary>Background command "Start the PulseFibre API dev server" failed with exit code 4</summary>
</task-notification>

### ASSISTANT
No response requested.

### USER
I just spoke with the FibreX team and they said they do not have a pole close to my location. We met yesterday and the distance was great. They recommended I get the ODU but would it meet the requirement we intend to use it for?

### ASSISTANT
Yes. The **ODU 50 Mbps plan** is the right choice now that fibre isn't possible, and it fits what we're building, as long as the signal at your location is good and the power setup is sorted. Here's how it measures up.

## ODU against what PulseFibre needs

| Requirement | ODU 50 Mbps (₦30,000/month) | Verdict |
|---|---|---|
| **No data limit** (6 tenants can use 400–800GB/month) | MTN's router-plans page says **"Unlimited data with no FUP"** | ✅ The most important point, and the reason to avoid the 5G Gold plan |
| **Enough speed** for about 6 tenants | Up to 50 Mbps. Tenants are capped at 5–10 Mbps each, and not everyone streams at once | ✅ Comfortable for 6, workable up to about 8–10 |
| **Steady evening speed** | It's 5G, so it depends on signal and how busy the local mast is. An outdoor unit mounted high gets a much stronger signal than an indoor router | ⚠️ Test before you commit (below) |
| **Works with the MikroTik** | The ODU comes with an indoor unit or router; its LAN port goes into MikroTik ether1, exactly as planned | ✅ No platform changes |
| **Running on the UPS** | The outdoor unit is powered over its ethernet cable through a power adapter (PoE injector), often at 24V or 48V | ⚠️ Check the adapter label (below) |
| **Upload speed** | Much lower than download, unlike fibre | ✅ Fine for browsing, streaming and calls |
| **Cost** | Same ₦30,000 as Fibre Basic | ✅ The break-even maths doesn't change |

If you outgrow it, **ODU 100 Mbps (₦45,000, also no FUP)** is the upgrade. Update the line cost on the **Money** page.

## Before you pay: get these from MTN and the installer

1. **A signal and speed test at your spot during installation.** Ask the installer to run a speed test with the unit mounted, and ask for the signal readings (they'll know RSRP and SINR). Confirm it's connecting on **5G**, not falling back to 4G.
2. **An evening test.** If you can, run a speed test between **8 and 10pm** on the first evening. That's when your tenants will judge the service.
3. **Mounting.** Ask for it as high as possible, with a clear view towards the MTN mast.
4. **Confirmation of "no FUP" on the ODU plan.** MTN's separate unlimited-plan terms (for Gold and Diamond) say "personal and non-commercial use only", and I couldn't find published terms for the ODU plan. Ask whether there's any usage limit or restriction on several people using it in one home, and keep the answer (screenshot or email).
5. **The power adapter rating.** Look at the ODU's power adapter label (for example "48V 0.5A" or "24V 1A") and send me what it says. Your SKE UPS offers 12V and 24V PoE at about 18W total, so:
   - **24V and low wattage:** it may power the ODU and the MikroTik together.
   - **48V, or high wattage:** the ODU needs its own UPS. A second mini UPS with the right output, or the house inverter. If the ODU loses power, PulseFibre goes down even with the MikroTik on battery.

## Bottom line

ODU 50 Mbps with no data limit at ₦30k is the best option you have without fibre. If the installer's test shows a solid 5G signal and you can keep the ODU powered during cuts, it meets everything we designed for. Send me the speed test results and the power adapter label once installed, and I'll confirm the UPS setup and update the setup guide for the ODU.
