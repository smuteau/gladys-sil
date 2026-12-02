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

1. **Session cookie.** Log in to the portal and open a period in "Ma
   consommation". Open the browser developer tools (F12) → **Network** tab →
   find a `diamond-smart-data` request → right-click → **Copy** → the `Cookie:`
   request header. Paste it into the **Session cookie** field.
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

## Cookie expired?

The session cookie expires after a few days. When the integration reports an
"invalid / expired session", paste a fresh cookie (step 1). Already-imported
history is kept; the sync resumes where it stopped.
