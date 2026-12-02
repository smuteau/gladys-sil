# SiL Lausanne

Track your **Services Industriels de Lausanne (SiL) smart electricity meter**
in Gladys: grid consumption, solar feed-in (refoulement) and the **cumulative
cost** in CHF.

> Data comes from the SiL "Ma consommation" portal, consolidated at **D+1**:
> this is not real-time metering. Self-consumed solar energy is **not** measured
> by the meter, so only grid import and grid export are known.

## Requirements

- A SiL Lausanne account with a smart meter ("Ma consommation" section).
- Gladys >= 5.1.0.

## Configuration

1. **Account.** Enter the **email** and **password** of your lausanne.ch
   account. The integration logs in by itself, and logs in again when the
   portal session expires. If your account holds several SiL contracts, also
   enter the **contract reference** of the one with the meter (shown in the
   contract selector at the top of the portal); otherwise leave it empty.
   The password is only sent to `www.lausanne.ch`, never logged, and kept in
   the Gladys configuration only.
2. **Tariff.** Enter the all-in price of one kWh for **peak hours** and
   **off-peak hours** (from your SiL bill: energy + grid + taxes), and
   optionally the feed-in **buy-back price**.
3. The `Meter device id` and `Logical register numbers` are pre-filled with
   example values: replace them with yours (visible in the page's NeoCharts
   config or in the network request).
4. Click **Test the SiL connection**, then **Import the full history
   (backfill)** to load the available past.

## Device and features

One **Compteur SiL Lausanne** device with:

| Feature                  | Category                   | Role                    |
| ------------------------ | -------------------------- | ----------------------- |
| Grid consumption (index) | grid-sensor / input-index  | cumulative HP+HC import |
| Grid feed-in (index)     | grid-sensor / output-index | cumulative refoulement  |
| Peak-hours index (HP)    | energy-sensor / index      | HP detail               |
| Off-peak index (HC)      | energy-sensor / index      | HC detail               |
| Cumulative cost          | currency / decimal         | money spent (CHF)       |

For the native Gladys **energy dashboard**, use **Grid consumption (index)** as
the consumption source and **Grid feed-in (index)** as production. Do **not**
also add HP and HC as consumption sources, or the total is counted twice.

For **hourly / daily / weekly / monthly** charts, add a "chart" widget on the
feature you want with the period you want.

## Login problems

- **"Login failed, check the email and password":** the portal refused the
  credentials. The integration stops trying until you change them (so the
  hourly sync cannot lock your account); **Test the SiL connection** retries
  on demand.
- **"Unexpected login step":** the portal probably asks you to accept new
  terms of use. Log in once in a browser, accept them, then test again.

Already-imported history is kept; the sync resumes where it stopped.

### Without storing your password

You can leave the email and password empty and paste a **session cookie**
instead: log in to the portal, open a period in "Ma consommation", open the
developer tools (F12) → **Network** → a `diamond-smart-data` request →
right-click → **Copy** → the `Cookie:` request header. This cookie expires
after a few days and must then be pasted again. It is ignored when an email
and password are set.
